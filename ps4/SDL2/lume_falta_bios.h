// Jogo que não abriu: se o emulador avisou no log (em inglês) que falta a BIOS, a mensagem na tela diz
// isso em português e mostra a pasta, em vez de só "não conseguiu abrir este arquivo".
// Ex. (ColecoVision sem o OS-7): "OS-7 BIOS missing. Accepted names: ...". Teste: linux/tests/bios.
#pragma once
#include <stddef.h>
#include <stdio.h>

static int lume_contem_sem_caixa(const char* s, const char* palavra) {
    for (; s && *s; s++) {
        int i = 0;
        while (palavra[i] && s[i] && (s[i] | 32) == (palavra[i] | 32)) i++;
        if (!palavra[i]) return 1;
    }
    return 0;
}

// 1 = a linha do log fala de BIOS que falta (não basta citar a BIOS: "Loading BIOS" não é erro).
static int lume_log_falta_bios(const char* linha) {
    if (!lume_contem_sem_caixa(linha, "bios")) return 0;
    static const char* const FALTA[] = {"missing", "not found", "could not", "couldn't", "cannot", "can't", "unable", "required", "no bios", 0};
    for (int i = 0; FALTA[i]; i++) if (lume_contem_sem_caixa(linha, FALTA[i])) return 1;
    return 0;
}

// Mensagem da tela quando o core recusa o jogo.
static void lume_msg_falha(char* out, size_t n, const char* core, int faltaBios) {
    if (faltaBios) snprintf(out, n, "Falta a BIOS deste console para o emulador (%s): coloque o arquivo na pasta bios (/data/lume/bios)", core);
    else snprintf(out, n, "O emulador (%s) não conseguiu abrir este arquivo", core);
}
