// Lume — núcleo da interface (renderização por software + lógica de telas).
// Não depende de SDL nem de libc: o mesmo código roda no PS4 (main.cpp) e na
// pré-visualização para PC (preview/, compilado em WebAssembly).
#pragma once
// Versão mostrada na interface (main.cpp usa a mesma).
#define LUME_VERSION_STR "2.7.0"
#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

// Fornecido pela plataforma (PS4: malloc/free).
void* lume_alloc(size_t n);
void  lume_free(void* p);

enum {
    LB_CROSS = 0, LB_CIRCLE, LB_SQUARE, LB_TRIANGLE, LB_L1, LB_R1, LB_OPTIONS,
    LB_UP, LB_DOWN, LB_LEFT, LB_RIGHT, LB_L2, LB_R2, LB_COUNT
};

// Estados de um item na fila/histórico de downloads (informados pelo app com lume_dl_set).
enum { LUME_DL_DOWNLOADING = 0, LUME_DL_QUEUED, LUME_DL_DONE, LUME_DL_INSTALLING, LUME_DL_INSTALLED, LUME_DL_FAILED, LUME_DL_DELETED, LUME_DL_PAUSED };
// Ações pedidas pela interface ao app (lidas com lume_take_action).
// LUME_ACT_LAUNCH: abrir o app instalado (title ID em lume_game_title_id).
// LUME_ACT_CLOUD: linha da coluna direita de Configurações (game = 0 conta, 1 sincronizar, 2 copiar para o
// pendrive, 3 adicionar lista de ROMs pelo teclado, 4 "não perguntar de novo" no convite da conta,
// 5 linha "Atualizações do Lume" (procurar/instalar), 6 "Instalar agora" na janela da atualização).
// LUME_ACT_PAIR_CANCEL: a pessoa fechou a tela do código de conexão.
// Biblioteca sob demanda (ver lume_set_system_count):
// LUME_ACT_CONSOLE_OPEN: game = console que a tela precisa, ou LUME_SYS_MAX = todos (aba Jogos): o app tira os jogos que estavam na
//   memória, adiciona os pedidos (lume_add_rom) e chama lume_console_loaded(game).
enum { LUME_ACT_NONE = 0, LUME_ACT_DOWNLOAD, LUME_ACT_CANCEL, LUME_ACT_INSTALL, LUME_ACT_DELETE_PKG, LUME_ACT_FORGET, LUME_ACT_RETRY, LUME_ACT_PLAY, LUME_ACT_REFRESH_LIB,
       LUME_ACT_LAUNCH, LUME_ACT_CLOUD, LUME_ACT_PAIR_CANCEL, LUME_ACT_PAUSE, LUME_ACT_RESUME,
       LUME_ACT_CONSOLE_OPEN,
       LUME_ACT_PROFILE,     // 2.4.0: game = avatar escolhido (0..LUME_AVATAR_MAX-1) para salvar no perfil da conta
       LUME_ACT_WIFI,        // Bartop: 0 procurar redes, 1 conectar (lume_wifi_ui_id/senha), 2 esquecer, 3 fechou a janela
       LUME_ACT_CONTROLES,   // Bartop: 0 procurar e parear, 1 esquecer (lume_controles_ui_id), 2 fechou a janela
       LUME_ACT_ENERGIA,     // Bartop: 0 reiniciar, 1 desligar (já confirmado na janela)
       LUME_ACT_COMM,        // Comunidade (abaixo)
       LUME_ACT_EMU_MODO,    // PS4: game 1 entrou no modo emulador (soltar a Loja), 0 saiu (carregar de novo)
       LUME_ACT_APAGAR_ROM,  // 2.6.4: apagar do disco a ROM da biblioteca (game), já confirmado na janela
       LUME_ACT_TV };        // Bartop: aba TV. game 0..4 navegador (Netflix, Disney+, Prime Video, Max, YouTube), 5 iPhone, 6 Android, 7 Android sem fio, 20 instalar o navegador
// Comunidade: game 0 abriu sala (buscar), 1 enviar lume_comm_ui_text(), 2 aceitar regras, 3 atualizar

