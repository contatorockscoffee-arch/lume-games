// 2.4.9: reconexão quando a velocidade despenca (ex.: Archive a 10-20 MB/s caindo para menos de
// 1 MB/s depois de um tempo). Mesma regra do desktop (desktop/velocidade.js); mudou aqui, mude lá.
//
// Contra loop (o vigia antigo derrubava a conexão a cada 15 s e o download "voltava"):
//  - velocidade = média dos últimos 10 s; "boa velocidade" = melhor média do download inteiro;
//  - só reconecta depois de 30 s seguidos abaixo de 30% dessa marca, com a conexão aquecida
//    (20 s) e a marca de pelo menos 1 MB/s;
//  - reconectar não ajudou (conexão nova abaixo da metade da marca em 60 s): a espera até a
//    próxima reconexão dobra (1 → 2 → 4 … até 15 min); ajudou, volta a 1 min;
//  - conexão em que o servidor ignorou o Range (200) não reconecta por lentidão.
// Desktop 3.4.2: conexão nova 4x mais rápida que a lenta também AJUDOU (espera volta a 1 min) e vira a nova
// marca. Antes o Archive (pico de 120 MB/s, conexões novas a 20 MB/s) subia a espera até 15 min a 300 KB/s.
// Funções puras em C para o teste rodar no PC: ps4/tests/test_velocidade.c.
#ifndef LUME_VELOCIDADE_H
#define LUME_VELOCIDADE_H
#include <string.h>

#define LSW_JANELA_MS 10000LL
#define LSW_MIN_JANELA_MS 5000LL
#define LSW_RATIO 0.30
#define LSW_LOW_FOR_MS 30000LL
#define LSW_WARMUP_MS 20000LL
#define LSW_MIN_BEST (1024.0 * 1024.0)
#define LSW_COOLDOWN_MS 60000LL
#define LSW_MAX_COOLDOWN_MS (15LL * 60000LL)
#define LSW_EVAL_MS 60000LL
#define LSW_MAXS 64

typedef struct {
    int ready;                       // 0 = zerado (memset): lume_sw_start inicializa
    double best, connBest, lowSpeed;
    long long cooldown, lastReconnect, connStart, lowSince;
    int pendingEval, evaluated, enabled;
    int n; long long t[LSW_MAXS]; long long b[LSW_MAXS];
} LumeSlowWatch;

static inline void lume_sw_evaluate(LumeSlowWatch* w) {
    if (w->evaluated) return;
    w->evaluated = 1;
    if (!w->pendingEval) return;
    w->pendingEval = 0;
    if (w->connBest >= w->best * 0.5) w->cooldown = LSW_COOLDOWN_MS;
    else if (w->lowSpeed > 0 && w->connBest >= w->lowSpeed * 4) { w->cooldown = LSW_COOLDOWN_MS; w->best = w->connBest; }   // ajudou: nova marca
    else { w->cooldown *= 2; if (w->cooldown > LSW_MAX_COOLDOWN_MS) w->cooldown = LSW_MAX_COOLDOWN_MS; }
}
// Início de cada conexão. canReconnect = 0 quando o servidor ignorou o Range (200).
static inline void lume_sw_start(LumeSlowWatch* w, long long nowMs, int canReconnect) {
    if (!w->ready) { memset(w, 0, sizeof *w); w->ready = 1; w->cooldown = LSW_COOLDOWN_MS; w->lastReconnect = -(1LL << 40); }
    w->connStart = nowMs; w->connBest = 0; w->lowSince = 0; w->enabled = canReconnect; w->evaluated = 0;
    w->n = 1; w->t[0] = nowMs; w->b[0] = 0;
}
// bytes = total recebido nesta conexão. 1 = hora de reconectar.
static inline int lume_sw_sample(LumeSlowWatch* w, long long nowMs, long long bytes) {
    if (!w->ready) return 0;
    if (w->n >= LSW_MAXS) { memmove(w->t, w->t + 1, sizeof(long long) * (LSW_MAXS - 1)); memmove(w->b, w->b + 1, sizeof(long long) * (LSW_MAXS - 1)); w->n--; }
    w->t[w->n] = nowMs; w->b[w->n] = bytes; w->n++;
    while (w->n > 2 && nowMs - w->t[1] >= LSW_JANELA_MS) {
        memmove(w->t, w->t + 1, sizeof(long long) * (size_t)(w->n - 1)); memmove(w->b, w->b + 1, sizeof(long long) * (size_t)(w->n - 1)); w->n--;
    }
    long long dt = nowMs - w->t[0];
    if (dt < LSW_MIN_JANELA_MS) return 0;
    double speed = (double)(bytes - w->b[0]) / ((double)dt / 1000.0);
    long long age = nowMs - w->connStart;
    if (age >= LSW_WARMUP_MS) { if (speed > w->connBest) w->connBest = speed; if (speed > w->best) w->best = speed; }
    if (age >= LSW_EVAL_MS) lume_sw_evaluate(w);
    if (!w->enabled || age < LSW_WARMUP_MS || w->best < LSW_MIN_BEST || speed >= w->best * LSW_RATIO) { w->lowSince = 0; return 0; }
    if (!w->lowSince) w->lowSince = nowMs;
    if (nowMs - w->lowSince < LSW_LOW_FOR_MS || nowMs - w->lastReconnect < w->cooldown) return 0;
    lume_sw_evaluate(w);
    w->lastReconnect = nowMs; w->pendingEval = 1; w->lowSince = 0; w->lowSpeed = speed;
    return 1;
}
#endif
