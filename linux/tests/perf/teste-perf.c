// Relógio para os emuladores (lume_perf.h): o Lutro não abria nenhum jogo sem ele.
#include <stdio.h>
#include "lume_perf.h"
static retro_time_t t = 1000;
static retro_time_t RETRO_CALLCONV relogio(void) { return t; }
int main(void) {
    struct retro_perf_callback p; struct retro_perf_counter c = {"teste", 0, 0, 0, false};
    int ok = lume_perf_preencher(&p, relogio);
    p.perf_register(&c); p.perf_start(&c); t += 250; p.perf_stop(&c); p.perf_log();
    printf("%d %d %d %d %d %d\n", ok, (int)p.get_time_usec(), (int)c.total, (int)c.call_cnt, c.registered, lume_perf_preencher(NULL, relogio));
    return 0;
}