// Consoles da biblioteca de jogos (backups do próprio usuário, rodando nos cores libretro). A lista
// vem do app (tabela SYSTEMS em lume_retro.cpp): cada um é registrado com lume_register_system,
// na ordem em que os cards aparecem. ids de 0 a LUME_SYS_MAX-1.
#define LUME_SYS_MAX 64
// 2.5.0: máximo de itens (catálogo + listas de ROMs + biblioteca). Era 16384; o catálogo oficial não tem limite de links.
#define LUME_GAME_CAP 131072
// name: "Super Nintendo"; label: "SUPER NINTENDO"; shortName: "SNES" (selo); rgb: 0xRRGGBB;
// coreName: "Snes9x 2010" (nullptr = console desligado, sem card); folder: pasta mostrada ao usuário ("snes").
void lume_register_system(int sys, const char* name, const char* label, const char* shortName, uint32_t rgb,
                          const char* coreName, const char* folder);
// Card do console na aba Emuladores: texto de baixo ("Nintendo · 1990") e a foto do aparelho (RGBA, sem fundo).
void lume_system_info(int sys, const char* sub);
void lume_system_warn(int sys, const char* text);      // aviso curto no card ("Falta a BIOS"); vazio = pronto
void lume_set_system_art(int sys, const uint8_t* rgba, int w, int h);

enum {
    LF_S20, LF_S24, LF_R24, LF_M24, LF_R28, LF_M28, LF_M36, LF_L40, LF_L58, LF_L64, LF_L120, LF_COUNT   // Hind: S semibold, R regular, M medium, L light
};

void        lume_init(int width, int height);
const char* lume_font_name(int id);                       // "r24" -> assets/fonts/r24.png + .fnt
int         lume_add_font(int id, const uint8_t* rgba, int w, int h, const char* meta, int metaLen);
void        lume_set_cover(int index, const uint8_t* rgba, int w, int h);
void        lume_prepare_for_game(void);                    // libera imagens do catálogo antes do emulador
void        lume_button(int button, int down);
int         lume_tick(int dtMs);                           // 1 = precisa redesenhar
uint32_t*   lume_render(void);                             // framebuffer 0xAARRGGBB

