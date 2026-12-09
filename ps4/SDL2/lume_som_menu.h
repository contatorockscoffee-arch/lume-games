// Sons do menu (docs/visual/README.md, "Sons do menu"): PS4 e Bartop, pelo sceAudioOut (no Bartop, ALSA).
// Uma thread própria mistura e toca; a interface só deixa pedidos numa fila sem trava. Sem som, o menu segue igual.
// As funções são chamadas só pela thread principal (a que desenha).
//
// A saída de som tem um dono por vez: o menu, ou o jogo. No Bartop ela é exclusiva (hw:), e o jogo não pode
// disputar com o menu. Por isso o audioStart/audioStop do lume_retro.cpp chamam pausar/retomar.
#pragma once
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum { LSM_MOVER, LSM_ABA, LSM_CONFIRMAR, LSM_VOLTAR, LSM_LIMITE, LSM_ERRO, LSM_ABERTURA, LSM_TOTAL };

void lume_som_iniciar(const char* pasta);   // lê pasta/menu-*.wav para a memória e abre a saída em segundo plano
void lume_som_volume(int v0a10, int mudo);  // vale na hora; antes da primeira chamada: 4
void lume_som_tocar(int qual);              // nunca espera; LSM_MOVER no máximo um a cada 70 ms
void lume_som_parar(int qual);              // some em 10 ms (ex.: a pessoa pulou a abertura)
int  lume_som_pausar(void);                 // solta a saída para o jogo e só então volta; 0 = não soltou em 1 s
void lume_som_retomar(void);                // o menu pega a saída de novo
void lume_som_encerrar(void);

// Partes sem aparelho de som (usadas também pelo teste)
#define LSM_BLOCO 256                       // quadros por bloco: 5,3 ms a 48 kHz
#define LSM_FADE  480                       // 10 ms
typedef struct { int16_t* pcm; uint32_t quadros; int canais; } LumeSom;               // sempre a 48 kHz
typedef struct { const LumeSom* som; uint32_t pos; int some; } LumeVoz;                // some: quadros até calar (0 = toca até o fim)
int   lume_som_wav(const uint8_t* d, size_t n, LumeSom* s);                            // 1 = ok (s->pcm é de malloc)
float lume_som_ganho(int v0a10, int mudo);                                             // (v/10)^1,6
// Soma as vozes em saida (estéreo), com o volume indo de g0 a g1 ao longo do bloco, sem passar de 16 bits.
// A voz que acaba fica com som = NULL. Devolve quantas ainda tocam.
int   lume_som_misturar(LumeVoz* v, int nv, float g0, float g1, int16_t* saida, int quadros);

#ifdef __cplusplus
}
#endif
