// Bartop: TV ao vivo (listas de canais M3U). A tela fica em ps4/SDL2/lume_iptv_tela.h; aqui ficam as listas, as logos e o
// tocador (bibliotecas do ffmpeg da imagem: HLS .m3u8 e MPEG-TS por http/https). Tudo é chamado da thread principal;
// baixar listas e logos e tocar rodam em threads próprias.
//
// Arquivos (LUME_IPTV_DIR, padrão /data/lume-tv/iptv):
//   listas.txt        um endereço (http/https) ou caminho de arquivo por linha
//   *.m3u / *.m3u8    arquivo posto na pasta (ou num pendrive, em /media/*/) entra sozinho como lista
//   cache/<n>.m3u     última cópia baixada de cada endereço (vale sem internet)
//   conta.txt         última cópia das listas da conta Lume (lume_iptv_conta.h)
//   favoritos.txt, vistos.txt   endereços dos canais
//   logos/<n>         logos baixadas
#pragma once
#include <stdint.h>
#include <string>
#include <vector>
#include "lume_m3u.h"

// contaId: a lista veio da conta Lume (selo "Na conta"; o Bartop não tira, só o PC ou a página /tv)
struct LumeIptvLista { std::string endereco, nome, aviso, contaId; int canais = 0, arquivo = 0, baixando = 0, erro = 0; };

void lume_iptv_iniciar(void);
int  lume_iptv_aba(void);                   // da tela (lume_iptv_tela.h): 1 = a aba TV ao vivo está na tela
void lume_iptv_passo(int abaVisivel);       // a cada volta do laço; abaVisivel: a aba está na tela (atualiza a lista ao abrir)
uint32_t lume_iptv_versao(void);            // muda quando canais, listas, favoritos ou vistos mudam

const std::vector<LumeIptvLista>& lume_iptv_listas(void);
const std::vector<LumeCanal>& lume_iptv_canais(void);
int  lume_iptv_adicionar(const char* endereco);   // 0 = endereço não serve (devolve o motivo em lume_iptv_motivo)
const char* lume_iptv_motivo(void);
int  lume_iptv_remover(int lista);         // 0 = não tirou (lista da conta: motivo em lume_iptv_motivo)
int  lume_iptv_vinculado(void);            // 1 = este Bartop está numa conta Lume (vê as listas postas pelo PC)
void lume_iptv_atualizar(void);             // baixa todas de novo agora
int  lume_iptv_baixando(void);

int  lume_iptv_favorito(const std::string& url);
void lume_iptv_favorito_troca(const std::string& url);
const std::vector<std::string>& lume_iptv_vistos(void);   // mais recente primeiro (até 40)
void lume_iptv_visto(const std::string& url);             // aberto em tela cheia

// Logo do canal já reduzida (lado maior até LUME_IPTV_LOGO), 0xAARRGGBB sem multiplicar pelo alfa; nulo = ainda não
// (pede para baixar). A versão muda quando chega logo nova.
enum { LUME_IPTV_LOGO = 160 };   // 160: dá para a capa dos filmes e das séries
const uint32_t* lume_iptv_logo(const std::string& url, int* w, int* h);
uint32_t lume_iptv_logos_versao(void);

// Tocador: um canal por vez. O vídeo sai já no tamanho pedido (proporção mantida, faixas pretas), 0xFFRRGGBB.
// FIM: filme ou episódio chegou ao fim (o ao vivo que termina também cai aqui)
enum { LUME_IPTV_PARADO, LUME_IPTV_ABRINDO, LUME_IPTV_TOCANDO, LUME_IPTV_ERRO, LUME_IPTV_FIM };
void lume_iptv_tocar(const LumeCanal& c);
void lume_iptv_parar(void);
void lume_iptv_saida(int w, int h);
int  lume_iptv_quadro(uint32_t* px, int w, int h, uint32_t* versao);   // 1 = copiou um quadro novo nesse tamanho
int  lume_iptv_estado(char* aviso, int n);
// Filme e episódio: pausar, pular (a partir de onde está; + avança, - volta) e onde está (dur 0 = sem fim conhecido)
void lume_iptv_pausa(int pausado);
int  lume_iptv_pausado(void);
void lume_iptv_pular(double segundos);
int  lume_iptv_tempo(double* pos, double* dur);   // 1 = sabe onde está
// Volume da TV (0 a 100), só o som do tocador
void lume_iptv_volume(int v);
int  lume_iptv_volume_atual(void);