// Catálogo a partir de feeds JSON no formato FPKGi ({"DATA": {"<url do pkg>": {...}}}).
enum {
    LUME_FEED_HOMEBREW = 0, LUME_FEED_EMULATORS = 1,
    LUME_FEED_PS1 = 2, LUME_FEED_PS2 = 3, LUME_FEED_PSP = 4,
    LUME_FEED_GAMES = 5, LUME_FEED_PS4 = 6,
    LUME_FEED_ROMS = 7,  // lista de ROMs: cada item vai para a fila de ROMs (/data/lume/roms/<console>)
    LUME_FEED_FAST = 8,  // catálogo rápido separado; itens continuam sendo PKG de PS4
    LUME_FEED_DLC = 9,   // conteúdo adicional; aparece como DLC, sem misturar com jogos
    LUME_FEED_PATCH = 10, // atualizações/patches; aparecem como Patch
    LUME_FEED_THEMES = 11, // temas oficiais; aparecem no filtro Temas
    LUME_FEED_COMP = 12   // 2.5.0: Loja de compactados (.zip/.7z de PS4): baixa, extrai no PS4 e o PKG vai para a fila de instalação
};
// Listas de ROMs: descobre o console de um item (campo "console" e/ou nome do arquivo). -1 = ignorar o item.
// Sem resolvedor, o núcleo compara "console" com a pasta, o nome e a sigla registrados.
void        lume_set_rom_resolver(int (*fn)(const char* console, const char* file));
int         lume_feed_skipped(void);                // itens da última lista de ROMs ignorados (console desconhecido)
// Itens da lista que este aparelho não mostra, por motivo, desde lume_begin_catalog.
enum { LUME_PULADO_CONSOLE = 0, LUME_PULADO_EMULADOR, LUME_PULADO_ARQUIVO, LUME_PULADO_LIMITE, LUME_PULADO_N };
int         lume_feed_pulados(int motivo);
const char* lume_game_capa_console(int index);     // PKG de PS1, PS2 e PSP: console da chave da capa ("" = outro)
int         lume_cover_own(int index);             // 1 = capa escolhida pela pessoa: vence o pacote
int         lume_pode_recarregar(void);            // 1 = nenhuma janela, menu ou teclado aberto (e fora do modo emulador)
int         lume_emu_modo(void);                   // 1 = no modo emulador: Loja e catálogo fora da memória
int         lume_selecionado(void);                // item marcado na grade (-1 = nenhum)
void        lume_selecionar(int index);
int         lume_add_avulso(const char* url, const char* title, const char* titleId, int sys, const char* file);   // item da fila fora da lista
void        lume_conta_ajuda(const char* text);    // Ajustes > Conta Lume: como está a lista. Sem e-mail (contrato)
int         lume_game_is_romdl(int index);          // 1 = item de lista de ROMs (fila de ROMs, não de PKG)
const char* lume_game_file(int index);              // nome do arquivo a gravar (item de lista de ROMs ou compactado)
int         lume_game_is_comp(int index);           // 2.5.0: 1 = item da Loja de compactados (extrai depois de baixar)
void        lume_lists_info(const char* text);      // texto da linha "Listas de ROMs" em Configurações
void        lume_begin_catalog(void);
int         lume_add_feed(const char* json, int len, int kind);   // retorna itens adicionados
int         lume_end_catalog(void);                               // retorna o total
int         lume_game_count(void);
const char* lume_cover_url(int index);                            // "" se não houver capa
const char* lume_cover_key(int index);                            // nome de arquivo estável no cache
int         lume_game_has_cover(int index);                       // capa já decodificada na RAM
// Índices de capas que devem ser pré-carregadas: a tela atual e duas fileiras à frente.
// O app chama isto para manter a sincronização progressiva sem decodificar o catálogo inteiro.
int         lume_cover_prefetch_indices(int* out, int cap);
// 2.3.7: capas decodificadas fora da linha do controle (main.cpp). O pôster tem sempre 120x160 (0xAARRGGBB).
#define LUME_POSTER_W 120
#define LUME_POSTER_H 160
void        lume_set_cover_poster(int index, const uint32_t* argb, int w, int h);  // pôster pronto (covers-mini)
int         lume_cover_poster(int index, const uint32_t** argb, int* w, int* h);   // 1 = pôster na RAM (para gravar)
int         lume_cover_wanted(int index);                    // 1 = a capa aparece agora (grade ou fila na tela)
int         lume_queue_cover_indices(int* out, int cap);     // itens da fila na tela que ainda estão sem capa
// Capas no tamanho exato da tela (estante, grade, detalhes), feitas pela thread de capas do app. lume_art_want entrega um pedido por
// vez (a imagem de partida é lume_cover_poster); lume_art_make só faz conta e pode rodar em qualquer thread; lume_art_done devolve o
// resultado (px de lume_alloc, que passa a ser da interface; nulo = não deu). Sem a thread, a interface prepara algumas por quadro.
int         lume_art_want(int* game, uint32_t* ger, int* w, int* h);
int         lume_art_make(const uint32_t* src, int sw, int sh, uint32_t* dst, int dw, int dh);
void        lume_art_done(int game, uint32_t ger, uint32_t* px, int w, int h);
// Varre um feed sem alterar o catálogo (pode rodar em outra thread): chama cb para cada capa.
int         lume_feed_scan(const char* json, int len, void (*cb)(const char* url, const char* key, void* user), void* user);
void        lume_key_for_url(const char* url, char out[24]);
// Procura no feed uma URL renovada para o mesmo item, sem adicionar itens ao catálogo.
// A comparação usa primeiro o código do título e, quando não existe, o nome.
int         lume_feed_find_url(const char* json, int len, const char* titleId, const char* title,
                               const char* oldUrl, char* out, int outLen);
// O mesmo para uma ROM da fila: sys é o console dela (lume_game_sys). Um item com o mesmo nome de outro console
// (Sunset Riders do Mega Drive para o Super Nintendo) não serve.
int         lume_feed_find_rom_url(const char* json, int len, const char* title, int sys,
                                   const char* oldUrl, char* out, int outLen);

// Sincronização de capas. mode: 0 desligado, 1 tela de primeira abertura, 2 em segundo plano, 3 erro.
void        lume_sync_state(int mode, int done, int total, int failed, const char* status);
int         lume_sync_request(void);   // 1 = pular / continuar, 2 = tentar de novo (zera ao ler)
void        lume_toast(const char* text);

