// Lume no Linux (Bartop): Google Chrome fora da tela, controlado pelo Chrome DevTools Protocol (CDP).
// O que é e para que serve: veja lume_web.h.
//
// COMO O CHROME SOBE SEM TELA: chrome --headless=new (um processo só, sem compositor).
//   Escolha feita com o teste linux/tests/web no runner do GitHub (Chrome 158, dezembro de 2026). O headless=new
//   passou nas três coisas que importam: (a) a página desenha e o screencast chega no tamanho pedido; (b) o Widevine
//   está lá (requestMediaKeySystemAccess('com.widevine.alpha') resolve); (c) o som NÃO é falso: o tom de teste saiu
//   de verdade na saída de som do runner (gravado, pico de 50%). O Chrome escolhe a saída de som do mesmo jeito com
//   ou sem tela: PulseAudio se houver, senão ALSA (no Bartop, ALSA).
//   A alternativa testada, o compositor cage sem tela (WLR_BACKENDS=headless, WLR_RENDERER=pixman) com o Chrome
//   normal dentro (--ozone-platform=wayland), mandava os quadros no tamanho da tela virtual do cage (página
//   achatada), precisava de mais um programa rodando e não ganhava nada em Widevine ou som. Ficou de fora.
//
// Tudo o que fala com o Chrome fica numa thread só (fio_cdp). As funções públicas só mexem na fila e no último quadro,
// sempre com o mutex: são seguras de chamar da thread do emulador e da principal ao mesmo tempo.
#include "lume_web.h"

#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <poll.h>
#include <pthread.h>
#include <pwd.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <ftw.h>

#include <deque>
#include <string>
#include <vector>

#include <stb/stb_image.h>

extern char** environ;

