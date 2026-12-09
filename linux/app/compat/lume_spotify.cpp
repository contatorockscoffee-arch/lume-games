// Ver lume_spotify.h. O /usr/bin/lume-spotify (LUME_SPOTIFY troca o programa nos testes) roda por posix_spawn,
// que no glibc não copia a memória do Lume (vfork): abrir o programa durante o jogo não trava as outras threads.
#include "lume_spotify.h"
#include <pthread.h>
#include <fcntl.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

extern char** environ;

static void copia(char* d, size_t n, const char* s, size_t len) { if (len >= n) len = n - 1; memcpy(d, s, len); d[len] = 0; }

extern "C" void lume_spotify_ler(const char* t, LumeSpotEstado* e) {
    uint32_t v = e->versao; memset(e, 0, sizeof *e); e->versao = v + 1; e->volume = -1;
    while (t && *t) {
        const char* fim = strchr(t, '\n'); size_t n = fim ? (size_t)(fim - t) : strlen(t);
        const char* eq = (const char*)memchr(t, '=', n);
        if (eq) {
            size_t k = (size_t)(eq - t), vn = n - k - 1; const char* val = eq + 1;
            if (vn && val[vn - 1] == '\r') vn--;
            int num = atoi(val);
            if (k == 6 && !strncmp(t, "ligado", 6)) e->ligado = num != 0;
            else if (k == 9 && !strncmp(t, "conectado", 9)) e->conectado = num != 0;
            else if (k == 7 && !strncmp(t, "tocando", 7)) e->tocando = num != 0;
            else if (k == 6 && !strncmp(t, "volume", 6)) e->volume = vn ? (num < 0 ? 0 : num > 100 ? 100 : num) : -1;
            else if (k == 6 && !strncmp(t, "titulo", 6)) copia(e->titulo, sizeof e->titulo, val, vn);
            else if (k == 7 && !strncmp(t, "artista", 7)) copia(e->artista, sizeof e->artista, val, vn);
            else if (k == 5 && !strncmp(t, "aviso", 5)) copia(e->aviso, sizeof e->aviso, val, vn);
        }
        if (!fim) break; t = fim + 1;
    }
}

static const char* prog() { const char* p = getenv("LUME_SPOTIFY"); return p && *p ? p : "/usr/bin/lume-spotify"; }

// Roda "lume-spotify ARG" e guarda até n-1 bytes da saída. Tempo máximo: o próprio lume-spotify limita o D-Bus.
static bool roda(const char* arg, char* out, size_t n) {
    int fd[2]; if (pipe(fd) != 0) return false;
    posix_spawn_file_actions_t fa; posix_spawn_file_actions_init(&fa);
    posix_spawn_file_actions_adddup2(&fa, fd[1], 1);
    posix_spawn_file_actions_addclose(&fa, fd[0]);
    posix_spawn_file_actions_addopen(&fa, 2, "/dev/null", O_WRONLY, 0);
    char* argv[] = {(char*)prog(), (char*)arg, nullptr}; pid_t pid = -1;
    int r = posix_spawn(&pid, prog(), &fa, nullptr, argv, environ);
    posix_spawn_file_actions_destroy(&fa); close(fd[1]);
    size_t k = 0;
    if (r == 0) { ssize_t g; char lixo[256]; while ((g = read(fd[0], k + 1 < n ? out + k : lixo, k + 1 < n ? n - 1 - k : sizeof lixo)) > 0) if (k + 1 < n) k += (size_t)g; }
    close(fd[0]); if (n) out[k] = 0;
    if (r != 0) return false;
    int st = 0; waitpid(pid, &st, 0); return WIFEXITED(st) && WEXITSTATUS(st) == 0;
}

static pthread_mutex_t mtx = PTHREAD_MUTEX_INITIALIZER; static pthread_cond_t cond = PTHREAD_COND_INITIALIZER;
static bool iniciada = false, lerJa = false; static int aberto = 0; static int fila[8], nFila = 0;
static LumeSpotEstado atual = {0, 0, 0, -1, "", "", "Procurando o Spotify…", 1};

static void le() {
    char b[2048]; LumeSpotEstado e;
    pthread_mutex_lock(&mtx); e = atual; pthread_mutex_unlock(&mtx);
    if (!roda("estado", b, sizeof b) && !b[0]) snprintf(b, sizeof b, "aviso=O Spotify não respondeu\n");
    lume_spotify_ler(b, &e);
    pthread_mutex_lock(&mtx); e.versao = atual.versao + 1; atual = e; pthread_mutex_unlock(&mtx);
}
static void* trabalha(void*) {
    static const char* const ARG[] = {"", "", "", "tocar", "anterior", "proxima", "mais", "menos"};
    for (;;) {
        pthread_mutex_lock(&mtx);
        // fechado e sem pedido: dorme sem prazo (nenhum processador gasto). Aberto: lê de novo a cada segundo.
        while (!aberto && !nFila) pthread_cond_wait(&cond, &mtx);
        if (!nFila && !lerJa) { timespec t; clock_gettime(CLOCK_REALTIME, &t); t.tv_sec += 1; pthread_cond_timedwait(&cond, &mtx, &t); }
        lerJa = false;
        int a = nFila ? fila[0] : 0; if (nFila) { memmove(fila, fila + 1, sizeof(int) * (size_t)--nFila); }
        bool ler = aberto || a;   // fechado, só lê de novo depois de um comando
        pthread_mutex_unlock(&mtx);
        if (a >= SPOT_TOCAR && a <= SPOT_MENOS) { char lixo[256]; roda(ARG[a], lixo, sizeof lixo); }
        if (ler) le();
    }
    return nullptr;
}
static void inicia() {   // (com mtx) a thread só nasce no primeiro uso do painel
    if (iniciada) return;
    pthread_t t; pthread_attr_t at; pthread_attr_init(&at); pthread_attr_setdetachstate(&at, PTHREAD_CREATE_DETACHED);
    pthread_attr_setstacksize(&at, 256 * 1024);
    iniciada = pthread_create(&t, &at, trabalha, nullptr) == 0; pthread_attr_destroy(&at);
}
extern "C" void lume_spotify_painel(int a) {
    pthread_mutex_lock(&mtx); if (a && !aberto) lerJa = true;   // abriu: mostra a música na hora, sem esperar 1 s
    aberto = a; if (a) inicia(); pthread_cond_signal(&cond); pthread_mutex_unlock(&mtx);
}
extern "C" void lume_spotify_comando(int acao) {
    pthread_mutex_lock(&mtx); inicia();
    if (nFila < 8) fila[nFila++] = acao;
    // volume aparece na hora (a leitura confirma em seguida)
    if (acao == SPOT_MAIS || acao == SPOT_MENOS) { if (atual.volume >= 0) { atual.volume += acao == SPOT_MAIS ? 5 : -5; if (atual.volume > 100) atual.volume = 100; if (atual.volume < 0) atual.volume = 0; atual.versao++; } }
    if (acao == SPOT_TOCAR && atual.conectado) { atual.tocando = !atual.tocando; atual.versao++; }
    pthread_cond_signal(&cond); pthread_mutex_unlock(&mtx);
}
extern "C" void lume_spotify_estado(LumeSpotEstado* out) { pthread_mutex_lock(&mtx); *out = atual; pthread_mutex_unlock(&mtx); }
