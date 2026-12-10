// Lume no Linux (Bartop): um Google Chrome FORA DA TELA, controlado pela porta local do DevTools (CDP).
//
// Para que serve: mostrar o Spotify Web (open.spotify.com) num painel lateral por cima do jogo e do menu. O Chrome
// desenha a página num tamanho fixo (ex.: 600 x 1000), manda cada quadro em JPEG pelo CDP (Page.startScreencast) e o
// Lume só copia o último quadro para a tela. O mouse, a roda, as teclas e o texto vão para a página pelo mesmo CDP.
//
// Como funciona:
//  - O Chrome roda num processo desligado do Lume (setsid; pid em /run/lume-web.pid). Se o Lume fecha e abre de novo,
//    a música continua e lume_web_iniciar reaproveita o Chrome que já está rodando.
//  - Uma thread própria faz toda a conversa pelo socket (cliente WebSocket mínimo, sem biblioteca nova). As funções
//    abaixo só põem pedidos numa fila (com mutex): podem ser chamadas de qualquer thread (emulador ou principal).
//  - A porta do DevTools só escuta em 127.0.0.1.
//  - Sem SDL aqui (só pthread e sockets POSIX): o teste linux/tests/web usa este arquivo direto.
//
// Variáveis para os testes: LUME_WEB_PORTA (padrão 9333), LUME_WEB_PID (padrão /run/lume-web.pid),
// LUME_WEB_USUARIO (padrão "tv" quando o Lume é root; vazio = não troca de usuário), LUME_WEB_LOG (log do Chrome,
// padrão PERFIL/lume-web.log), LUME_WEB_SANDBOX=0 (força --no-sandbox).
// O Chrome sobe com --headless=new; por que esse jeito e não o cage: veja o começo de lume_web.cpp.
#pragma once
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Sobe o Chrome se ele não estiver rodando (ou reaproveita o que já está) e liga a thread que conecta nele.
// A conexão termina sozinha em segundo plano (1 a 3 s): veja lume_web_conectado. 0 = ok, -1 = não deu para abrir.
int  lume_web_iniciar(const char* chrome, const char* perfil, const char* url, int w, int h);
void lume_web_parar(void);            // fecha o Chrome (e a música) e a thread
int  lume_web_rodando(void);          // o processo do Chrome está vivo
int  lume_web_conectado(void);        // o CDP está conectado à página
void lume_web_tamanho(int w, int h);  // muda o tamanho da página (e dos quadros) com o Chrome aberto
uint32_t lume_web_versao(void);     // conta as imagens que chegaram (sem copiar nada)
void lume_web_quadros(int ligado);    // liga/desliga o Page.startScreencast (desligado = nada de quadros, zero gasto)
// Copia o último quadro (0x00RRGGBB, escalado e encaixado em w x h, sobra em preto) se ele for mais novo que *versao.
// 1 = copiou (e *versao passa a ser a do quadro), 0 = nada novo.
int  lume_web_quadro(uint32_t* px, int w, int h, uint32_t* versao);
void lume_web_mouse(int x, int y, int tipo);  // tipo 0 mover, 1 apertar, 2 soltar (botão esquerdo); x,y em pixels da página
void lume_web_rolar(int x, int y, int dy);    // roda do mouse (dy > 0 desce a página)
void lume_web_tecla(const char* nome);        // "Enter", "Backspace", "Escape", "Tab", "Space", "ArrowUp"/"Down"/"Left"/"Right",
                                              // "Delete", "Home", "End", "PageUp", "PageDown", "MediaPlayPause",
                                              // "MediaTrackNext", "MediaTrackPrevious", "AudioVolumeUp", "AudioVolumeDown"
void lume_web_texto(const char* utf8);        // Input.insertText (no campo que estiver com o foco)
void lume_web_js(const char* expr);           // Runtime.evaluate, sem esperar resposta
void lume_web_ir(const char* url);            // Page.navigate

// Runtime.evaluate esperando a resposta (até ms milissegundos; espera promessas). Copia o valor (texto sem aspas, ou o
// JSON do número/booleano) em saida. 1 = respondeu, 0 = sem resposta (desconectado ou tempo esgotado).
// Não chame da thread do emulador: ela fica parada esperando.
int  lume_web_avaliar(const char* expr, char* saida, int n, int ms);

#ifdef __cplusplus
}
#endif
