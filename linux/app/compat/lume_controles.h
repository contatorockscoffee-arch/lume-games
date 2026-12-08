// Lume no Linux: controles sem fio do Bartop (Configurações > Controles sem fio). O trabalho é do /usr/bin/lume-parear-controle, numa thread.
#pragma once
void lume_controles_iniciar(void);   // uma vez, com a interface pronta
void lume_controles_acao(int acao);  // LUME_ACT_CONTROLES: 0 procurar e parear, 1 esquecer, 2 fechou a janela
void lume_controles_passo(void);     // a cada volta do laço principal: entrega o resultado à interface
