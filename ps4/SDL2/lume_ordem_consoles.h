// Ordem dos botões de console da Loja de ROMs: a mesma regra do Lume Desktop 2.9.8 (consoles-loja.js, botoes()):
// do console com mais jogos para o com menos; empate pelo nome. Console sem jogo ou sem emulador não vira botão.
// Teste: linux/tests/ordem-consoles/teste-ordem-consoles.c.
#ifndef LUME_ORDEM_CONSOLES_H
#define LUME_ORDEM_CONSOLES_H

static int lume_ordem_nome_cmp(const char* a, const char* b) {
    if (!a) a = ""; if (!b) b = "";
    for (;; a++, b++) {
        int x = (unsigned char)*a, y = (unsigned char)*b;
        if (x >= 'A' && x <= 'Z') x += 32;
        if (y >= 'A' && y <= 'Z') y += 32;
        if (x != y || !x) return x - y;
    }
}

// total[s] = jogos do console s; nome[s] = nome mostrado; tem[s] = 1 se o console tem emulador.
// Escreve em out os índices na ordem dos botões e devolve quantos são.
static int lume_ordem_consoles(const int* total, const char* const* nome, const int* tem, int n, int* out) {
    int k = 0;
    for (int s = 0; s < n; s++) {
        if (total[s] <= 0 || !tem[s]) continue;
        int j = k++;
        while (j > 0 && (total[out[j - 1]] < total[s] ||
                         (total[out[j - 1]] == total[s] && lume_ordem_nome_cmp(nome[out[j - 1]], nome[s]) > 0))) {
            out[j] = out[j - 1]; j--;
        }
        out[j] = s;
    }
    return k;
}
#endif