// Downloads e instalação.
int         lume_take_action(int* game);   // devolve LUME_ACT_* (0 = nada) e o jogo
void        lume_dl_set(int game, int state, float progress, float speedMBs, int etaSec, int pkgOnDisk, const char* note);
// Atualiza o total exibido com o tamanho oficial lido do cabeçalho PKG.
void        lume_dl_set_size(int game, long long bytes);
void        lume_dl_remove(int game);
int         lume_find_game_by_url(const char* pkgUrl);
const char* lume_game_title(int index);
const char* lume_game_orig(int index);             // 2.6.3: o nome como veio na lista (title já é o nome do jogo limpo)
int         lume_game_is_ps4(int index);           // 2.6.3: jogo de PS4 (PKG), não PS1/PS2/PSP, homebrew nem ROM
const char* lume_game_title_id(int index);
const char* lume_game_pkg_url(int index);

// Biblioteca de jogos (chamar entre lume_begin_catalog e lume_end_catalog). Strings são copiadas.
// coverUrl pode ser "" (sem capa conhecida). Retorna o índice do jogo.
int         lume_add_rom(int sys, const char* title, const char* path, int sizeKB, const char* coverUrl,
                         const char* genre, const char* developer, int year, const char* players, const char* desc);
int         lume_game_is_rom(int index);
int         lume_game_sys(int index);              // id do console (lume_register_system) ou -1
const char* lume_game_path(int index);
const char* lume_sys_name(int sys);                // "Super Nintendo"...
const char* lume_sys_folder(int sys);              // 2.4.1: pasta do console ("snes"), usada nas chaves do capas.pak
void        lume_set_rom_hint(const char* text);   // texto mostrado quando a biblioteca está vazia
// Atualizar biblioteca (LUME_ACT_REFRESH_LIB): lume_remove_roms(), adicionar de novo com lume_add_rom
// (os jogos ficam sempre depois do catálogo) e chamar lume_library_updated().
void        lume_remove_roms(void);
void        lume_library_updated(void);
// Biblioteca sob demanda (modo emulador). lume_set_system_count: quantidade de jogos do console (card
// "N jogos"), contada pelo app sem carregar os jogos; a 1ª chamada liga o modo sob demanda (a interface
// pede os jogos com LUME_ACT_CONSOLE_OPEN e espera lume_console_loaded). lume_emu_state: 0 fora do modo
// emulador, 1 nos cards dos consoles, 2 dentro de um console (*sys = o console).
void        lume_set_system_count(int sys, int count);
void        lume_console_loaded(int sys);
int         lume_emu_state(int* sys);
// Libera todas as capas decodificadas (cards, painéis, janela de detalhes). O cache em disco fica; a
// janela visível volta pelo lume_cover_prefetch_indices.
void        lume_release_covers(void);
const char* lume_search_text(void);

// Tela durante o jogo: o app desenha o quadro do emulador em lume_framebuffer() e pode sobrepor estes.
uint32_t*   lume_framebuffer(void);
void        lume_draw_loading(const char* title, const char* sub);
void        lume_draw_hud(const char* line1, const char* line2); // contador de FPS/temperatura no jogo
void        lume_draw_osd(const char* text);       // aviso curto no canto (ex.: "Estado salvo")
#ifdef LUME_LINUX
// Bartop: painel do Spotify à direita, por cima do menu e do jogo (linux/app/compat/lume_spotify.h), e o pedaço da tela que ele ocupa
void        lume_spotify_area(int teclado, int grande, int* x, int* y, int* w, int* h);   // teclado: inclui o teclado (no pé da tela); grande: ampliado (R3)
// Aba TV: estado do navegador (0 não instalado, 1 baixando com pct, 2 instalado com a versão) e se a aba está na tela
void        lume_tv_navegador(int estado, int pct, const char* versao);
int         lume_tv_visivel(void);
// img: a página (LUME_SPOT_IW x LUME_SPOT_IH, 0x00RRGGBB) ou nulo (aí aparece o aviso). px, py: ponteiro em pixels da página.
// teclado: 1 = teclado na tela, com a página kbPag e a tecla kbLin/kbCol marcada.
void        lume_draw_spotify(const uint32_t* img, const char* aviso, int px, int py, int grande, int teclado, int kbPag, int kbLin, int kbCol);
#endif
void        lume_invalidate(void);                 // redesenhar a interface inteira no próximo lume_tick

