// Relógio que alguns emuladores pedem ao Lume (RETRO_ENVIRONMENT_GET_PERF_INTERFACE). Sem ele o Lutro não abre jogo
// nenhum. Quem usa este arquivo dá a função do relógio, em microssegundos.
#pragma once
#include <string.h>
#include "libretro.h"
static retro_perf_get_time_usec_t lume_perf_relogio;
static retro_perf_tick_t RETRO_CALLCONV lume_perf_agora(void) { return (retro_perf_tick_t)lume_perf_relogio(); }
static uint64_t RETRO_CALLCONV lume_perf_cpu(void) { return 0; }   // 0 = o emulador não supõe instrução especial nenhuma
static void RETRO_CALLCONV lume_perf_registra(struct retro_perf_counter* c) { c->registered = true; }
static void RETRO_CALLCONV lume_perf_comeca(struct retro_perf_counter* c) { c->call_cnt++; c->start = lume_perf_agora(); }
static void RETRO_CALLCONV lume_perf_para(struct retro_perf_counter* c) { c->total += lume_perf_agora() - c->start; }
static void RETRO_CALLCONV lume_perf_mostra(void) {}
static inline bool lume_perf_preencher(struct retro_perf_callback* p, retro_perf_get_time_usec_t relogio) {
    if (!p) return true;   // só perguntou se existe
    lume_perf_relogio = relogio; memset(p, 0, sizeof *p);
    p->get_time_usec = relogio; p->get_cpu_features = lume_perf_cpu; p->get_perf_counter = lume_perf_agora;
    p->perf_register = lume_perf_registra; p->perf_start = lume_perf_comeca; p->perf_stop = lume_perf_para; p->perf_log = lume_perf_mostra;
    return true;
}
