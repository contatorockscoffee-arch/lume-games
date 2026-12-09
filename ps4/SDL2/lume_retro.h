// Lume Retro — biblioteca de jogos (backups do usuário) e execução dos cores libretro no PS4.
#pragma once
#include <stdint.h>

// padHandle/userId: controle principal já aberto pelo app; present: mostra lume_framebuffer() na tela.
void     lume_retro_setup(int padHandle, int userId, void (*present)(void));
// Janela SDL do app: os jogos desenham direto na memória da tela dela (mais rápido).
void     lume_retro_set_window(void* sdlWindow);
// Jogos na rede (/data/lume-retro/rede.txt). base: um LumeNet (lume_https.h) com connect/read/write/
// close/entropy/now preenchidos — o connect recebe como "user" uma struct cujo 1º campo é o tempo
// limite em ms (int). initFn: garante a rede do PS4 iniciada (pode ser chamado de outra thread).
void     lume_retro_set_net(const void* base, bool (*initFn)(void));
int      lume_retro_net_start(void);                  // busca a lista no servidor em segundo plano (0 = sem rede.txt)
int      lume_retro_net_poll(char* msg, int msgLen);   // 1 = lista nova pronta (atualizar a biblioteca)
int      lume_retro_net_count(void);                   // jogos encontrados no servidor
// Cria as pastas e adiciona os jogos encontrados ao catálogo (chamar entre lume_begin_catalog e
// lume_end_catalog). Retorna quantos jogos achou.
int      lume_retro_scan_library(void);
int      lume_retro_esconde_embutido(const char* folder);   // 2.6.8: tira da biblioteca um jogo que vem com o Lume (1 = ok)
// Biblioteca sob demanda (modo emulador). count_library: cria as pastas e só CONTA os jogos de cada console
// (lê as pastas, sem base de dados e sem lume_add_rom); counts[LUME_SYS_MAX] recebe a quantidade por console.
// Retorna o total. scan_system: adiciona ao catálogo (lume_add_rom) só os jogos de um console, com a base
// dele (assets/retrodb/<pasta>.tsv, liberada no fim). Retorna quantos adicionou.
int      lume_retro_count_library(int* counts);
int      lume_retro_scan_system(int sys);
// Fila de ROMs (listas de ROMs): registra os consoles cedo (antes de ler as listas) e descobre o console de
// cada item. sys_for: console = pasta, outro nome aceito, nome ou sigla; sem ele, pela extensão do arquivo.
void        lume_retro_register(void);
int         lume_retro_sys_for(const char* console, const char* file);   // -1 = não reconhecido, -2 = sem o emulador aqui
const char* lume_retro_sys_folder(int sys);                              // "snes" -> /data/lume/roms/snes
int         lume_retro_sys_accepts(int sys, const char* file);           // 1 = o emulador abre o arquivo como está
void        lume_retro_capa(int sys, const char* file, const char* title, char* url, int n);   // capa de um item da Loja ("" = não há)
int         lume_retro_sys_is_arcade(int sys);                           // 1 = .zip é romset (não extrair)
// Roda o jogo até o usuário sair pelo menu. Bloqueia. Retorna 0 se abriu; senão uma mensagem de erro.
const char* lume_retro_play(int game);
void     lume_retro_set_cover(const uint32_t* px, int w, int h);          // capa para o menu do jogo (copiada; nulo = sem capa)
// Botões do controle na saída do jogo (para o app não ver "apertos" que foram do jogo).
uint32_t lume_retro_last_buttons(void);