// Menu do jogo (L3 + R3): painel à esquerda, com a foto do jogo parado atrás. Os ids mudam quando a imagem muda.
typedef struct { const char* nome; const char* valor; int icone, setas, perigo; } LumeMenuItem;   // icone: LMI_*; setas: muda com esquerda/direita
typedef struct {
    const char *titulo, *sub, *rodape, *dicaX, *dicaBola;
    const LumeMenuItem* itens; int n, sel, linhas2;          // linhas2: nome em cima e valor embaixo (opções do emulador)
    float entra;                                             // 0 a 1
    const uint32_t* fundo; uint32_t fundoId;                 // foto do jogo (tela inteira); nulo = sem memória: painel cheio
    const uint32_t* capa; int capaW, capaH; uint32_t capaId;
    const uint32_t* previa; int previaW, previaH; uint32_t previaId; const char* previaTxt;   // imagem do espaço salvo
    const char *pergunta, *perguntaTxt, *perguntaSim; int perguntaSel;                        // confirmação: 0 sim, 1 Cancelar
} LumeMenu;
enum { LMI_CONTINUAR = 4, LMI_SALVAR, LMI_CARREGAR, LMI_BOTOES, LMI_TELA, LMI_TV, LMI_REINICIAR, LMI_SAIR, LMI_DISCO, LMI_JOGADORES, LMI_CONTADOR, LMI_OPCOES, LMI_ABERTURA, LMI_CERTO, LMI_TAMANHO = 29 };
void        lume_menu_begin(void);                     // a tela tem outra coisa: refaz tudo no próximo lume_draw_game_menu
int         lume_menu_rows(const LumeMenu* m);         // quantos itens cabem
void        lume_draw_game_menu(const LumeMenu* m);

// Abertura do Lume (não usa o catálogo: pode rodar enquanto outra thread o carrega). saiMs < 0 = a marca ainda fica.
void        lume_set_wordmark(const uint8_t* rgba, int w, int h);
uint32_t*   lume_opening(int ms, int saiMs);
void        lume_opening_end(void);                    // a tela do Lume entra, com as capas subindo

void        lume_set_clock(int minutes);               // minutos desde a meia-noite; -1 = não mostrar
int         lume_take_sound(void);                     // som pedido pela interface (LSM_*, lume_som_menu.h) ou -1
// Favoritos: texto com um número por linha, gravado pelo app quando lume_fav_dirty devolve 1.
void        lume_fav_load(const char* text, int len);
int         lume_fav_dump(char* out, int cap);
int         lume_fav_dirty(void);
// Desempenho: fn(tarefa, n, dado) roda tarefa(0..n-1) em várias threads e só volta no fim (0 = não deu, a interface faz sozinha).
void        lume_set_parallel(int (*fn)(void (*task)(int, void*), int n, void* data));
void        lume_set_level(int level);                 // economia: 0 tudo, 1 símbolos parados, 2 sem reflexos, 3 sem troca gradual de cor
int         lume_dirty_area(int* x, int* y, int* w, int* h);   // retângulo refeito no último lume_render; devolve quantos pontos (0 = nada)

// Configurações (aba Ajustes e menu do jogo). Chaves: "emu_empty" (0/1), "smooth" (0/1),
// "scale" (0 proporção original, 1 pixels inteiros, 2 esticar), "scanlines" (0, 1 leve, 2 forte).
int         lume_setting(const char* key);
int         lume_setting_count(const char* key);
const char* lume_setting_label(const char* key);
const char* lume_setting_choice(const char* key, int value);
void        lume_setting_set(const char* key, int value);
int         lume_settings_dirty(void);                       // 1 = mudou desde a última chamada (salvar)
int         lume_settings_dump(char* out, int cap);          // texto "chave=valor\n..."
void        lume_settings_load(const char* text, int len);

// Conta Lume e nuvem de saves (Configurações). account: e-mail ou "Não conectada"; sync: estado curto.
void        lume_cloud_info(const char* account, const char* sync);
// Tela "conectar por código": qr = qrSize*qrSize bytes (1 = módulo escuro; 0 = sem QR ainda).
void        lume_pair_show(const char* code, const char* url, const uint8_t* qr, int qrSize, const char* status);
void        lume_pair_hide(void);
// Convite "Salve suas coisas na nuvem: entre ou crie sua conta Lume". Cruz pede LUME_ACT_CLOUD game 0 (login
// por código). A conta é obrigatória: não há botão para fechar. No Bartop, Triângulo abre o Wi-Fi.
void        lume_account_prompt(int show);
int         lume_account_prompt_open(void);

