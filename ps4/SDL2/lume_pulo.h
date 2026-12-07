// Pular quadros quando o jogo atrasa: a fila de som quase vazia é o sinal de atraso (no máximo 3 pulos seguidos).
// Só vale se o jogo está mandando som: num jogo em silêncio (carregando, tela sem som) a fila seca sozinha e
// isso não é atraso. Sem essa regra, um jogo mudo de N64 a 60 quadros/s aparecia a 15 na TV.
#pragma once
#define LUME_PULO_SILENCIO 10   // quadros seguidos sem nenhuma amostra de som = jogo em silêncio
static inline int lume_pular_quadro(int temSom, unsigned fila, int quadrosSemSom, int seguidos) {
    return temSom && quadrosSemSom < LUME_PULO_SILENCIO && fila < 1400 && seguidos < 3;
}
