// Acesso remoto ao Bartop pelo Lume do computador (aba "Conectar Bartop"), direto na rede de casa, sem servidor no meio.
// O Bartop manda a imagem (JPEG) e o som; o computador manda o controle. Protocolo: ver lume_remoto.cpp.
#pragma once
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define LUME_REMOTO_PORTA 8791
void     lume_remoto_iniciar(const char* arquivo, const char* versao, int porta);   // arquivo: computadores autorizados
void     lume_remoto_ligar(int on);             // Configurações › Acesso remoto. Desligar derruba a conexão e esquece os computadores
int      lume_remoto_ativo(void);               // 1 = um computador está vendo a tela
// Quadro pronto (0x00RRGGBB). A tela tem W x H e a imagem ocupa dx,dy,dw,dh dela: no jogo vai o quadro pequeno do
// emulador e o computador amplia (nada é lido de volta da placa de vídeo).
void     lume_remoto_quadro(const void* px, int w, int h, int pitch, int W, int H, int dx, int dy, int dw, int dh, int suave);
int      lume_remoto_pede_quadro(void);         // 1 = conectou agora: desenhar mesmo com a tela parada
void     lume_remoto_som(const int16_t* pcm, int quadros, uint32_t hz);
uint32_t lume_remoto_controle(uint8_t direcionais[4]);   // botões do computador; direcionais parados = 128
int      lume_remoto_pedido(char* nome, int n, char codigo[8]);   // 1 = um computador novo espera autorização na TV
void     lume_remoto_responder(int sim);
int      lume_remoto_aviso(char* txt, int n);   // 1 = aviso novo para mostrar ("... conectado")
#ifdef __cplusplus
}
#endif