// Comunidade (aba só no Bartop por enquanto). O app (lume_comunidade.cpp) manda o estado inteiro de uma vez:
// begin(estado: 0 sem conta, 1 carregando, 2 pronto, 3 aceitar regras, 4 sem permissão; aviso), regras, salas,
// mensagens da sala aberta (mais antiga primeiro) e end. A interface devolve a sala aberta e o texto a enviar.
void        lume_comm_ui_begin(int estado, const char* aviso);
void        lume_comm_ui_rule(const char* text);
void        lume_comm_ui_room(const char* name, const char* topic, int here, int count);
void        lume_comm_ui_msg(const char* nick, const char* text, const char* when, int mine);
void        lume_comm_ui_end(void);
int         lume_comm_ui_visible(void);      // 1 = aba Comunidade na tela
int         lume_comm_ui_room_open(void);    // sala aberta (-1 = nenhuma)
const char* lume_comm_ui_text(void);         // mensagem a enviar (LUME_ACT_COMM game 1)
// Atualização online (1.9.9). lume_update_info: texto da linha "Atualizações do Lume" em Configurações.
// lume_update_prompt: janela "Versão X pronta para instalar" com as notas; Cruz em "Instalar agora" pede
// LUME_ACT_CLOUD game 6, Círculo (ou "Depois") fecha.
void        lume_update_info(const char* text);
void        lume_update_prompt(const char* version, const char* notes);
int         lume_update_prompt_open(void);
#ifdef LUME_LINUX
void        lume_bartop_version(const char* v);            // versão do Bartop (/etc/lume-versao), mostrada na interface
// Computador pedindo acesso remoto: nome e código (o mesmo na tela dele). nome nulo = fecha. LUME_ACT_CLOUD 7 autoriza, 8 recusa.
void        lume_remote_prompt(const char* nome, const char* codigo);
int         lume_screen_width(void);                       // 1920, ou 1440 numa tela 4:3 (a altura é sempre 1080)
// Wi-Fi (Configurações > Wi-Fi): linha = texto da opção; comeco + rede* + pronto = lista nova com o aviso em cima.
// senha: 0 aberta, 1 com senha, 2 não compatível. forca de 0 a 100.
void        lume_wifi_ui_linha(const char* texto);
void        lume_wifi_ui_comeco(void);
void        lume_wifi_ui_rede(const char* id, const char* nome, int forca, int senha, int salva, int ligada);
void        lume_wifi_ui_pronto(const char* aviso);
const char* lume_wifi_ui_id(void);
const char* lume_wifi_ui_nome(void);
const char* lume_wifi_ui_senha(void);
int         lume_wifi_ui_aberta(void);
// Controles sem fio (Configurações > Controles sem fio): comeco + um* + fim = lista nova; pronto = acabou de procurar ou esquecer.
void        lume_controles_ui_comeco(void);
void        lume_controles_ui_um(const char* id, const char* nome, int ligado, int bateria);   // bateria -1 = não diz
void        lume_controles_ui_fim(int temPlaca);
void        lume_controles_ui_pronto(const char* aviso);
const char* lume_controles_ui_id(void);
int         lume_controles_ui_aberta(void);
void        lume_update_restart_prompt(const char* version); // instalada: "Reiniciar agora" (LUME_ACT_CLOUD 6) ou "Depois"
#endif

// 2.4.0: perfil da conta Lume. Os avatares são os mesmos do Lume desktop (assets/images/avatar-*.png, na
// ordem de LUME_AVATAR_IDS em main.cpp). lume_profile_info: linked = conta conectada; avatar -1 = sem avatar.
// O cabeçalho mostra só o avatar; Configurações > Seu perfil mostra o apelido e abre a escolha do avatar.
#define LUME_AVATAR_MAX 16
void        lume_set_avatar_art(int idx, const uint8_t* rgba, int w, int h);
void        lume_profile_info(int linked, const char* nickname, int avatar);

#ifdef __cplusplus
}
#endif
