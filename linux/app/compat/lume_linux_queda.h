// Lume no Linux: quando o Lume ou um emulador cai, o /data/lume.log mostra onde (arquivo e endereço de cada função).
// Antes só aparecia "Segmentation fault". Instalar depois do SDL: ele também trata estes sinais (devolve o teclado) e
// continua sendo chamado em seguida, e o programa termina com o mesmo código de antes (ex.: 139).
#pragma once
#include <execinfo.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

static const int LUME_QUEDA_SINAIS[5] = {SIGSEGV, SIGBUS, SIGILL, SIGFPE, SIGABRT};
static struct sigaction lume_queda_antes[5];
static void lume_queda(int sinal, siginfo_t* info, void* ctx) {
    (void)ctx;
    char t[96]; int n = snprintf(t, sizeof t, "[lume] queda: sinal %d, endereco %p\n", sinal, info ? info->si_addr : NULL);
    if (write(2, t, (size_t)n) < 0) {}
    void* p[48]; backtrace_symbols_fd(p, backtrace(p, 48), 2);
    for (int i = 0; i < 5; i++) if (LUME_QUEDA_SINAIS[i] == sinal) sigaction(sinal, &lume_queda_antes[i], NULL);
    raise(sinal);   // entregue ao sair daqui: SDL e depois o padrão do sistema
}
static inline void lume_queda_instalar(void) {
    void* p[2]; backtrace(p, 2);   // carrega a libgcc agora: dentro da queda não dá para usar malloc
    static char pilha[65536]; stack_t s; memset(&s, 0, sizeof s); s.ss_sp = pilha; s.ss_size = sizeof pilha; sigaltstack(&s, NULL);
    struct sigaction a; memset(&a, 0, sizeof a); a.sa_sigaction = lume_queda; a.sa_flags = SA_SIGINFO | SA_ONSTACK; sigemptyset(&a.sa_mask);
    for (int i = 0; i < 5; i++) sigaction(LUME_QUEDA_SINAIS[i], &a, &lume_queda_antes[i]);
}