namespace {

// ------------------------------------------------------------------ estado (tudo protegido por mx)
struct Pedido {
    int id;
    std::string metodo, params;
    bool mover;            // movimento do mouse: o seguinte substitui este se ainda não saiu (não enche a fila)
};
struct Espera {            // lume_web_avaliar esperando a resposta de um id
    int id;
    int pronto;
    std::string valor;
};

pthread_mutex_t mx = PTHREAD_MUTEX_INITIALIZER;
pthread_cond_t cv = PTHREAD_COND_INITIALIZER;
pthread_t fio;
bool fio_vivo = false;
volatile int sair = 0;
int acorda[2] = {-1, -1};  // cano para acordar a thread quando chega pedido
std::deque<Pedido> fila;
std::vector<Espera*> esperas;
int prox_id = 1000;
int g_w = 600, g_h = 1000;
int g_quadros = 0;         // o que o Lume quer (lume_web_quadros)
int g_refazer = 0;         // lume_web_tamanho: religar o screencast no tamanho novo
volatile int g_conectado = 0;
int g_botoes = 0;          // botão esquerdo apertado (para o "buttons" do mouseMoved)
std::vector<uint32_t> q_px;  // último quadro (0x00RRGGBB)
int q_w = 0, q_h = 0;
uint32_t q_versao = 0;

// ------------------------------------------------------------------ configuração (variáveis dos testes)
int porta() {
    const char* p = getenv("LUME_WEB_PORTA");
    int n = p && *p ? atoi(p) : 0;
    return n > 0 && n < 65536 ? n : 9333;
}
std::string arquivo_pid() {
    const char* p = getenv("LUME_WEB_PID");
    return p && *p ? p : "/run/lume-web.pid";
}

void acordar() {
    if (acorda[1] >= 0) { char c = 1; ssize_t r = write(acorda[1], &c, 1); (void)r; }
}

// ------------------------------------------------------------------ JSON mínimo
std::string json_texto(const char* s) {   // "texto" com aspas e escapes; UTF-8 passa direto
    std::string o = "\"";
    for (const unsigned char* p = (const unsigned char*)(s ? s : ""); *p; p++) {
        if (*p == '"' || *p == '\\') { o += '\\'; o += (char)*p; }
        else if (*p == '\n') o += "\\n";
        else if (*p == '\r') o += "\\r";
        else if (*p == '\t') o += "\\t";
        else if (*p < 0x20) { char b[8]; snprintf(b, sizeof b, "\\u%04x", *p); o += b; }
        else o += (char)*p;
    }
    return o + "\"";
}

// Acha "nome": no trecho [ini, fim) e devolve a posição do valor (depois dos espaços), ou npos.
size_t achar_campo(const std::string& j, const char* nome, size_t ini = 0, size_t fim = std::string::npos) {
    std::string chave = std::string("\"") + nome + "\"";
    if (fim > j.size()) fim = j.size();
    for (size_t p = j.find(chave, ini); p != std::string::npos && p < fim; p = j.find(chave, p + 1)) {
        size_t q = p + chave.size();
        while (q < fim && (j[q] == ' ' || j[q] == '\n' || j[q] == '\r' || j[q] == '\t')) q++;
        if (q >= fim || j[q] != ':') continue;
        q++;
        while (q < fim && (j[q] == ' ' || j[q] == '\n' || j[q] == '\r' || j[q] == '\t')) q++;
        return q < fim ? q : std::string::npos;
    }
    return std::string::npos;
}
// Lê uma string JSON que começa em p (nas aspas). Troca os escapes simples; \uXXXX vira UTF-8.
bool ler_texto(const std::string& j, size_t p, std::string& o) {
    o.clear();
    if (p >= j.size() || j[p] != '"') return false;
    for (p++; p < j.size(); p++) {
        char c = j[p];
        if (c == '"') return true;
        if (c != '\\') { o += c; continue; }
        if (++p >= j.size()) return false;
        c = j[p];
        switch (c) {
            case 'n': o += '\n'; break;
            case 'r': o += '\r'; break;
            case 't': o += '\t'; break;
            case 'b': o += '\b'; break;
            case 'f': o += '\f'; break;
            case 'u': {
                if (p + 4 >= j.size()) return false;
                unsigned v = (unsigned)strtoul(j.substr(p + 1, 4).c_str(), NULL, 16);
                p += 4;
                if (v < 0x80) o += (char)v;
                else if (v < 0x800) { o += (char)(0xC0 | (v >> 6)); o += (char)(0x80 | (v & 0x3F)); }
                else { o += (char)(0xE0 | (v >> 12)); o += (char)(0x80 | ((v >> 6) & 0x3F)); o += (char)(0x80 | (v & 0x3F)); }
                break;
            }
            default: o += c;
        }
    }
    return false;
}
bool campo_texto(const std::string& j, const char* nome, std::string& o, size_t ini = 0, size_t fim = std::string::npos) {
    size_t p = achar_campo(j, nome, ini, fim);
    return p != std::string::npos && ler_texto(j, p, o);
}
long campo_num(const std::string& j, const char* nome, long padrao) {
    size_t p = achar_campo(j, nome);
    if (p == std::string::npos || (j[p] != '-' && (j[p] < '0' || j[p] > '9'))) return padrao;
    return strtol(j.c_str() + p, NULL, 10);
}

// Lista do /json: cada { } de primeiro nível é um alvo. Devolve o webSocketDebuggerUrl da primeira página comum.
std::string achar_pagina(const std::string& j) {
    int nivel = 0; bool aspas = false; size_t ini = 0;
    for (size_t i = 0; i < j.size(); i++) {
        char c = j[i];
        if (aspas) { if (c == '\\') i++; else if (c == '"') aspas = false; continue; }
        if (c == '"') aspas = true;
        else if (c == '{') { if (nivel++ == 0) ini = i; }
        else if (c == '}' && --nivel == 0) {
            std::string tipo, url, ws;
            campo_texto(j, "type", tipo, ini, i);
            campo_texto(j, "url", url, ini, i);
            if (tipo == "page" && url.compare(0, 11, "devtools://") != 0 && url.compare(0, 19, "chrome-extension://") != 0 &&
                campo_texto(j, "webSocketDebuggerUrl", ws, ini, i))
                return ws;
        }
    }
    return "";
}

// ------------------------------------------------------------------ base64 (quadros do screencast)
std::vector<unsigned char> base64(const char* s, size_t n) {
    static signed char t[256];
    static bool pronto = false;
    if (!pronto) {
        memset(t, -1, sizeof t);
        const char* a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        for (int i = 0; i < 64; i++) t[(unsigned char)a[i]] = (signed char)i;
        pronto = true;
    }
    std::vector<unsigned char> o;
    o.reserve(n * 3 / 4);
    unsigned v = 0; int bits = 0;
    for (size_t i = 0; i < n; i++) {
        int d = t[(unsigned char)s[i]];
        if (d < 0) continue;              // '=', '\' de escape e quebras: ignorados
        v = (v << 6) | (unsigned)d; bits += 6;
        if (bits >= 8) { bits -= 8; o.push_back((unsigned char)(v >> bits)); }
    }
    return o;
}

// ------------------------------------------------------------------ processo do Chrome
pid_t ler_pid() {
    FILE* f = fopen(arquivo_pid().c_str(), "r");
    if (!f) return 0;
    long p = 0;
    if (fscanf(f, "%ld", &p) != 1) p = 0;
    fclose(f);
    return (pid_t)p;
}
// O pid é mesmo o nosso Chrome? Confere se está vivo, se não é zumbi e se a linha de
// comando tem a nossa porta (o número pode ter sido reaproveitado por outro programa). O processo que este Lume
// acabou de lançar vale mesmo antes de virar o Chrome (nos primeiros milissegundos ele ainda é uma cópia do Lume).
volatile pid_t g_lancado = 0;
bool processo_ok(pid_t pid) {
    if (pid <= 0) return false;
    if (kill(pid, 0) != 0 && errno != EPERM) return false;
    char cam[64]; snprintf(cam, sizeof cam, "/proc/%d/stat", (int)pid);
    FILE* f = fopen(cam, "r");
    if (f) {
        char b[512] = {0};
        size_t n = fread(b, 1, sizeof b - 1, f); fclose(f);
        b[n] = 0;
        const char* fecha = strrchr(b, ')');
        if (fecha && fecha[1] == ' ' && fecha[2] == 'Z') return false;
    }
    if (pid == g_lancado) return true;
    snprintf(cam, sizeof cam, "/proc/%d/cmdline", (int)pid);
    f = fopen(cam, "r");
    if (!f) return false;
    std::string cmd; char b[4096]; size_t n;
    while ((n = fread(b, 1, sizeof b, f)) > 0) cmd.append(b, n);
    fclose(f);
    for (size_t i = 0; i < cmd.size(); i++) if (!cmd[i]) cmd[i] = ' ';
    char chave[48]; snprintf(chave, sizeof chave, "--remote-debugging-port=%d ", porta());
    return (cmd + " ").find(chave) != std::string::npos;
}

uid_t dono_uid; gid_t dono_gid;
int trocar_dono(const char* cam, const struct stat*, int, struct FTW*) {
    if (lchown(cam, dono_uid, dono_gid) != 0) {}
    return 0;
}
void criar_pasta(const std::string& p, mode_t modo) {   // mkdir -p
    for (size_t i = 1; i <= p.size(); i++)
        if (i == p.size() || p[i] == '/') mkdir(p.substr(0, i).c_str(), modo);
}

// Sobe o Chrome desligado do Lume. Tudo o que usa memória (argumentos, ambiente, grupos) é montado ANTES do fork:
// o Lume tem várias threads e, depois do fork, o filho só pode usar funções simples do sistema.
int subir_chrome(const std::string& chrome, const std::string& perfil, const std::string& url, int w, int h) {
    // Usuário: o Chrome recusa rodar como root sem --no-sandbox. Com o Lume como root, ele roda como "tv".
    const char* u = getenv("LUME_WEB_USUARIO");
    std::string usuario = u ? u : (geteuid() == 0 ? "tv" : "");
    bool trocar = false; uid_t uid = geteuid(); gid_t gid = getegid();
    std::vector<gid_t> grupos;
    if (!usuario.empty() && geteuid() == 0) {
        struct passwd* pw = getpwnam(usuario.c_str());
        if (pw) {
            trocar = true; uid = pw->pw_uid; gid = pw->pw_gid;
            int ng = 64; grupos.resize(ng);
            if (getgrouplist(usuario.c_str(), gid, grupos.data(), &ng) < 0) { grupos.resize(ng); getgrouplist(usuario.c_str(), gid, grupos.data(), &ng); }
            grupos.resize(ng > 0 ? ng : 0);   // inclui "audio", se o usuário estiver nele (som pelo ALSA)
        } else fprintf(stderr, "[lume-web] usuário %s não existe: o Chrome roda como root\n", usuario.c_str());
    }
    const std::string casa = perfil + "/casa";
    criar_pasta(perfil, 0755); criar_pasta(casa, 0755);
    if (trocar) {   // o perfil é do usuário do Chrome (o Lume, root, pode ter criado as pastas)
        struct stat st;
        if (stat(perfil.c_str(), &st) == 0 && (st.st_uid != uid || st.st_gid != gid)) {
            dono_uid = uid; dono_gid = gid;
            nftw(perfil.c_str(), trocar_dono, 16, FTW_PHYS);
        }
        if (lchown(casa.c_str(), uid, gid) != 0) {}
    }

    // Argumentos (os mesmos cuidados do lume-tv: sem primeira execução, sem avisos, senhas só no perfil).
    char sporta[48], sjanela[48];
    snprintf(sporta, sizeof sporta, "--remote-debugging-port=%d", porta());
    snprintf(sjanela, sizeof sjanela, "--window-size=%d,%d", w, h);
    std::vector<std::string> a;
    a.push_back(chrome);
    a.push_back("--headless=new");   // o porquê está no começo do arquivo
    const char* fixos[] = {
        "--remote-debugging-address=127.0.0.1", "--no-first-run", "--no-default-browser-check", "--noerrdialogs",
        "--disable-infobars", "--disable-translate", "--disable-session-crashed-bubble", "--hide-crash-restore-bubble",
        "--password-store=basic", "--autoplay-policy=no-user-gesture-required", "--check-for-update-interval=31536000",
        "--hide-scrollbars",
        // fora da tela a página nunca está "visível": sem isto o Chrome freia os timers e a música engasga
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
        NULL};
    for (int i = 0; fixos[i]; i++) a.push_back(fixos[i]);
    a.push_back(sporta);
    a.push_back(sjanela);
    a.push_back("--user-data-dir=" + perfil);
    // Sem os namespaces do kernel o sandbox não sobe (igual ao lume-tv); como root ele nem abre.
    const char* sb = getenv("LUME_WEB_SANDBOX");
    if ((trocar ? uid == 0 : geteuid() == 0) || access("/proc/self/ns/user", F_OK) != 0 || (sb && !strcmp(sb, "0")))
        a.push_back("--no-sandbox");
    a.push_back(url);
    std::vector<char*> argv;
    for (auto& s : a) argv.push_back((char*)s.c_str());
    argv.push_back(NULL);

    // Ambiente: o do Lume, menos a tela dele (o Chrome não pode se ligar no X/Wayland do Lume), mais o nosso.
    // Trocando de usuário, a pasta de execução do root também sai (o "tv" não entra nela).
    std::vector<std::string> env;
    for (char** e = environ; e && *e; e++) {
        const char* v = *e;
        if (!strncmp(v, "DISPLAY=", 8) || !strncmp(v, "WAYLAND_DISPLAY=", 16) || !strncmp(v, "HOME=", 5) ||
            (trocar && !strncmp(v, "XDG_RUNTIME_DIR=", 16)) || !strncmp(v, "SDL_", 4) ||
            !strncmp(v, "USER=", 5) || !strncmp(v, "LOGNAME=", 8))
            continue;
        env.push_back(v);
    }
    env.push_back("HOME=" + casa);
    if (trocar) { env.push_back("USER=" + usuario); env.push_back("LOGNAME=" + usuario); }
    std::vector<char*> envp;
    for (auto& s : env) envp.push_back((char*)s.c_str());
    envp.push_back(NULL);

    const char* lg = getenv("LUME_WEB_LOG");
    std::string log = lg && *lg ? lg : perfil + "/lume-web.log";
    std::string pidf = arquivo_pid(), pidtmp = pidf + ".novo";
    unlink(pidf.c_str());

    pid_t p = fork();
    if (p < 0) return -1;
    if (p == 0) {
        // filho do meio: nova sessão (sem terminal, fora do grupo do Lume), sobe o neto, anota o pid e sai.
        setsid();
        pid_t n = fork();
        if (n < 0) _exit(1);
        if (n > 0) {
            char b[24]; int k = 0; char t[24]; int m = 0;
            for (long v = n; v > 0; v /= 10) t[m++] = (char)('0' + v % 10);
            while (m) b[k++] = t[--m];
            b[k++] = '\n';
            int fd = open(pidtmp.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644);
            if (fd >= 0) { if (write(fd, b, k) != k) {} close(fd); rename(pidtmp.c_str(), pidf.c_str()); }
            _exit(0);
        }
        // neto: vira o Chrome. Grupo próprio: lume_web_parar fecha todos os processos dele de uma vez.
        setpgid(0, 0);
        setpriority(PRIO_PROCESS, 0, 10);        // prioridade baixa: o jogo vem primeiro
        sigset_t vazio; sigemptyset(&vazio); sigprocmask(SIG_SETMASK, &vazio, NULL);
        for (int s = 1; s < 32; s++) signal(s, SIG_DFL);
        int nul = open("/dev/null", O_RDWR);
        int fl = open(log.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644);
        if (nul >= 0) dup2(nul, 0);
        if (fl < 0) fl = nul;
        if (fl >= 0) { dup2(fl, 1); dup2(fl, 2); }
        for (int fd = 3; fd < 1024; fd++) close(fd);
        if (trocar) {
            if (setgroups(grupos.size(), grupos.data()) != 0 || setgid(gid) != 0 || setuid(uid) != 0) _exit(126);
        }
        if (chdir("/") != 0) {}
        execve(argv[0], argv.data(), envp.data());
        _exit(127);
    }
    // O filho do meio só faz fork, grava o pid e sai: a espera é de milissegundos, nunca a subida do Chrome.
    int st; pid_t w2;
    while ((w2 = waitpid(p, &st, 0)) < 0 && errno == EINTR) {}
    if (w2 < 0) for (int i = 0; i < 25 && !ler_pid(); i++) usleep(2000);   // o Lume ignora SIGCHLD: o waitpid volta na hora
    g_lancado = ler_pid();
    return g_lancado > 0 ? 0 : -1;
}

static bool vivo_de_fato(pid_t pid) {   // existe e não é zumbi (sem olhar a linha de comando)
    if (pid <= 0 || (kill(pid, 0) != 0 && errno != EPERM)) return false;
    char cam[64], b[512] = {0}; snprintf(cam, sizeof cam, "/proc/%d/stat", (int)pid);
    FILE* f = fopen(cam, "r"); if (!f) return false;
    size_t n = fread(b, 1, sizeof b - 1, f); fclose(f); b[n] = 0;
    const char* fecha = strrchr(b, ')');
    return !(fecha && fecha[1] == ' ' && (fecha[2] == 'Z' || fecha[2] == 'X'));
}
void matar_chrome() {
    pid_t pid = ler_pid();
    if (processo_ok(pid)) {
        kill(-pid, SIGTERM); kill(pid, SIGTERM);
        for (int i = 0; i < 40 && vivo_de_fato(pid); i++) usleep(100000);   // até 4 s para gravar o perfil (login)
        kill(-pid, SIGKILL); kill(pid, SIGKILL);
        // Fechando, o Chrome perde a linha de comando antes de acabar (processo_ok já diz "não é o Chrome"):
        // espera o processo em si sumir ou virar zumbi, até 3 s.
        for (int i = 0; i < 60 && vivo_de_fato(pid); i++) usleep(50000);
    }
    unlink(arquivo_pid().c_str());
}

// ------------------------------------------------------------------ rede: HTTP do /json e WebSocket
int tcp_local(int p) {
    int s = socket(AF_INET, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (s < 0) return -1;
    struct sockaddr_in a; memset(&a, 0, sizeof a);
    a.sin_family = AF_INET; a.sin_port = htons((uint16_t)p); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (connect(s, (struct sockaddr*)&a, sizeof a) != 0) { close(s); return -1; }
    int um = 1; setsockopt(s, IPPROTO_TCP, TCP_NODELAY, &um, sizeof um);
    return s;
}
bool mandar_tudo(int s, const char* b, size_t n) {
    while (n) {
        ssize_t k = send(s, b, n, MSG_NOSIGNAL);
        if (k < 0 && errno == EINTR) continue;
        if (k <= 0) return false;
        b += k; n -= (size_t)k;
    }
    return true;
}
// Pedido HTTP simples à porta do DevTools (no máximo 3 s; só a thread do CDP chama).
bool http(const char* metodo, const std::string& caminho, std::string& corpo) {
    int s = tcp_local(porta());
    if (s < 0) return false;
    std::string pedido = std::string(metodo) + " " + caminho + " HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n";
    std::string r;
    if (mandar_tudo(s, pedido.data(), pedido.size())) {
        for (int i = 0; i < 60; i++) {   // até 3 s
            struct pollfd pf = {s, POLLIN, 0};
            if (poll(&pf, 1, 50) <= 0) continue;
            char b[8192]; ssize_t k = recv(s, b, sizeof b, 0);
            if (k <= 0) break;
            r.append(b, (size_t)k);
            size_t fim = r.find("\r\n\r\n");
            if (fim != std::string::npos) {
                long tam = -1;
                for (size_t p = 0; p < fim; ) {   // Content-Length
                    size_t e = r.find("\r\n", p);
                    if (!strncasecmp(r.c_str() + p, "content-length:", 15)) tam = atol(r.c_str() + p + 15);
                    p = e + 2;
                }
                if (tam >= 0 && r.size() >= fim + 4 + (size_t)tam) break;
            }
        }
    }
    close(s);
    size_t fim = r.find("\r\n\r\n");
    if (r.compare(0, 9, "HTTP/1.1 ") != 0 || fim == std::string::npos) return false;
    corpo = r.substr(fim + 4);
    return r.compare(9, 1, "2") == 0;
}

// Quadro WebSocket do cliente: sempre com máscara (a regra do protocolo).
bool ws_mandar(int s, int opcode, const std::string& dados) {
    std::string f;
    f += (char)(0x80 | opcode);
    size_t n = dados.size();
    if (n < 126) f += (char)(0x80 | n);
    else if (n < 65536) { f += (char)(0x80 | 126); f += (char)(n >> 8); f += (char)(n & 0xFF); }
    else { f += (char)(0x80 | 127); for (int i = 7; i >= 0; i--) f += (char)((uint64_t)n >> (8 * i)); }
    unsigned char m[4];
    for (int i = 0; i < 4; i++) m[i] = (unsigned char)(rand() & 0xFF);
    f.append((const char*)m, 4);
    size_t ini = f.size();
    f += dados;
    for (size_t i = 0; i < n; i++) f[ini + i] ^= m[i & 3];
    return mandar_tudo(s, f.data(), f.size());
}

std::string chave_ws() {
    unsigned char b[16];
    int fd = open("/dev/urandom", O_RDONLY | O_CLOEXEC);
    if (fd < 0 || read(fd, b, 16) != 16) for (int i = 0; i < 16; i++) b[i] = (unsigned char)rand();
    if (fd >= 0) close(fd);
    const char* a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string o;
    for (int i = 0; i < 16; i += 3) {
        unsigned v = b[i] << 16 | (i + 1 < 16 ? b[i + 1] << 8 : 0) | (i + 2 < 16 ? b[i + 2] : 0);
        o += a[v >> 18 & 63]; o += a[v >> 12 & 63];
        o += i + 1 < 16 ? a[v >> 6 & 63] : '=';
        o += i + 2 < 16 ? a[v & 63] : '=';
    }
    return o;
}

// Acha a página no /json (cria uma se não houver) e abre o WebSocket dela. Devolve o socket ou -1.
int conectar(const std::string& url, std::string& sobra) {
    std::string corpo;
    if (!http("GET", "/json", corpo)) return -1;
    std::string ws = achar_pagina(corpo);
    if (ws.empty()) {   // a página foi fechada (ex.: window.close): abre outra com o endereço do Lume
        std::string u;
        for (char c : url) { if (c == '#') u += "%23"; else if (c == '&') u += "%26"; else if (c == ' ') u += "%20"; else u += c; }
        http("PUT", "/json/new?" + u, corpo);
        return -1;
    }
    // ws://127.0.0.1:9333/devtools/page/ID -> /devtools/page/ID
    size_t p = ws.find("://");
    p = p == std::string::npos ? std::string::npos : ws.find('/', p + 3);
    if (p == std::string::npos) return -1;
    int s = tcp_local(porta());
    if (s < 0) return -1;
    std::string pedido = "GET " + ws.substr(p) + " HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                         "Sec-WebSocket-Key: " + chave_ws() + "\r\nSec-WebSocket-Version: 13\r\n\r\n";
    std::string r;
    if (mandar_tudo(s, pedido.data(), pedido.size())) {
        for (int i = 0; i < 60 && r.find("\r\n\r\n") == std::string::npos; i++) {
            struct pollfd pf = {s, POLLIN, 0};
            if (poll(&pf, 1, 50) <= 0) continue;
            char b[4096]; ssize_t k = recv(s, b, sizeof b, 0);
            if (k <= 0) break;
            r.append(b, (size_t)k);
        }
    }
    size_t fim = r.find("\r\n\r\n");
    if (fim == std::string::npos || r.compare(0, 12, "HTTP/1.1 101") != 0) { close(s); return -1; }
    sobra = r.substr(fim + 4);
    return s;
}

// ------------------------------------------------------------------ mensagens que chegam do Chrome
void guardar_quadro(const std::vector<unsigned char>& jpg) {
    int w = 0, h = 0, c = 0;
    unsigned char* rgb = stbi_load_from_memory(jpg.data(), (int)jpg.size(), &w, &h, &c, 3);
    if (!rgb) return;
    std::vector<uint32_t> px((size_t)w * h);
    for (size_t i = 0; i < px.size(); i++) px[i] = (uint32_t)rgb[i * 3] << 16 | (uint32_t)rgb[i * 3 + 1] << 8 | rgb[i * 3 + 2];
    stbi_image_free(rgb);
    pthread_mutex_lock(&mx);
    if (g_quadros) {   // quadro que chegou depois do lume_web_quadros(0) não conta
        if (w != q_w || h != q_h) fprintf(stderr, "[lume-web] quadros de %d x %d\n", w, h);
        q_px.swap(px); q_w = w; q_h = h;
        if (++q_versao == 0) q_versao = 1;
    }
    pthread_mutex_unlock(&mx);
}

void tratar_mensagem(int s, const std::string& m, int& id_proprio) {
    if (m.find("\"Page.screencastFrame\"") != std::string::npos) {
        // Primeiro o "recebi" (sem ele o Chrome para de mandar), depois a decodificação.
        long sessao = campo_num(m, "sessionId", -1);
        char b[96]; snprintf(b, sizeof b, "{\"id\":%d,\"method\":\"Page.screencastFrameAck\",\"params\":{\"sessionId\":%ld}}", id_proprio++, sessao);
        ws_mandar(s, 1, b);
        size_t p = achar_campo(m, "data");
        if (p != std::string::npos && m[p] == '"') {
            size_t f = m.find('"', p + 1);
            if (f != std::string::npos) guardar_quadro(base64(m.data() + p + 1, f - p - 1));
        }
        return;
    }
    if (m.find("\"Inspector.detached\"") != std::string::npos || m.find("\"Inspector.targetCrashed\"") != std::string::npos) {
        shutdown(s, SHUT_RDWR);   // a página foi embora: o fio reconecta
        return;
    }
    if (m.compare(0, 6, "{\"id\":") != 0) return;
    long id = campo_num(m, "id", -1);
    pthread_mutex_lock(&mx);
    for (Espera* e : esperas) {
        if (e->id != id) continue;
        // {"id":N,"result":{"result":{"type":"string","value":"ok"}}} -> ok
        size_t r = achar_campo(m, "result");
        size_t v = r == std::string::npos ? r : achar_campo(m, "value", r);
        std::string t;
        if (v != std::string::npos && m[v] == '"') ler_texto(m, v, e->valor);
        else if (v != std::string::npos) {
            size_t f = v;
            while (f < m.size() && m[f] != ',' && m[f] != '}') f++;
            e->valor = m.substr(v, f - v);
        } else if (campo_texto(m, "description", t)) e->valor = "erro: " + t;
        else if (campo_texto(m, "type", t)) e->valor = t;   // undefined
        else e->valor = m.substr(0, 200);
        e->pronto = 1;
        pthread_cond_broadcast(&cv);
    }
    pthread_mutex_unlock(&mx);
}

std::string pedido_json(int id, const std::string& metodo, const std::string& params) {
    char b[32]; snprintf(b, sizeof b, "{\"id\":%d", id);
    return std::string(b) + ",\"method\":\"" + metodo + "\",\"params\":" + (params.empty() ? "{}" : params) + "}";
}

std::string g_url;   // endereço para abrir uma página nova se a atual sumir (protegido por mx)

void* fio_cdp(void*) {
    int s = -1;
    std::string buf, msg;   // bytes recebidos / mensagem em montagem (quadros fragmentados)
    int ativo = 0;          // screencast ligado nesta conexão
    int id_proprio = 1;     // ids dos pedidos da própria thread (os públicos começam em 1000)
    while (!sair) {
        if (s < 0) {
            pthread_mutex_lock(&mx);
            std::string url = g_url;
            int w = g_w, h = g_h;
            pthread_mutex_unlock(&mx);
            std::string sobra;
            s = conectar(url, sobra);
            if (s < 0) {
                struct pollfd pf = {acorda[0], POLLIN, 0};
                if (poll(&pf, 1, 300) > 0) { char t[64]; if (read(acorda[0], t, sizeof t) < 0) {} }
                continue;
            }
            buf = sobra; msg.clear(); ativo = 0;
            char b[256];
            snprintf(b, sizeof b, "{\"width\":%d,\"height\":%d,\"deviceScaleFactor\":1,\"mobile\":false,\"screenWidth\":%d,\"screenHeight\":%d}", w, h, w, h);
            ws_mandar(s, 1, pedido_json(id_proprio++, "Emulation.setDeviceMetricsOverride", b));
            pthread_mutex_lock(&mx); g_conectado = 1; pthread_mutex_unlock(&mx);
        }
        // screencast: liga/desliga conforme o Lume pediu
        pthread_mutex_lock(&mx);
        int quer = g_quadros, w = g_w, h = g_h;
        int refazer = g_refazer; g_refazer = 0;
        if (refazer && ativo) ativo = -1;   // tamanho novo: para e liga de novo
        std::vector<Pedido> lote(fila.begin(), fila.end());
        fila.clear();
        pthread_mutex_unlock(&mx);
        bool ok = true;
        if (refazer) {   // tamanho novo: primeiro a página, depois as imagens; e um redesenho forçado, porque o Chrome
                         // nem sempre manda imagem de uma página parada que só mudou de tamanho
            char b[256];
            snprintf(b, sizeof b, "{\"width\":%d,\"height\":%d,\"deviceScaleFactor\":1,\"mobile\":false,\"screenWidth\":%d,\"screenHeight\":%d}", w, h, w, h);
            ok = ws_mandar(s, 1, pedido_json(id_proprio++, "Emulation.setDeviceMetricsOverride", b));
        }
        if (quer != ativo) {
            char b[200];
            if (ativo < 0) { ok = ws_mandar(s, 1, pedido_json(id_proprio++, "Page.stopScreencast", "{}")); ativo = 0; }
            if (quer) snprintf(b, sizeof b, "{\"format\":\"jpeg\",\"quality\":80,\"maxWidth\":%d,\"maxHeight\":%d,\"everyNthFrame\":1}", w, h);
            ok = ws_mandar(s, 1, pedido_json(id_proprio++, quer ? "Page.startScreencast" : "Page.stopScreencast", quer ? b : "{}"));
            ativo = quer;
        }
        if (ok && refazer) ok = ws_mandar(s, 1, pedido_json(id_proprio++, "Runtime.evaluate",
            "{\"expression\":\"(function(){var e=document.documentElement;e.style.opacity='0.999';requestAnimationFrame(function(){requestAnimationFrame(function(){e.style.opacity=''})})})()\"}"));
        for (size_t i = 0; ok && i < lote.size(); i++) ok = ws_mandar(s, 1, pedido_json(lote[i].id, lote[i].metodo, lote[i].params));

        struct pollfd pf[2] = {{s, POLLIN, 0}, {acorda[0], POLLIN, 0}};
        if (ok && poll(pf, 2, 200) > 0) {
            if (pf[1].revents) { char t[64]; if (read(acorda[0], t, sizeof t) < 0) {} }
            if (pf[0].revents) {
                char b[65536];
                ssize_t k = recv(s, b, sizeof b, 0);
                if (k <= 0) ok = false;
                else buf.append(b, (size_t)k);
            }
        }
        // quadros WebSocket completos que já estão no buf
        size_t p = 0;
        while (ok) {
            if (buf.size() - p < 2) break;
            const unsigned char* d = (const unsigned char*)buf.data() + p;
            int fin = d[0] & 0x80, op = d[0] & 0x0F, mask = d[1] & 0x80;
            uint64_t n = d[1] & 0x7F; size_t cab = 2;
            if (n == 126) { if (buf.size() - p < 4) break; n = (uint64_t)d[2] << 8 | d[3]; cab = 4; }
            else if (n == 127) {
                if (buf.size() - p < 10) break;
                n = 0; for (int i = 0; i < 8; i++) n = n << 8 | d[2 + i];
                cab = 10;
            }
            if (n > (64u << 20)) { ok = false; break; }   // nada do Chrome passa de 64 MB: conexão estragada
            size_t mk = mask ? 4 : 0;
            if (buf.size() - p < cab + mk + n) break;
            std::string dados = buf.substr(p + cab + mk, (size_t)n);
            if (mask) for (size_t i = 0; i < dados.size(); i++) dados[i] ^= d[cab + (i & 3)];
            p += cab + mk + (size_t)n;
            if (op == 8) { ok = false; break; }                       // fechar
            if (op == 9) { ok = ws_mandar(s, 10, dados); continue; }  // ping -> pong
            if (op == 10) continue;                                   // pong
            if (op == 1 || op == 2) msg = dados;
            else if (op == 0) msg += dados;                           // continuação
            else continue;
            if (fin) { tratar_mensagem(s, msg, id_proprio); msg.clear(); }
        }
        if (p) buf.erase(0, p);
        if (!ok) {
            close(s); s = -1; g_conectado = 0;
            pthread_mutex_lock(&mx);   // pedidos velhos vão embora e quem esperava resposta desiste
            fila.clear();
            for (Espera* e : esperas) { e->pronto = 1; e->valor.clear(); }
            pthread_cond_broadcast(&cv);
            pthread_mutex_unlock(&mx);
        }
    }
    if (s >= 0) close(s);
    g_conectado = 0;
    return NULL;
}

// Põe um pedido na fila (de qualquer thread). Sem conexão com a página o pedido é descartado (um clique feito
// enquanto o Chrome sobe não vale segundos depois). lume_web_quadros não passa por aqui: vale quando conectar.
int pedir(const char* metodo, const std::string& params, bool mover = false) {
    pthread_mutex_lock(&mx);
    int id = -1;
    if (fio_vivo && g_conectado) {
        if (mover && !fila.empty() && fila.back().mover) fila.back().params = params;
        else {
            if (fila.size() >= 256) fila.pop_front();   // o Chrome travou: não cresce sem fim
            id = prox_id++;
            fila.push_back(Pedido{id, metodo, params, mover});
        }
    }
    pthread_mutex_unlock(&mx);
    acordar();
    return id;
}

}  // namespace

// ================================================================== interface pública
// Não espera o Chrome subir nem o CDP conectar: dispara o processo (ou vê que já está rodando) e volta na hora; a
// thread conecta sozinha e tenta de novo a cada 0,3 s. Pode ser chamada da thread do emulador e da principal: a
// trava "subindo" garante um Chrome só quando as duas chamam juntas.
static pthread_mutex_t subindo = PTHREAD_MUTEX_INITIALIZER;
static int iniciar(const char* chrome, const char* perfil, const char* url, int w, int h);
extern "C" int lume_web_iniciar(const char* chrome, const char* perfil, const char* url, int w, int h) {
    if (!chrome || !perfil || !url || w <= 0 || h <= 0) return -1;
    pthread_mutex_lock(&subindo);
    int r = iniciar(chrome, perfil, url, w, h);
    pthread_mutex_unlock(&subindo);
    return r;
}
static int iniciar(const char* chrome, const char* perfil, const char* url, int w, int h) {
    pthread_mutex_lock(&mx);
    bool mudou = g_w != w || g_h != h;
    g_w = w; g_h = h; g_url = url;
    bool vivo = fio_vivo;
    pthread_mutex_unlock(&mx);
    if (!processo_ok(ler_pid())) {
        if (subir_chrome(chrome, perfil, url, w, h) != 0) { fprintf(stderr, "[lume-web] não deu para abrir o Chrome\n"); return -1; }
        fprintf(stderr, "[lume-web] Chrome aberto (pid %d)\n", (int)ler_pid());
    } else fprintf(stderr, "[lume-web] reaproveitando o Chrome que já estava aberto (pid %d)\n", (int)ler_pid());
    if (!vivo) {
        if (acorda[0] < 0 && pipe2(acorda, O_CLOEXEC | O_NONBLOCK) != 0) return -1;
        sair = 0;
        pthread_mutex_lock(&mx);
        fio_vivo = pthread_create(&fio, NULL, fio_cdp, NULL) == 0;
        vivo = fio_vivo;
        pthread_mutex_unlock(&mx);
        if (!vivo) return -1;
    } else if (mudou) {
        char b[256];
        snprintf(b, sizeof b, "{\"width\":%d,\"height\":%d,\"deviceScaleFactor\":1,\"mobile\":false,\"screenWidth\":%d,\"screenHeight\":%d}", w, h, w, h);
        pedir("Emulation.setDeviceMetricsOverride", b);
    }
    return 0;
}

extern "C" void lume_web_parar(void) {
    pthread_mutex_lock(&mx);
    bool vivo = fio_vivo;
    pthread_mutex_unlock(&mx);
    if (vivo) {
        sair = 1; acordar();
        pthread_join(fio, NULL);
        pthread_mutex_lock(&mx);
        fio_vivo = false; fila.clear();
        for (Espera* e : esperas) { e->pronto = 1; e->valor.clear(); }
        pthread_cond_broadcast(&cv);
        pthread_mutex_unlock(&mx);
    }
    matar_chrome();
    pthread_mutex_lock(&mx);
    q_px.clear(); q_w = q_h = 0; g_quadros = 0; g_botoes = 0;
    pthread_mutex_unlock(&mx);
}

extern "C" uint32_t lume_web_versao(void) {
    pthread_mutex_lock(&mx); uint32_t v = q_versao; pthread_mutex_unlock(&mx); return v;
}

extern "C" void lume_web_tamanho(int w, int h) {
    if (w <= 0 || h <= 0) return;
    pthread_mutex_lock(&mx);
    bool mudou = g_w != w || g_h != h; g_w = w; g_h = h; if (mudou) g_refazer = 1;
    pthread_mutex_unlock(&mx);
    if (mudou) acordar();   // a thread muda a página e religa as imagens
}

extern "C" int lume_web_rodando(void) { return processo_ok(ler_pid()) ? 1 : 0; }
extern "C" int lume_web_conectado(void) { return g_conectado ? 1 : 0; }

extern "C" void lume_web_quadros(int ligado) {
    pthread_mutex_lock(&mx);
    g_quadros = ligado ? 1 : 0;
    pthread_mutex_unlock(&mx);
    acordar();
}

extern "C" int lume_web_quadro(uint32_t* px, int w, int h, uint32_t* versao) {
    if (!px || w <= 0 || h <= 0 || !versao) return 0;
    pthread_mutex_lock(&mx);
    if (q_px.empty() || q_versao == *versao) { pthread_mutex_unlock(&mx); return 0; }
    // encaixa mantendo a proporção; o que sobra fica preto
    int dw = w, dh = (int)((int64_t)q_h * w / q_w);
    if (dh > h) { dh = h; dw = (int)((int64_t)q_w * h / q_h); }
    if (dw < 1) dw = 1;
    if (dh < 1) dh = 1;
    int ox = (w - dw) / 2, oy = (h - dh) / 2;
    for (int y = 0; y < h; y++) {
        uint32_t* l = px + (size_t)y * w;
        if (y < oy || y >= oy + dh) { memset(l, 0, sizeof(uint32_t) * w); continue; }
        const uint32_t* o = q_px.data() + (size_t)((int64_t)(y - oy) * q_h / dh) * q_w;
        for (int x = 0; x < w; x++)
            l[x] = (x < ox || x >= ox + dw) ? 0 : o[(int64_t)(x - ox) * q_w / dw];
    }
    *versao = q_versao;
    pthread_mutex_unlock(&mx);
    return 1;
}

extern "C" void lume_web_mouse(int x, int y, int tipo) {
    char b[200];
    pthread_mutex_lock(&mx);
    if (tipo == 1) g_botoes = 1;
    else if (tipo == 2) g_botoes = 0;
    int bt = g_botoes;
    pthread_mutex_unlock(&mx);
    if (tipo == 0)
        snprintf(b, sizeof b, "{\"type\":\"mouseMoved\",\"x\":%d,\"y\":%d,\"button\":\"%s\",\"buttons\":%d}", x, y, bt ? "left" : "none", bt);
    else
        snprintf(b, sizeof b, "{\"type\":\"%s\",\"x\":%d,\"y\":%d,\"button\":\"left\",\"buttons\":%d,\"clickCount\":1}",
                 tipo == 1 ? "mousePressed" : "mouseReleased", x, y, bt);
    pedir("Input.dispatchMouseEvent", b, tipo == 0);
}

extern "C" void lume_web_rolar(int x, int y, int dy) {
    char b[160];
    snprintf(b, sizeof b, "{\"type\":\"mouseWheel\",\"x\":%d,\"y\":%d,\"deltaX\":0,\"deltaY\":%d}", x, y, dy);
    pedir("Input.dispatchMouseEvent", b);
}

extern "C" void lume_web_tecla(const char* nome) {
    struct T { const char* nome; const char* code; int vk; const char* texto; };
    static const T tab[] = {
        {"Enter", "Enter", 13, "\\r"}, {"Backspace", "Backspace", 8, NULL}, {"Escape", "Escape", 27, NULL},
        {"Tab", "Tab", 9, NULL}, {"Space", "Space", 32, " "}, {"Delete", "Delete", 46, NULL},
        {"ArrowUp", "ArrowUp", 38, NULL}, {"ArrowDown", "ArrowDown", 40, NULL},
        {"ArrowLeft", "ArrowLeft", 37, NULL}, {"ArrowRight", "ArrowRight", 39, NULL},
        {"Home", "Home", 36, NULL}, {"End", "End", 35, NULL}, {"PageUp", "PageUp", 33, NULL}, {"PageDown", "PageDown", 34, NULL},
        {"MediaPlayPause", "MediaPlayPause", 179, NULL}, {"MediaTrackNext", "MediaTrackNext", 176, NULL},
        {"MediaTrackPrevious", "MediaTrackPrevious", 177, NULL}, {"MediaStop", "MediaStop", 178, NULL},
        {"AudioVolumeUp", "AudioVolumeUp", 175, NULL}, {"AudioVolumeDown", "AudioVolumeDown", 174, NULL},
        {"AudioVolumeMute", "AudioVolumeMute", 173, NULL},
    };
    if (!nome) return;
    const T* t = NULL;
    for (const T& e : tab) if (!strcmp(e.nome, nome)) t = &e;
    if (!t) { fprintf(stderr, "[lume-web] tecla desconhecida: %s\n", nome); return; }
    const char* chave = strcmp(t->nome, "Space") ? t->nome : " ";
    char b[256];
    snprintf(b, sizeof b, "{\"type\":\"keyDown\",\"key\":\"%s\",\"code\":\"%s\",\"windowsVirtualKeyCode\":%d,\"nativeVirtualKeyCode\":%d%s%s%s}",
             chave, t->code, t->vk, t->vk, t->texto ? ",\"text\":\"" : "", t->texto ? t->texto : "", t->texto ? "\"" : "");
    pedir("Input.dispatchKeyEvent", b);
    snprintf(b, sizeof b, "{\"type\":\"keyUp\",\"key\":\"%s\",\"code\":\"%s\",\"windowsVirtualKeyCode\":%d,\"nativeVirtualKeyCode\":%d}",
             chave, t->code, t->vk, t->vk);
    pedir("Input.dispatchKeyEvent", b);
}

extern "C" void lume_web_texto(const char* utf8) {
    if (utf8 && *utf8) pedir("Input.insertText", "{\"text\":" + json_texto(utf8) + "}");
}

extern "C" void lume_web_js(const char* expr) {
    if (expr && *expr) pedir("Runtime.evaluate", "{\"expression\":" + json_texto(expr) + "}");
}

extern "C" void lume_web_ir(const char* url) {
    if (!url || !*url) return;
    pthread_mutex_lock(&mx);
    g_url = url;
    pthread_mutex_unlock(&mx);
    pedir("Page.navigate", "{\"url\":" + json_texto(url) + "}");
}

extern "C" int lume_web_avaliar(const char* expr, char* saida, int n, int ms) {
    if (saida && n > 0) saida[0] = 0;
    if (!expr || !g_conectado) return 0;
    Espera e{-1, 0, ""};
    // o id só existe depois de entrar na fila; a espera é registrada antes da resposta poder chegar (mesmo mutex)
    pthread_mutex_lock(&mx);
    if (!fio_vivo) { pthread_mutex_unlock(&mx); return 0; }
    e.id = prox_id++;
    fila.push_back(Pedido{e.id, "Runtime.evaluate",
                          "{\"expression\":" + json_texto(expr) + ",\"returnByValue\":true,\"awaitPromise\":true}", false});
    esperas.push_back(&e);
    pthread_mutex_unlock(&mx);
    acordar();
    struct timespec fim; clock_gettime(CLOCK_REALTIME, &fim);
    fim.tv_sec += ms / 1000; fim.tv_nsec += (long)(ms % 1000) * 1000000L;
    if (fim.tv_nsec >= 1000000000L) { fim.tv_sec++; fim.tv_nsec -= 1000000000L; }
    pthread_mutex_lock(&mx);
    while (!e.pronto) if (pthread_cond_timedwait(&cv, &mx, &fim) == ETIMEDOUT) break;
    for (size_t i = 0; i < esperas.size(); i++) if (esperas[i] == &e) { esperas.erase(esperas.begin() + i); break; }
    int r = e.pronto && !e.valor.empty();
    if (r && saida && n > 0) { strncpy(saida, e.valor.c_str(), n - 1); saida[n - 1] = 0; }
    pthread_mutex_unlock(&mx);
    return r;
}
