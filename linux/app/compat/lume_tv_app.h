// Lume no Linux: o lado do app da aba TV (lume_tv.h desenha). Abrir um cartão grava o pedido em /run/lume-proximo e o
// Lume fecha; o S95lume roda o /usr/bin/lume-tv e abre o Lume de novo quando ele termina. Baixar o navegador roda
// numa thread e o Lume continua usável.
#pragma once
const char* lume_tv_acao(int id);   // LUME_ACT_TV: título da tela de espera se o Lume deve fechar agora; nulo = fica
void lume_tv_passo(void);           // a cada volta do laço do menu: estado do navegador (só com a aba TV na tela)
