// Lume no Linux: Wi-Fi do Bartop (Configurações > Wi-Fi). O trabalho é do /usr/bin/lume-wifi, numa thread.
#pragma once
void lume_wifi_iniciar(void);      // uma vez, com a interface pronta
void lume_wifi_acao(int acao);     // LUME_ACT_WIFI: 0 procurar, 1 conectar, 2 esquecer, 3 fechou a janela
void lume_wifi_passo(void);        // a cada volta do laço principal: entrega o resultado à interface
