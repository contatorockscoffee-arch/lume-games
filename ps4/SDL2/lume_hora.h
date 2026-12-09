// Hora certa do aparelho (relógio da tela e data dos estados salvos).
// PS4: o sistema converte pelo fuso escolhido nas configurações do console. Bartop: a imagem não traz a tabela de fusos; sem
// nada configurado vale o horário de Brasília.
#pragma once
#include <stdint.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
#ifndef LUME_LINUX
extern "C" int lume_utc_para_local(int64_t utc, int64_t* local, void* fuso, void* verao) __asm__("sceKernelConvertUtcToLocaltime");
#endif
static inline bool lume_hora_local(time_t t, struct tm* o) {
#ifdef LUME_LINUX
    static bool pronto = false; if (!pronto) { pronto = true; if (access("/etc/localtime", F_OK) != 0) setenv("TZ", "<-03>3", 0); tzset(); }
    return localtime_r(&t, o) != nullptr;
#else
    int64_t l = 0, a[4] = {0}, b[4] = {0}; if (lume_utc_para_local((int64_t)t, &l, a, b) == 0 && l > 0) { time_t v = (time_t)l; return gmtime_r(&v, o) != nullptr; }
    return localtime_r(&t, o) != nullptr;
#endif
}
// Minutos desde a meia-noite, ou -1 se o aparelho ainda não sabe a data.
static inline int lume_hora_minutos(void) { struct tm o; return lume_hora_local(time(nullptr), &o) && o.tm_year >= 124 ? o.tm_hour * 60 + o.tm_min : -1; }
