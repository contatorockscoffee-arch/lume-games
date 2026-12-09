// Fluidez da interface: tempo de cada quadro (registro opcional, só números), economia automática e o grupo de threads que
// pinta a tela em pedaços. Sem SDL nem PS4 nas contas, para o teste rodar no PC (ps4/tests/test_fluidez.cpp).
#pragma once
#include <stdint.h>
#include <string.h>

// ---- tempos: histograma de 0,1 ms até 60 ms
struct LumeTempos { uint32_t h[601], n; float pior; };
static inline void lume_tempos_zera(LumeTempos* t) { memset(t, 0, sizeof *t); }
static inline void lume_tempos_poe(LumeTempos* t, float ms) { int i = (int)(ms * 10 + .5f); t->h[i < 0 ? 0 : i > 600 ? 600 : i]++; t->n++; if (ms > t->pior) t->pior = ms; }
static inline float lume_tempos_corte(const LumeTempos* t, float p) { uint32_t alvo = (uint32_t)(t->n * p), s = 0; for (int i = 0; i <= 600; i++) { s += t->h[i]; if (s > alvo) return i == 600 ? t->pior : i / 10.f; } return t->pior; }

// ---- economia: 60 quadros seguidos de movimento com a média acima do limite sobem um nível (até 3). Não volta sozinho:
// ficar trocando chamaria mais atenção do que a economia.
struct LumeEconomia { int nivel, n; float soma; };
static const float LUME_QUADRO_LIMITE = 12.f;       // ms de trabalho em cada quadro de 16,7
static inline bool lume_economia(LumeEconomia* e, float ms) {      // devolve se o nível mudou
    e->soma += ms > 50 ? 50 : ms; if (++e->n < 60) return false;
    float m = e->soma / e->n; e->n = 0; e->soma = 0; if (m <= LUME_QUADRO_LIMITE || e->nivel >= 3) return false;
    e->nivel++; return true;
}

// ---- tarefas em paralelo, sem trava. "vez" junta a rodada, o total e a próxima tarefa num número só: quem acorda atrasado
// nunca pega uma tarefa de outra rodada. Quem chama também trabalha, então uma ajudante que demora a acordar não segura o quadro.
struct LumeGrupo { uint64_t vez; int feitas; void (*fn)(int, void*); void* dado; };
static inline bool lume_grupo_passo(LumeGrupo* g) {     // faz uma tarefa; falso = não há mais
    uint64_t v = __atomic_load_n(&g->vez, __ATOMIC_ACQUIRE);
    for (;;) {
        uint32_t i = v & 0xFFFF, n = (v >> 16) & 0xFFFF; if (i >= n) return false;
        if (__atomic_compare_exchange_n(&g->vez, &v, v + 1, false, __ATOMIC_ACQ_REL, __ATOMIC_ACQUIRE)) { g->fn((int)i, g->dado); __atomic_add_fetch(&g->feitas, 1, __ATOMIC_ACQ_REL); return true; }
    }
}
static inline void lume_grupo_abre(LumeGrupo* g, void (*fn)(int, void*), int n, void* dado) {
    g->fn = fn; g->dado = dado; __atomic_store_n(&g->feitas, 0, __ATOMIC_RELEASE);
    __atomic_store_n(&g->vez, (((__atomic_load_n(&g->vez, __ATOMIC_ACQUIRE) >> 32) + 1) << 32) | ((uint64_t)(n & 0xFFFF) << 16), __ATOMIC_RELEASE);
}
static inline bool lume_grupo_pronto(const LumeGrupo* g, int n) { return __atomic_load_n(&g->feitas, __ATOMIC_ACQUIRE) >= n; }

// ---- o que falta copiar para cada tela do sistema (o PS4 alterna entre duas ou três)
struct LumeArea { int x0, y0, x1, y1; };
struct LumeTelas { const void* px[4]; LumeArea falta[4]; int n; };
static inline void lume_telas_mudou(LumeTelas* t, int x0, int y0, int x1, int y1) {
    for (int i = 0; i < t->n; i++) { LumeArea& a = t->falta[i]; if (a.x1 <= a.x0) a = LumeArea{x0, y0, x1, y1}; else { if (x0 < a.x0) a.x0 = x0; if (y0 < a.y0) a.y0 = y0; if (x1 > a.x1) a.x1 = x1; if (y1 > a.y1) a.y1 = y1; } }
}
static inline LumeArea lume_telas_copia(LumeTelas* t, const void* px, int w, int h) {    // área a copiar para esta tela agora
    for (int i = 0; i < t->n; i++) if (t->px[i] == px) { LumeArea a = t->falta[i]; t->falta[i] = LumeArea{0, 0, 0, 0}; return a; }
    if (t->n == 4) t->n = 0;      // telas novas (janela refeita): começa de novo
    t->px[t->n] = px; t->falta[t->n++] = LumeArea{0, 0, 0, 0}; return LumeArea{0, 0, w, h};
}
