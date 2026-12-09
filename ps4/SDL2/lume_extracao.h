// 2.6.8: extrair .7z/.zip no PS4 usa muita memória (a janela do LZMA pode ter centenas de MB).
// Regra: só uma extração por vez, e nenhum download novo começa enquanto ela roda.
// Os downloads que já estavam baixando continuam. Sem dependência do SDL, para testar no Linux
// (ps4/tests/test_extracao.sh). std::mutex é o mesmo que o torrent já usa no PS4.
#pragma once
#include <mutex>

struct LumeExtracao { std::mutex vez; std::mutex m; int rodando = 0; };
#define LUME_EXTRACAO_INICIO {}

// Espera a extração anterior terminar e marca que há uma rodando.
static inline void lume_extracao_entra(LumeExtracao* e) {
    e->vez.lock();
    std::lock_guard<std::mutex> g(e->m); e->rodando++;
}
static inline void lume_extracao_sai(LumeExtracao* e) {
    { std::lock_guard<std::mutex> g(e->m); e->rodando--; }
    e->vez.unlock();
}
// 1 = há extração rodando: a fila não começa download novo.
static inline int lume_extracao_ocupada(LumeExtracao* e) {
    std::lock_guard<std::mutex> g(e->m); return e->rodando > 0;
}
