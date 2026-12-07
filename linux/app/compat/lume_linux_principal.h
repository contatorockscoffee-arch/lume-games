// Lume no Linux: sempre há um controle 1. Só ele comanda o menu; se ele sai (bateria, cabo tirado), o próximo conectado
// assume o lugar. Os outros não mudam de jogador, e quem saiu entra no primeiro lugar livre quando volta.
#pragma once
// lug = controle de cada jogador (NULL = livre). Devolve de que lugar saiu o novo controle 1, ou 0 se nada mudou.
static inline int lume_linux_principal(void** lug, int n) {
    if (n < 1 || lug[0]) return 0;
    for (int s = 1; s < n; s++) if (lug[s]) { lug[0] = lug[s]; lug[s] = 0; return s; }
    return 0;
}
