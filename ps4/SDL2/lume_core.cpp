// Lume: interface 1080p desenhada por software (PS4 e Bartop). Este arquivo guarda o catálogo, os filtros e a API;
// o desenho fica em lume_desenho.h (motor), lume_tema.h (cores), lume_pecas.h (peças),
// lume_telas.h e lume_janelas.h (telas), lume_controle.h (botões e movimento) e lume_menu_jogo.h (abertura e menu do jogo).
#include "lume_core.h"
#include "lume_ordem_consoles.h"   // botões de console da Loja de ROMs na ordem do desktop
#include "lume_nome_jogo.h"         // 2.6.3: "Jogo - [US] [1.04].pkg" -> "Jogo"
#include <stdio.h>
#include <stdlib.h>   // qsort (2.4.2: agrupamento por código)
#include "lume_desenho.h"

// ---------------------------------------------------------------- texto formatado
struct SB { char b[256]; int n; void clear() { n = 0; b[0] = 0; } SB& s(const char* t) { while (t && *t && n < 254) b[n++] = *t++; b[n] = 0; return *this; }
    SB& i(int v) { char t[16]; int k = 0; bool neg = v < 0; if (neg) v = -v; do { t[k++] = (char)('0' + v % 10); v /= 10; } while (v); if (neg) t[k++] = '-'; while (k) { if (n < 254) b[n++] = t[--k]; else --k; } b[n] = 0; return *this; } };
static void fmtSize(SB& o, int mb) { if (mb >= 1000) { int t = (mb * 10 + 512) / 1024; o.i(t / 10).s(",").i(t % 10).s(" GB"); } else o.i(mb).s(" MB"); }

// ---------------------------------------------------------------- catálogo
// Plataformas fixas (catálogo) + uma por console da biblioteca de jogos: PL_RETRO0 + sys. Os consoles são
// registrados pelo app (lume_register_system); assim a lista de emuladores fica numa tabela só.
enum { PL_PS4, PL_PS3, PL_PS2, PL_PS1, PL_PSP, PL_HB, PL_EMU, PL_RETRO0 };
#define PL_COUNT (PL_RETRO0 + LUME_SYS_MAX)
static const char* PL_NAME[PL_COUNT] = {"PS4", "PS3", "PS2", "PlayStation", "PSP", "Homebrew", "Emulador"};
static const char* PL_SHORT[PL_COUNT] = {"PS4", "PS3", "PS2", "PS1", "PSP", "HB", "EMU"}; // selo compacto dos cards
static u32 plRgb[PL_COUNT];
// console (sys) -> plataforma; nSys = quantos o app registrou
static int SYS_PL[LUME_SYS_MAX]; static int nSys = 0;
static const char* SYS_FOLDER[LUME_SYS_MAX]; static const char* SYS_CORE[LUME_SYS_MAX];
static const char* SYS_SUB[LUME_SYS_MAX];               // "Nintendo · 1990" (lume_system_info)
static char SYS_AVISO[LUME_SYS_MAX][64];               // "Falta a BIOS" (lume_system_warn); vazio = pronto
static Img sysArt[LUME_SYS_MAX], sysArtFit[LUME_SYS_MAX]; // foto do console (sem fundo) e a cópia no tamanho do card
// Cor de quem não tem capa: a do console, misturada ao fundo.
static Col plColor(int p) {
    switch (p) { case PL_PS4: case PL_PS3: return T->x; case PL_PS2: case PL_PSP: return T->quadrado; case PL_PS1: return T->luz; case PL_HB: return T->bola; case PL_EMU: return T->triangulo; default: break; }
    if (p >= 0 && p < PL_COUNT && plRgb[p]) { u32 v = plRgb[p]; return Col{(u8)(v >> 16), (u8)(v >> 8), (u8)v, 255}; }
    return T->brasa;
}
// rom = jogo da biblioteca (já está no PS4); romDl = item de lista de ROMs (vai para a fila de ROMs; file = nome a gravar).
struct Game { const char *title, *genre, *players, *cover, *desc, *sourceUrl, *coverUrl, *titleId, *path, *file; char key[24]; int plat, sizeMB, sizeKB, year, sys; Img full; u32 tom, capaGer; bool hasCover, rom, romDl, comp;
    unsigned long long grupo; bool capaPropria, avulso;   // grupo: juntado pela pessoa no Desktop; avulso: está na fila, mas saiu da lista
    const char* orig; };   // 2.6.3: o nome como veio na lista (muitas vezes o nome do arquivo); title é o nome do jogo
static bool isNetGame(const Game& g) { return g.rom && g.path && g.path[0] == 'h' && g.path[1] == 't' && g.path[2] == 't' && g.path[3] == 'p'; }
static void fmtGameSize(SB& o, const Game& g) { if ((g.rom || g.romDl) && g.sizeKB > 0 && g.sizeKB < 1024) o.i(g.sizeKB < 1 ? 1 : g.sizeKB).s(" KB"); else fmtSize(o, g.sizeMB); }
// full = pôster 120x160; tom = cor da capa para a luz do fundo (0 = não se sabe); capaGer muda quando a capa muda.
static Game* games = 0; static int nGames = 0;
// 2.3.7: "gerações" — mudam quando o catálogo, as ROMs carregadas, a fila ou a contagem por console mudam.
// Contadores do topo, "já baixado" e a ordem por título são refeitos só quando uma delas muda (antes, a
// cada quadro desenhado ou a cada troca de aba/seção).
static unsigned catGen = 1, romGen = 1, queueGen = 1, sysGen = 1;

static bool streq(const char* a, const char* b) { while (*a && *b) { char x = *a++, y = *b++; if (x >= 'a' && x <= 'z') x -= 32; if (y >= 'a' && y <= 'z') y -= 32; if (x != y) return false; } return !*a && !*b; }
static bool sameTitleId(const char* a, const char* b) {
    // Archive usa CUSAxxxxx; a lista Fast costuma usar CUSAxxxxx_00.
    // Compare somente a parte de produto, ignorando o sufixo de edição.
    if (!a || !b || !*a || !*b) return false;
    while (*a && *b && *a != '_' && *b != '_') {
        char x = *a++, y = *b++; if (x >= 'a' && x <= 'z') x -= 32; if (y >= 'a' && y <= 'z') y -= 32;
        if (x != y) return false;
    }
    return (*a == 0 || *a == '_') && (*b == 0 || *b == '_');
}
// A lista Fast não traz cover_url. O catálogo Archive usa um ícone estável por
// Title ID; usar o mesmo caminho como fallback permite sincronizar as capas
// existentes sem duplicar arquivos. Se o ícone não existir, a tarefa falha
// silenciosamente e volta a ser tentada na próxima sincronização.
static void fastCoverUrl(const char* titleId, char* out, int n) {
    if (!out || n < 1) return;
    out[0] = 0;
    if (!titleId || !*titleId) return;
    char id[64]; int k = 0;
    for (const char* p = titleId; *p && *p != '_' && k < (int)sizeof(id) - 1; p++) {
        char c = *p;
        if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9'))) return;
        id[k++] = c;
    }
    id[k] = 0;
    if (k < 8) return;
    snprintf(out, n, "https://dn710101.ca.archive.org/0/items/ps4-fpkg-collection-english-icons/%s.png", id);
}
static int atoi_(const char* s) { int v = 0; while (*s == ' ') s++; while (*s >= '0' && *s <= '9') v = v * 10 + (*s++ - '0'); return v; }

// ---------------------------------------------------------------- estado da interface
// Jogos = tudo que dá para jogar agora (ROMs guardadas e, no PS4, o que foi baixado da Loja); Loja = o que dá para baixar.
// TAB_HOME é a Loja do PS4 e TAB_ROMS a do Bartop, que só tem ROMs; cada aparelho mostra uma delas.
enum { TAB_JOGOS, TAB_HOME, TAB_ROMS, TAB_LIB, TAB_DOWNLOADS, TAB_SETTINGS, TAB_COMM, TAB_TV, TAB_IPTV, TAB_COUNT };   // TAB_TV e TAB_IPTV: só no Bartop (lume_tv.h, lume_iptv_tela.h)
static const char* TAB_NAME[TAB_COUNT] = {"Jogos", "Loja", "Loja", "Emuladores", "Downloads", "Ajustes", "Comunidade", "TV", "TV ao vivo"};
#ifdef LUME_LINUX
#define LUME_LINUX_OU(linux, ps4) linux
static const bool LOJA_ROMS = true;
static const int NAV_TABS[] = {TAB_JOGOS, TAB_ROMS, TAB_IPTV, TAB_LIB, TAB_TV, TAB_DOWNLOADS, TAB_COMM, TAB_SETTINGS};
#else
#define LUME_LINUX_OU(linux, ps4) ps4
static const bool LOJA_ROMS = false;
static const int NAV_TABS[] = {TAB_JOGOS, TAB_HOME, TAB_LIB, TAB_DOWNLOADS, TAB_SETTINGS};
#endif
static const int TAB_LOJA = LOJA_ROMS ? TAB_ROMS : TAB_HOME;
// Modo emulador (PS4): a aba Emuladores vira uma tela só. Para entrar e sair o Lume pergunta; dentro dele a Loja
// e o catálogo saem da memória (LUME_ACT_EMU_MODO) e só os consoles e as ROMs ficam. O Bartop já só tem ROMs.
static const bool MODO_EMU = !LOJA_ROMS;
static bool apgOn = false; static int apgBtn = 1, apgGame = -1;   // 2.6.4: janela "Apagar do disco?" (foco começa em Cancelar)
static bool emuModo = false, emuPergunta = false, emuSaindo = false; static int emuBtn = 0, emuDir = 1;
// 2.6.8: a aba Emulador abre normal; entrar no modo emulador é pelo banner do fim da tela (seta para baixo e X).
// Antes, passar pela aba com L1/R1 sempre abria a pergunta "Entrar ou Pular".
static bool emuBanner = false;   // foco no banner
static const int NAV_TAB_COUNT = sizeof(NAV_TABS) / sizeof(NAV_TABS[0]);
static int navTabAt(int p) { return NAV_TABS[(p % NAV_TAB_COUNT + NAV_TAB_COUNT) % NAV_TAB_COUNT]; }
static int navTabPos(int t) { for (int i = 0; i < NAV_TAB_COUNT; i++) if (NAV_TABS[i] == t) return i; return 0; }
static int navTabStep(int t, int delta) { return navTabAt(navTabPos(t) + delta); }
static int normalizeTab(int t) { for (int i = 0; i < NAV_TAB_COUNT; i++) if (NAV_TABS[i] == t) return t; return TAB_JOGOS; }
static inline bool isGridTab(int t) { return t == TAB_JOGOS || t == TAB_HOME || t == TAB_ROMS || t == TAB_LIB; }   // TAB_LIB: dentro de um console
static char searchQ[128] = "";        // busca por nome na aba aberta
static char romHint[300] = "Coloque seus backups em /data/lume/roms/<console> e abra o Lume de novo.";

// Aba Emuladores: nível 0 = os consoles (um card por emulador); nível 1 = os jogos de um console.
static int libLevel = 0, libSys = 0, conSel = 0;
static int conList[LUME_SYS_MAX], nCon = 0, sysCount[LUME_SYS_MAX];
// Biblioteca sob demanda (libLazy, ligada por lume_set_system_count): os cartões mostram a contagem do app (sysTotal)
// e os jogos entram no catálogo quando uma tela precisa deles (pedeJogos).
static bool libLazy = false; static int pedindoSys = -1;   // console que o app está lendo (LUME_SYS_MAX = todos)
static int sysTotal[LUME_SYS_MAX];

// Configurações editáveis (salvas pelo app com lume_settings_dump / lidas com lume_settings_load).
static const char* const CH_NOSIM[] = {"Não", "Sim"};
static const char* const CH_SMOOTH[] = {"Desligada", "Ligada", "Nítida suave"};
static const char* const CH_SCALE[] = {"Proporção original", "Pixels inteiros", "Esticar na tela"};
static const char* const CH_SCAN[] = {"Desligado", "Leve", "Forte"};
static const char* const CH_GRID[] = {"Pequeno", "Médio", "Grande"};
static const char* const CH_VISTA[] = {"Estante", "Grade"};
static const char* const CH_TEMA[] = {"Escuro", "Claro"};
static const char* const CH_VOL[] = {"0", "1 de 10", "2 de 10", "3 de 10", "4 de 10", "5 de 10", "6 de 10", "7 de 10", "8 de 10", "9 de 10", "10 de 10"};
static const char* const CH_LIGA[] = {"Desligado", "Ligado"};
static const char* const CH_ZIP[] = {"Só quando precisar", "Sempre", "Nunca"};
static const char* const CH_HUD[] = {"Desligado", "FPS", "FPS e temperatura"};
#ifdef LUME_LINUX
// Bartop (2026-12): som, resolução e formato da tela. Mudar qualquer um reabre o Lume (main.cpp, lume_linux_aplicar).
static const char* const CH_SOM[] = {"P2 (placa-mãe)", "HDMI (TV)"};
static const char* const CH_RES[] = {"Automática", "1920x1080", "1600x900", "1366x768", "1360x768", "1280x1024", "1280x720", "1024x768", "800x600"};
static const char* const CH_FORMATO[] = {"Automático", "Esticar na tela toda"};
#endif
struct Setting { const char* key; const char* label; const char* help; const char* const* ch; int n; int value; };
// A chave e a ordem dos valores são o formato do settings.txt: nunca renomear nem trocar de lugar.
static Setting SETTINGS[] = {
    {"grid", "Tamanho dos ícones", "Pequeno mostra mais jogos por tela; grande mostra as capas maiores.", CH_GRID, 3, 0},
    {"emu_empty", "Mostrar consoles sem jogos", "Mostra todos os consoles em Emuladores, mesmo os que ainda não têm jogos.", CH_NOSIM, 2, 1},
    {"smooth", "Suavização da imagem", "Ligada borra de leve. Nítida suave só suaviza as bordas (bom com Proporção original).", CH_SMOOTH, 3, 0},
    {"scale", "Tamanho da imagem", "Pixels inteiros deixa todos os pontos iguais, sem tremer ao rolar a tela (recomendado).", CH_SCALE, 3, 1},
    {"scanlines", "Efeito de TV antiga", "Linhas escuras finas, como numa TV de tubo.", CH_SCAN, 3, 0},
    {"zip_rom", "Extrair .zip das ROMs baixadas", "Só quando precisar: extrai quando o emulador não abre .zip (discos de PS1, Mega CD). Fliperama nunca é extraído.", CH_ZIP, 3, 0},
    {"hud", "Contador na tela durante o jogo", "Mostra os quadros por segundo e, se quiser, a temperatura. Também muda pelo menu do jogo.", CH_HUD, 3, 0},
#ifdef LUME_LINUX
    {"som", "Saída de som", "P2 é a saída verde da placa-mãe. HDMI manda o som pela TV. O Lume reabre para trocar.", CH_SOM, 2, 0},
    {"tela_res", "Resolução da tela", "Automática acompanha o monitor. Se ele não aceitar a escolhida, volta à automática. O Lume reabre.", CH_RES, 9, 0},
    {"tela_formato", "Formato do menu na tela", "Automático usa o menu 4:3 ou 16:9 conforme a tela. Esticar tira as faixas que sobrarem. O Lume reabre.", CH_FORMATO, 2, 0},
    {"spotify", "Spotify no Bartop", "Spotify completo no Bartop (precisa do navegador da aba TV). OPTIONS + SHARE (Start + Select) abre e esconde o painel em qualquer tela; a música continua tocando.", CH_LIGA, 2, 0},
    {"remoto", "Acesso remoto pelo computador", "No computador, abra Conectar Bartop e autorize aqui na TV. Desligar esquece os autorizados.", CH_LIGA, 2, 1},
#endif
    {"vista", "Jeito de ver os jogos", "Estante mostra uma capa grande por vez; grade mostra várias.", CH_VISTA, 2, 0},
    {"tema", "Tema", "As cores do Lume. O menu dentro do jogo é sempre escuro.", CH_TEMA, 2, 0},
    {"som_menu", "Som do menu", "Volume dos sons do Lume. Não muda o volume dos jogos.", CH_VOL, 11, 4},
    {"mudo", "Mudo", "Tira os sons do menu. Os jogos continuam com som.", CH_NOSIM, 2, 0},
    {"fundo", "Fundo animado", "Símbolos do controle flutuando atrás das telas.", CH_LIGA, 2, 1},
    {"tempos", "Medir a fluidez", "Anota no registro do Lume quanto tempo cada quadro leva. Só para testes.", CH_LIGA, 2, 0},
};
static const int NSET = sizeof(SETTINGS) / sizeof(SETTINGS[0]);
static bool settingsDirty = false;
// Conta, nuvem e listas: linhas de ação de Ajustes.
#define NCLOUD 5
static const char* const CLOUD_LABEL[NCLOUD] = {"Conta Lume", "Sincronizar os saves agora", "Copiar os saves para o pendrive", "Listas de ROMs", "Atualizações do Lume"};
static const char* const CLOUD_HELP[NCLOUD] = {
    "Entra na conta pelo QR code, sem digitar senha aqui. O Internet Archive é ligado no Lume do computador, com a mesma conta.",
    "Envia e baixa os saves agora. O Lume também sincroniza sozinho ao abrir e ao sair de cada jogo.",
    "Copia os saves e os estados para lume/backup-saves no pendrive, como cópia de segurança.",
    "Abre o teclado para colar o link de uma lista de ROMs (JSON). Ela aparece ao abrir o Lume de novo.",
    LUME_LINUX_OU("O Lume procura versão nova sozinho ao abrir. Aqui você procura agora ou instala a que já baixou.", "O Lume procura versão nova sozinho ao abrir. Aqui você procura agora ou vê a que já baixou.")};
static char cloudVal[NCLOUD][160] = {"Não conectada", "Conecte a conta primeiro", "Copiar", "Adicionar um link", "Procurando…"};
static const char* const PROFILE_HELP = "Escolha o seu avatar, o mesmo do Lume no computador. Apelido, idade e bio você muda no computador.";
// Número que o app espera em LUME_ACT_CLOUD para cada linha (ver lume_core.h): "Atualizações do Lume" é o 5, porque 4 é "não perguntar de novo".
static int cloudGameOf(int row) { return row == 4 ? 5 : row; }
static int (*romResolver)(const char*, const char*) = 0;   // lume_set_rom_resolver (main.cpp -> lume_retro_sys_for)
static int lastFeedSkipped = 0;                            // itens da última lista de ROMs sem console reconhecido
static char contaAjuda[600] = "";   // Ajustes > Conta Lume: como está a lista (lume_conta_ajuda)
static bool pairOn = false; static char pairCode[16] = "", pairUrl[200] = "", pairStatus[200] = "";
static u8 pairQr[177 * 177]; static int pairQrN = 0;
// Convite "entre ou crie sua conta Lume" (lume_account_prompt). acctBtn: 0 entrar/criar, 1 agora não.
static bool acctOn = false;
// Janela "Atualização pronta: Instalar agora" (lume_update_prompt). updBtn: 0 instalar, 1 depois.
static bool updOn = false; static int updBtn = 0; static char updVer[32] = "", updNotes[620] = "";
#ifdef LUME_LINUX
static bool updReinicia = false; static char bartopVer[32] = "0.0.0";
static char ctlLinha[40] = "Parear";           // texto da opção Controles sem fio
static char wifiLinha[160] = "Procurando…";   // texto da opção Wi-Fi (lume_wifi_ui_linha)
static bool remOn = false; static int remBtn = 1; static char remNome[64] = "", remCod[8] = "";   // acesso remoto (lume_remote_prompt)
#endif
static int setIdx(const char* k) { for (int i = 0; i < NSET; i++) { const char *a = SETTINGS[i].key, *b = k; while (*a && *a == *b) { a++; b++; } if (!*a && !*b) return i; } return -1; }
static int settingVal(const char* k) { int i = setIdx(k); return i < 0 ? 0 : SETTINGS[i].value; }
static void rebuildCons(); static int sysOfPlat(int p); static void openConsole(int s); static void closeConsole(); static void pedeJogos(); static bool ehFavorito(int i);
enum { Z_FILTER, Z_GRID, Z_LIST, Z_SECTION };   // Z_SECTION: linha do título (seções, Buscar, Filtros); Z_FILTER: consoles
static int filt[PL_COUNT + 16] = {-1}; static int NFILTER = 1; // filt[0] = todos
// Início: dois filtros de grupo, quando o catálogo tem os dois tipos de item. PKG vai para a fila de PKG
// (/user/data/pkg); ROMs vão para a fila de ROMs (/data/lume/roms/<console>).
// 2.3.0: seções da Loja (Home = tudo, Jogos, Homebrew e emuladores; ROMs só quando há lista de ROMs).
enum { FILT_PKG = -2, FILT_ROM = -3, FILT_GAMES = -4, FILT_HBEMU = -5, FILT_BASE = -6, FILT_PATCH = -7, FILT_DLC = -8, FILT_DEMO = -9, FILT_UNKNOWN = -10, FILT_THEMES = -11, FILT_COMP = -12, FILT_FAV = -13, FILT_NOPS4 = -14 };
static int tab = TAB_JOGOS;
static const char* filtName(int i) {
    if (i <= 0) return "Todos"; int f = filt[i];
    switch (f) { case FILT_ROM: return "ROMs"; case FILT_GAMES: return "Jogos"; case FILT_HBEMU: return "Homebrew e emuladores"; case FILT_COMP: return "Compactados"; case FILT_FAV: return "Favoritos"; case FILT_NOPS4: return "Da Loja"; case PL_EMU: return "Emuladores"; default: break; }
    return f < 0 ? "" : PL_NAME[f];
}
static bool filtMatch(int f, const Game& g) {
    // 2.5.0: compactado só aparece na seção Compactados (nunca misturado com os PKG)
    if (f == FILT_FAV) return ehFavorito((int)(&g - games));
    if (f == FILT_NOPS4) return !g.rom;
    if (f == FILT_COMP) return g.comp;
    if (g.comp && tab != TAB_JOGOS) return false;
    if (f == FILT_PKG) return !g.romDl; if (f == FILT_ROM) return g.romDl;
    // 2.4.0 (igual ao desktop 2.5.0): Jogos = jogos, DLC, patches e demos; temas vão para Homebrew e emuladores
    if (f == FILT_GAMES) return !g.romDl && g.plat != PL_HB && g.plat != PL_EMU && !streq(g.genre ? g.genre : "", "Tema");
    if (f == FILT_HBEMU) return !g.romDl && (g.plat == PL_HB || g.plat == PL_EMU || streq(g.genre ? g.genre : "", "Tema"));
    if (f == FILT_THEMES) return !g.romDl && streq(g.genre ? g.genre : "", "Tema");
    if (f == FILT_BASE || f == FILT_PATCH || f == FILT_DLC || f == FILT_DEMO || f == FILT_UNKNOWN) {
        if (g.romDl || g.plat == PL_HB || g.plat == PL_EMU) return false;
        const char* k = g.genre ? g.genre : "";
        if (f == FILT_PATCH) return streq(k, "Patch");
        if (f == FILT_DLC) return streq(k, "DLC");
        if (f == FILT_DEMO) return streq(k, "Demo");
        if (f == FILT_UNKNOWN) return streq(k, "Tipo não confirmado");
        return streq(k, "Jogo base");
    }
    return g.plat == f;
}
// Ordem (painel Filtros). A–Z é o padrão: a barra de letras e L2/R2 usam a ordem alfabética.
#define NSORT 5
static const char* SORT_NAME[NSORT] = {"A a Z", "Z a A", "Mais novos", "Maior tamanho", "Ordem da lista"};

static int zone = Z_GRID, filterSel = 0, rowSel = 0, sortMode = 0;
// Barra A–Z: 0 = "#" (números e símbolos), 1..26 = A..Z. letterFirst = primeira posição em vis[] de cada letra.
static unsigned char visLetter[LUME_GAME_CAP]; static int letterFirst[27];
static int letterFlashMs = 0, letterFlash = 0;        // letra grande que aparece um instante ao pular com L2/R2
// Teclado de busca do próprio Lume (Quadrado). kbRow/kbCol = tecla em foco; a busca filtra enquanto digita.
static bool kbOn = false; static int kbRow = 1, kbCol = 0; static char kbBefore[128];
static int romPlat = -1;               // console que a pessoa escolheu nos botões: a ordem deles muda com a quantidade de jogos
static int lojaCount[LUME_SYS_MAX];    // Loja do Bartop: itens para baixar de cada console
static int tabSel[TAB_COUNT], tabFilter[TAB_COUNT];   // posição salva de cada aba de grade
static int vis[LUME_GAME_CAP], nVis = 0, sel = 0, scrollRow = 0;
static bool modal = false; static int modalBtn = 0;
// Duplicatas do feed Fast (CUSA/região/edição) usam um único card e
// continuam disponíveis como opções na janela de detalhes.
static int modalRep = -1, modalOpt = 0;
static char toastMsg[200]; static int toastMs = 0;
static bool dirty = true;
static bool held[LB_COUNT]; static int holdMs[LB_COUNT];
static int syncMode = 0, syncDone = 0, syncTotal = 0, syncFailed = 0, syncReq = 0; // capas (ver lume_sync_state)
static char syncStatus[160];
static int nowMs = 0, lastDirBtn = -1, lastDirMs = -1000; // proteção contra direção dupla
// 2.3.7: mudanças que vêm de segundo plano (contador de capas, % de download) não redesenham a tela
// inteira a cada passo: marcam bgDirty e a tela é refeita no máximo a cada 0,25 s (Downloads) ou 0,5 s.
static bool bgDirty = false; static int bgLastMs = 0;

// Fila de downloads: o estado vem do app (main.cpp) por lume_dl_set; a interface só pede ações.
struct QItem { int game; float prog; int state; float speed; int eta; bool onDisk; char note[300]; };
static QItem queue[256]; static int nQueue = 0;
static int actQ[64][2]; static int nAct = 0;                 // pedidos de ação para o app: {ação, jogo}
static int dlSel = 0;                                         // foco na aba Downloads
static bool actMenu = false; static int actSel = 0, actGame = -1, actOpts[12], nActOpts = 0; // menu de ações

// Grade: colunas e medidas mudam com "Tamanho dos ícones" (applyGrid). A conta parte das margens, então nada encosta na borda em 4:3.
static bool estreita(); static int MX();
static int GX = 152, CW = 186, CH = 248, COLS = 8, ROWS = 2;
static const int GY = 280, GRADE_FIM = 950, GAPX = 26, GAPY = 24, NOME_H = 44;   // NOME_H: nome embaixo da capa
static void applyGrid() {
    int v = settingVal("grid"); COLS = (estreita() ? 6 : 10) - v;   /* 2.6.3: 8 -> 10 na tela larga */ GX = MX() + 56;
    CW = (SW - MX() - GX - (COLS - 1) * GAPX) / COLS; CH = CW * 4 / 3; ROWS = imax(1, (GRADE_FIM - GY + GAPY) / (CH + NOME_H + GAPY)); dirty = true;
}

static void toast(const char* a, const char* b = 0) { SB t; t.clear(); t.s(a); if (b) t.s(b); if (t.n > 198) { t.n = 198; while (t.n > 0 && ((u8)t.b[t.n] & 0xC0) == 0x80) t.n--; t.b[t.n] = 0; } mcpy(toastMsg, t.b, t.n + 1); toastMs = 1600 + imin(4500, t.n * 40); }

static int queueFind(int g) { for (int i = 0; i < nQueue; i++) if (queue[i].game == g) return i; return -1; }
static bool dlBusy(int s) { return s == LUME_DL_DOWNLOADING || s == LUME_DL_QUEUED || s == LUME_DL_INSTALLING; }
static int queueActive() { int n = 0; for (int i = 0; i < nQueue; i++) if (dlBusy(queue[i].state)) n++; return n; }
static void pushAction(int act, int g) { if (nAct < 64 && g >= 0) { actQ[nAct][0] = act; actQ[nAct][1] = g; nAct++; } }

static const char* dlLabel(int s) {
    switch (s) { case LUME_DL_DOWNLOADING: return "Baixando"; case LUME_DL_QUEUED: return "Na fila"; case LUME_DL_DONE: return "Baixado";
        case LUME_DL_INSTALLING: return "Instalando"; case LUME_DL_INSTALLED: return "Instalado"; case LUME_DL_FAILED: return "Falhou"; case LUME_DL_PAUSED: return "Pausado"; default: return LUME_LINUX_OU("Arquivo excluído", "PKG excluído"); }
}
// Mesmo texto, mas para um item da fila (ROM: "Pronto para jogar" / "Arquivo excluído"; "Extraindo" vem na nota).
static const char* dlLabelFor(int g, int s) {
    if (g >= 0 && g < nGames && games[g].romDl) { if (s == LUME_DL_DONE) return "Pronto para jogar"; if (s == LUME_DL_DELETED) return "Arquivo excluído"; }
    return dlLabel(s);
}

// Ação principal de um item (botão da janela de detalhes e Triângulo).
static int primaryAction(int g) {
    if (g >= 0 && g < nGames && games[g].rom) return LUME_ACT_PLAY;
    int q = queueFind(g); if (q < 0) return LUME_ACT_DOWNLOAD;
    bool romDl = g >= 0 && g < nGames && games[g].romDl;
    switch (queue[q].state) {
        case LUME_DL_DOWNLOADING: return LUME_ACT_PAUSE;
        case LUME_DL_QUEUED: return LUME_ACT_CANCEL;
        case LUME_DL_PAUSED: return LUME_ACT_RESUME;
        case LUME_DL_DONE: return romDl ? LUME_ACT_PLAY : LUME_ACT_INSTALL;  // ROM: o app acha o jogo na biblioteca
        case LUME_DL_FAILED: case LUME_DL_DELETED: return LUME_ACT_RETRY;
        case LUME_DL_INSTALLED: return (games[g].titleId && games[g].titleId[0]) ? LUME_ACT_LAUNCH : LUME_ACT_NONE;
        default: return LUME_ACT_NONE;
    }
}
// 2.6.8: ROM que baixou, mas não extraiu (o compactado ficou no disco): "Tentar de novo" só descompacta, sem baixar.
static bool soDescompactar(int q) {
    return q >= 0 && queue[q].state == LUME_DL_FAILED && queue[q].game >= 0 && queue[q].game < nGames && games[queue[q].game].romDl && strstr(queue[q].note, "não extraiu");
}
static const char* actionLabel(int a, int g) {
    int q = queueFind(g);
    switch (a) {
        case LUME_ACT_PLAY: return "Jogar"; case LUME_ACT_LAUNCH: return "Abrir";
        case LUME_ACT_DOWNLOAD: return "Baixar"; case LUME_ACT_CANCEL: return "Cancelar download"; case LUME_ACT_PAUSE: return "Pausar download"; case LUME_ACT_RESUME: return "Continuar download"; case LUME_ACT_INSTALL: return "Instalar";
        case LUME_ACT_DELETE_PKG: return (g >= 0 && g < nGames && games[g].romDl) ? "Excluir o arquivo" : "Excluir PKG da pasta";
        case LUME_ACT_FORGET: return "Remover do histórico";
        case LUME_ACT_RETRY: return q >= 0 && queue[q].state == LUME_DL_DELETED ? "Baixar de novo" : soDescompactar(q) ? "Descompactar" : "Tentar de novo";
        default: return q >= 0 && queue[q].state == LUME_DL_INSTALLING ? "Instalando\xE2\x80\xA6" : (q >= 0 && queue[q].state == LUME_DL_INSTALLED ? "Instalado" : "Voltar");
    }
}
static void requestAction(int a, int g) {
    if (a == LUME_ACT_NONE || g < 0) return;
    pushAction(a, g);
    switch (a) {
        case LUME_ACT_PLAY: modal = false; break;
        case LUME_ACT_LAUNCH: modal = false; toast("Abrindo ", games[g].title); break;
        case LUME_ACT_DOWNLOAD: case LUME_ACT_RETRY: toast(games[g].title, soDescompactar(queueFind(g)) ? " vai ser descompactado" : " entrou na fila de download"); break;
        case LUME_ACT_CANCEL: toast("Download cancelado: ", games[g].title); break;
        case LUME_ACT_PAUSE: toast("Download pausado: ", games[g].title); break;
        case LUME_ACT_RESUME: toast("Download retomado: ", games[g].title); break;
        case LUME_ACT_INSTALL: toast("Instalando ", games[g].title); break;
        case LUME_ACT_DELETE_PKG: toast(games[g].romDl ? "Arquivo excluído: " : "PKG excluído: ", games[g].title); break;
        case LUME_ACT_FORGET: toast("Removido do histórico: ", games[g].title); break;
    }
}
static void openActionMenu(int g) {
    int q = queueFind(g); if (q < 0) return;
    const QItem& it = queue[q]; nActOpts = 0;
    switch (it.state) {
        case LUME_DL_DOWNLOADING: actOpts[nActOpts++] = LUME_ACT_PAUSE; actOpts[nActOpts++] = LUME_ACT_CANCEL; break;
        case LUME_DL_QUEUED: actOpts[nActOpts++] = LUME_ACT_CANCEL; break;
        case LUME_DL_PAUSED: actOpts[nActOpts++] = LUME_ACT_RESUME; actOpts[nActOpts++] = LUME_ACT_CANCEL; break;
        case LUME_DL_DONE: actOpts[nActOpts++] = games[g].romDl ? LUME_ACT_PLAY : LUME_ACT_INSTALL; actOpts[nActOpts++] = LUME_ACT_DELETE_PKG;
            if (games[g].romDl) actOpts[nActOpts++] = LUME_ACT_FORGET; break;
        case LUME_DL_INSTALLED: if (games[g].titleId && games[g].titleId[0]) actOpts[nActOpts++] = LUME_ACT_LAUNCH; if (it.onDisk) actOpts[nActOpts++] = LUME_ACT_DELETE_PKG; actOpts[nActOpts++] = LUME_ACT_FORGET; break;
        case LUME_DL_FAILED: case LUME_DL_DELETED: actOpts[nActOpts++] = LUME_ACT_RETRY; actOpts[nActOpts++] = LUME_ACT_FORGET; break;
        default: break;
    }
    actOpts[nActOpts++] = LUME_ACT_NONE; // Voltar
    actMenu = true; actSel = 0; actGame = g;
}

// Próximo caractere do título "dobrado": maiúsculo, sem acento (UTF-8 Latin-1: À..ÿ). 0 no fim.
static int foldNext(const u8*& p) {
    for (;;) {
        int c = *p; if (!c) return 0; p++;
        if (c >= 'a' && c <= 'z') return c - 32;
        if (c < 0x80) return c;
        if (c == 0xC3 && *p >= 0x80 && *p <= 0xBF) {
            int d = *p++ | 0x40; if (d >= 0xE0) d -= 0x20;   // minúscula -> maiúscula (à..þ -> À..Þ)
            if (d >= 0xC0 && d <= 0xC5) return 'A'; if (d == 0xC7) return 'C'; if (d >= 0xC8 && d <= 0xCB) return 'E';
            if (d >= 0xCC && d <= 0xCF) return 'I'; if (d == 0xD1) return 'N'; if ((d >= 0xD2 && d <= 0xD6) || d == 0xD8) return 'O';
            if (d >= 0xD9 && d <= 0xDC) return 'U'; if (d == 0xDD) return 'Y';
            return 0x7F;
        }
        while ((*p & 0xC0) == 0x80) p++;                         // outros caracteres: depois do Z
        return 0x7F;
    }
}
// Letra da barra A–Z: a primeira letra ou número do título (pula aspas, colchetes...). 0 = "#".
static int titleLetter(const char* t) {
    const u8* p = (const u8*)(t ? t : "");
    for (;;) { int c = foldNext(p); if (!c) return 0; if (c >= 'A' && c <= 'Z') return c - 'A' + 1; if ((c >= '0' && c <= '9') || c == 0x7F) return 0; }
}
static int cmpTitle(const char* a, const char* b) {
    const u8 *p = (const u8*)(a ? a : ""), *q = (const u8*)(b ? b : "");
    for (;;) { int x = foldNext(p), y = foldNext(q); if (x != y || !x) return x - y; }
}
static int gameSize(const Game& g) { return g.rom ? g.sizeKB : g.sizeMB * 1024; }
// Busca: o texto aparece em qualquer lugar do título, sem diferenciar maiúsculas nem acentos.
static bool searchMatch(const char* title, const char* q) {
    int qq[128], nq = 0; { const u8* p = (const u8*)q; int c; while (nq < 127 && (c = foldNext(p))) qq[nq++] = c; }
    if (!nq) return true;
    int tt[512], nt = 0; { const u8* p = (const u8*)(title ? title : ""); int c; while (nt < 512 && (c = foldNext(p))) tt[nt++] = c; }
    for (int s = 0; s + nq <= nt; s++) { int k = 0; while (k < nq && tt[s + k] == qq[k]) k++; if (k == nq) return true; }
    return false;
}
// 2.3.7: posição de cada título na ordem alfabética, calculada uma vez por catálogo (e uma vez por console
// de ROMs carregado). Títulos iguais têm a mesma chave. Ordenar uma aba passa a comparar dois números em vez
// de percorrer os dois títulos letra por letra (era o que pesava em cada L1/R1 e em cada troca de seção).
// Catálogo e ROMs têm chaves próprias; em Jogos, que junta os dois, cmpTit compara os nomes quando são de grupos diferentes.
static int titleKey[LUME_GAME_CAP], keyIdx[LUME_GAME_CAP], keyTmp[LUME_GAME_CAP];
static unsigned keyCatGen = 0, keyRomGen = 0;
static int groupRep[LUME_GAME_CAP], groupNext[LUME_GAME_CAP], groupCount[LUME_GAME_CAP];
static unsigned groupCatGen = 0;
static unsigned char gameSource[LUME_GAME_CAP]; // origem do feed, independente do servidor de download
static void keyGroup(bool rom) {
    int n = 0;
    for (int i = 0; i < nGames && i < LUME_GAME_CAP; i++) if (games[i].rom == rom) keyIdx[n++] = i;
    for (int w = 1; w < n; w *= 2) {
        for (int lo = 0; lo < n; lo += 2 * w) {
            int mid = imin(lo + w, n), hi = imin(lo + 2 * w, n), i = lo, j = mid, k = lo;
            while (i < mid && j < hi) keyTmp[k++] = cmpTitle(games[keyIdx[j]].title, games[keyIdx[i]].title) < 0 ? keyIdx[j++] : keyIdx[i++];
            while (i < mid) keyTmp[k++] = keyIdx[i++];
            while (j < hi) keyTmp[k++] = keyIdx[j++];
        }
        for (int k = 0; k < n; k++) keyIdx[k] = keyTmp[k];
    }
    int key = 0;
    for (int k = 0; k < n; k++) { if (k > 0 && cmpTitle(games[keyIdx[k - 1]].title, games[keyIdx[k]].title) != 0) key++; titleKey[keyIdx[k]] = key; }
}
static void ensureTitleKeys() {
    if (keyCatGen != catGen) { keyGroup(false); keyCatGen = catGen; }
    if (keyRomGen != romGen) { keyGroup(true); keyRomGen = romGen; }
}
static int cmpTit(int a, int b) { return games[a].rom == games[b].rom ? titleKey[a] - titleKey[b] : cmpTitle(games[a].title, games[b].title); }
// Compara duas posições de vis[] (visLetter já preenchido). A–Z e Z–A agrupam por letra da barra.
static int cmpVis(int va, int vb, int la, int lb) {
    const Game &A = games[va], &B = games[vb];
    switch (sortMode) {
        case 1: if (la != lb) return lb - la; { int r = cmpTit(vb, va); return r ? r : va - vb; }
        case 2: if (A.year != B.year) return B.year - A.year; break;
        case 3: { int sa = gameSize(A), sbb = gameSize(B); if (sa != sbb) return sbb - sa; } break;
        case 4: return va - vb;
        default: if (la != lb) return la - lb; break;
    }
    int r = cmpTit(va, vb); return r ? r : va - vb;
}
// Ordenação estável por intercalação (rápida mesmo com listas de ROMs de milhares de itens).
static int sortTmp[LUME_GAME_CAP]; static unsigned char sortTmpL[LUME_GAME_CAP];
static void sortVis(int n) {
    ensureTitleKeys();
    for (int w = 1; w < n; w *= 2) {
        for (int lo = 0; lo < n; lo += 2 * w) {
            int mid = imin(lo + w, n), hi = imin(lo + 2 * w, n), i = lo, j = mid, k = lo;
            while (i < mid && j < hi) { if (cmpVis(vis[j], vis[i], visLetter[j], visLetter[i]) < 0) { sortTmp[k] = vis[j]; sortTmpL[k++] = visLetter[j++]; } else { sortTmp[k] = vis[i]; sortTmpL[k++] = visLetter[i++]; } }
            while (i < mid) { sortTmp[k] = vis[i]; sortTmpL[k++] = visLetter[i++]; }
            while (j < hi) { sortTmp[k] = vis[j]; sortTmpL[k++] = visLetter[j++]; }
        }
        for (int k = 0; k < n; k++) { vis[k] = sortTmp[k]; visLetter[k] = sortTmpL[k]; }
    }
}
static bool containsCI(const char* s, const char* w);
static bool groupWordIgnored(const char* s) {
    return containsCI(s, " dlc") || containsCI(s, "dlc ") || containsCI(s, "demo") ||
           containsCI(s, "trial") || containsCI(s, "beta") || containsCI(s, "soundtrack") ||
           containsCI(s, "season pass") || containsCI(s, "add-on") || containsCI(s, "addon");
}
static bool regionWord(const char* s, int n) {
    // Apenas marcadores de região isolados; palavras como WORLD em um título
    // normal não são removidas e, portanto, não causam agrupamentos indevidos.
    static const char* R[] = {"US", "USA", "EU", "EUR", "EUROPE", "PAL", "JP", "JPN", "JAPAN", "ASIA", "AS", "CHN", "CHINA", "KOR", "KOREA", "UK", "AUS", "WORLD", 0};
    for (int i = 0; R[i]; i++) { int k = 0; while (R[i][k] && k < n && R[i][k] == s[k]) k++; if (k == n && !R[i][k]) return true; }
    return false;
}
static int normalizeFastGroupTitle(const char* s, char* out, int cap) {
    int n = 0; const char* p = s ? s : "";
    while (*p && n < cap - 1) {
        if (*p == '(' || *p == '[') {
            char close = *p == '(' ? ')' : ']'; const char* q = p + 1; char tok[20]; int tn = 0;
            while (*q && *q != close && tn < (int)sizeof(tok) - 1) { unsigned char c = (unsigned char)*q++; if (c >= 'a' && c <= 'z') c = (unsigned char)(c - 32); if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) tok[tn++] = (char)c; }
            tok[tn] = 0;
            if (*q == close && regionWord(tok, tn)) { p = q + 1; continue; }
        }
        const u8* u = (const u8*)p; int c = foldNext(u); if (!c) break; p = (const char*)u;
        if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) out[n++] = (char)c;
    }
    out[n] = 0; return n;
}
static bool sameFastGroupTitle(const char* a, const char* b) {
    // Ignora caixa, pontuação e marcadores de região entre parênteses/colchetes:
    // “LittleBigPlanet3 (EU)” e “LittleBigPlanet3 (US)” viram um único card.
    char na[192], nb[192]; normalizeFastGroupTitle(a, na, sizeof(na)); normalizeFastGroupTitle(b, nb, sizeof(nb));
    int i = 0; while (na[i] && nb[i] && na[i] == nb[i]) i++; return na[i] == nb[i];
}
static const char* fastRegionLabel(const Game& g) {
    const char* t = g.title ? g.title : "";
    if (containsCI(t, "(EU)") || containsCI(t, "[EU]") || containsCI(t, "EUROPE")) return "Europa";
    if (containsCI(t, "(US)") || containsCI(t, "[US]") || containsCI(t, "USA")) return "Estados Unidos";
    if (containsCI(t, "(JP)") || containsCI(t, "[JP]") || containsCI(t, "JPN")) return "Japão";
    const char* u = g.sourceUrl ? g.sourceUrl : ""; const char* p = u;
    while (*p) {
        if (p[0] == 'E' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Europa";
        if (p[0] == 'U' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Estados Unidos";
        if (p[0] == 'J' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Japão";
        if (p[0] == 'H' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Ásia";
        p++;
    }
    return "Região";
}
static bool fastGroupEligible(int i) {
    if (i < 0 || i >= nGames || games[i].rom || games[i].romDl || gameSource[i] != 2) return false;
    if (!games[i].title || !*games[i].title) return false;
    if (groupWordIgnored(games[i].title) || (games[i].genre && groupWordIgnored(games[i].genre))) return false;
    return true;
}
// ---- 2.4.2: um card por CÓDIGO do jogo, juntando todas as fontes ----
// O mesmo jogo vindo do Archive, de torrent, do Fast, do Pegasus ou da lista de patches/DLCs
// vira UM card; cada arquivo continua como uma opção no detalhe (cima/baixo escolhe).
// A identidade é o código do título, nunca o nome:
//   PS4: CUSA12345, PLAS12345, PCJS12345...  (DLC/patch trazem o mesmo código no Content ID,
//        ex. EP0001-CUSA12345_00-..., e por isso se penduram no jogo base)
//   PS2/PS1: SLUS-20946, SLUS_209.46, SCES 50000...  -> SLUS20946
// Busca o código no titleId; se faltar, no nome, no arquivo e por fim no link.
// Itens sem código ficam como antes (um card cada; o Fast mantém a regra antiga por nome).
static inline int upc(int c) { return c >= 'a' && c <= 'z' ? c - 32 : c; }
static inline bool isAl(int c) { c = upc(c); return c >= 'A' && c <= 'Z'; }
static inline bool isDg(int c) { return c >= '0' && c <= '9'; }
static bool codePrefixOk(const char* p) {
    int a = upc(p[0]), b = upc(p[1]);
    if (a == 'C' && b == 'U' && upc(p[2]) == 'S' && upc(p[3]) == 'A') return true;   // CUSA (PS4)
    if ((a == 'P' || a == 'S') && (b == 'C' || b == 'L')) return true;                // PCxx/PLxx (PS4), SCxx/SLxx (PS2/PS1)
    return false;
}
// Devolve 0 se não achar; senão uma chave numérica única do código (letras + número).
static unsigned long long titleCodeIn(const char* s) {
    if (!s) return 0;
    for (const char* p = s; *p; p++) {
        // precisa começar uma "palavra" (aceita logo depois de %28/%20 de links codificados)
        if (p != s && (isAl(p[-1]) || isDg(p[-1])) && !(p - s >= 3 && p[-3] == '%')) continue;
        if (!(isAl(p[0]) && isAl(p[1]) && isAl(p[2]) && isAl(p[3]))) continue;
        if (!codePrefixOk(p)) continue;
        const char* q = p + 4;
        if (*q == '-' || *q == '_' || *q == ' ') q++;
        int num = 0, nd = 0;
        while (nd < 5 && isDg(*q)) { num = num * 10 + (*q - '0'); q++; nd++; if (nd == 3 && *q == '.' && isDg(q[1])) q++; }
        if (nd != 5 || isDg(*q)) continue;
        unsigned long long k = 0;
        for (int i = 0; i < 4; i++) k = k * 32 + (unsigned)(upc(p[i]) - 'A' + 1);
        return (k << 20) | (unsigned)num;
    }
    return 0;
}
static unsigned long long gameCode(const Game& g) {
    unsigned long long k = titleCodeIn(g.titleId);
    if (!k) k = titleCodeIn(g.title);
    if (!k) k = titleCodeIn(g.file);
    if (!k) k = titleCodeIn(g.sourceUrl);
    return k;
}
static bool codeGroupEligible(int i) {
    if (i < 0 || i >= nGames) return false;
    const Game& g = games[i];
    if (g.rom || g.avulso || g.plat == PL_HB || g.plat == PL_EMU || g.plat >= PL_RETRO0) return false;   // backups da biblioteca e homebrew ficam como estão
    return true;
}
// Ordem das opções dentro do card: jogo base, tipo não confirmado, patch, DLC, demo.
static int optionRank(const Game& g) {
    const char* t = g.genre ? g.genre : "";
    if (streq(t, "Patch")) return 2;
    if (streq(t, "DLC")) return 3;
    if (streq(t, "Demo")) return 4;
    if (streq(t, "Jogo base") || streq(t, "Jogo")) return 0;
    return 1;
}
static bool isTorrentUrl(const char* u) { return u && ((upc(u[0]) == 'M' && upc(u[1]) == 'A' && upc(u[2]) == 'G' && upc(u[3]) == 'N' && upc(u[4]) == 'E' && upc(u[5]) == 'T' && u[6] == ':') || containsCI(u, ".torrent")); }
static const char* sourceLabel(int i) {
    if (i < 0 || i >= nGames) return "";
    if (isTorrentUrl(games[i].sourceUrl)) return "Torrent";
    switch (gameSource[i]) { case 1: return "Archive"; case 2: return "Fast"; default: return "Outra fonte"; }
}
// ---- ROMs das listas: um card por NOME + CONSOLE, como no desktop (nomeDeRom, agrupamento-codigo.js) ----
// Saem a extensão, tudo entre () ou [] (região, idioma, revisão, disco), acento, pontuação e o "The" do começo ou do fim.
static int romNameNorm(const char* t, char* out, int cap) {
    const char* e = t ? t : ""; const char* ini = e; while (*e) e++;
    const char* d = e; while (d > ini && d[-1] != '.' && e - d < 5) d--;
    if (d > ini && d[-1] == '.' && e - d >= 1 && e - d <= 4) {
        bool ext = isAl(d[0]) || (e - d == 2 && d[0] == '7' && upc(d[1]) == 'Z');
        for (const char* q = d; q < e; q++) if (!isAl(*q) && !isDg(*q)) ext = false;
        if (ext) e = d - 1;
    }
    auto the = [&](const char* q) { return e - q >= 3 && upc(q[0]) == 'T' && upc(q[1]) == 'H' && upc(q[2]) == 'E' && (q + 3 == e || !(isAl(q[3]) || isDg(q[3]) || (u8)q[3] >= 0x80)); };
    int n = 0; bool gap = false; const char* p = ini;
    while (p < e && n < cap - 5) {
        if (*p == '(' || *p == '[') { const char* q = p + 1; while (q < e && *q != ')' && *q != ']') q++; if (q < e) { p = q + 1; gap = true; continue; } }
        if (*p == ',') { const char* q = p + 1; while (q < e && *q == ' ') q++; if (the(q)) { p = q + 3; gap = true; continue; } }
        if (!n && the(p)) { const char* q = p + 3; while (q < e && *q == ' ') q++; if (q < e && q > p + 3 && *q != '(' && *q != '[') { p = q; continue; } }
        u8 c = (u8)*p;
        if (c >= 0x80 && c != 0xC2 && !(c == 0xE2 && (u8)p[1] == 0x80)) {   // letra acentuada vira a letra simples; japonês etc. fica como está
            const u8* u = (const u8*)p; int f = foldNext(u); int len = (int)((const char*)u - p);
            if (gap && n) out[n++] = ' '; gap = false;
            if (f != 0x7F) out[n++] = (char)f; else for (int k = 0; k < len && k < 4; k++) out[n++] = p[k];
            p += len; continue;
        }
        if (isAl(c) || isDg(c)) { if (gap && n) out[n++] = ' '; gap = false; out[n++] = (char)upc(c); p++; continue; }
        gap = true; p++; while (p < e && ((u8)*p & 0xC0) == 0x80) p++;
    }
    out[n] = 0; return n;
}
static unsigned long long romNameKey(const Game& g) {
    char b[300]; int n = romNameNorm(g.title, b, sizeof b); if (!n) return 0;
    unsigned long long h = 14695981039346656037ull ^ (unsigned)(g.plat + 1);
    h *= 1099511628211ull;
    for (int i = 0; i < n; i++) { h ^= (u8)b[i]; h *= 1099511628211ull; }
    return h ? h : 1;
}
// O que diferencia uma opção da outra: "USA, Disc 1". Vem das etiquetas do nome; sem etiqueta, do nome do arquivo.
static void romOptionLabel(const Game& g, char* out, int cap) {
    int n = 0;
    for (int f = 0; f < 2 && !n; f++) {
        const char* p = f ? g.file : g.title;
        for (; p && *p; p++) {
            if (*p != '(' && *p != '[') continue;
            const char* q = p + 1; while (*q && *q != ')' && *q != ']') q++;
            if (!*q) break;
            if (q - p > 1 && n + (q - p) + 2 < cap) { if (n) { out[n++] = ','; out[n++] = ' '; } for (const char* k = p + 1; k < q; k++) out[n++] = *k; }
            p = q;
        }
    }
    if (!n) { const char* s = g.file && *g.file ? g.file : "Jogo"; while (s[n] && n < cap - 1) { out[n] = s[n]; n++; } }
    while (n > 0 && n >= cap - 1 && ((u8)out[n - 1] & 0x80)) n--;   // não corta um acento no meio
    out[n] = 0;
}
static int groupUf[LUME_GAME_CAP], groupOrd[LUME_GAME_CAP];
static bool groupHasCode[LUME_GAME_CAP];
static unsigned long long groupKeyTmp[LUME_GAME_CAP];
static int ufFind(int x) { while (groupUf[x] != x) { groupUf[x] = groupUf[groupUf[x]]; x = groupUf[x]; } return x; }
static void ufJoin(int a, int b) { a = ufFind(a); b = ufFind(b); if (a != b) { if (a < b) groupUf[b] = a; else groupUf[a] = b; } }
static int cmpCodeIdx(const void* a, const void* b) {
    int x = *(const int*)a, y = *(const int*)b;
    if (groupKeyTmp[x] != groupKeyTmp[y]) return groupKeyTmp[x] < groupKeyTmp[y] ? -1 : 1;
    return x - y;
}
static int cmpOptionIdx(const void* a, const void* b) {
    int x = *(const int*)a, y = *(const int*)b;
    int rx = optionRank(games[x]), ry = optionRank(games[y]); if (rx != ry) return rx - ry;
    return x - y;   // mesma categoria: ordem do catálogo (fonte que veio primeiro)
}
static void ensureFastGroups() {
    if (groupCatGen == catGen) return;
    int n = nGames < LUME_GAME_CAP ? nGames : LUME_GAME_CAP;
    for (int i = 0; i < n; i++) { groupRep[i] = i; groupNext[i] = -1; groupCount[i] = 1; groupUf[i] = i; }
    // 1) mesmo código + mesmo console = mesmo jogo
    int m = 0;
    for (int i = 0; i < n; i++) {
        unsigned long long k = codeGroupEligible(i) ? gameCode(games[i]) : 0;
        groupKeyTmp[i] = k ? (k << 4) | (unsigned)(games[i].plat & 15) : 0;
        if (groupKeyTmp[i] && games[i].romDl) groupKeyTmp[i] ^= 1ull << 62;  // ROM só junta com ROM
        if (groupKeyTmp[i] && games[i].comp) groupKeyTmp[i] ^= 1ull << 63;   // 2.5.0: compactado nunca junta com o PKG do mesmo jogo
        groupHasCode[i] = groupKeyTmp[i] != 0;
        if (groupKeyTmp[i]) groupOrd[m++] = i;
    }
    qsort(groupOrd, m, sizeof(int), cmpCodeIdx);
    for (int k = 1; k < m; k++) if (groupKeyTmp[groupOrd[k]] == groupKeyTmp[groupOrd[k - 1]]) ufJoin(groupOrd[k], groupOrd[k - 1]);
    // 1b) ROM das listas: mesmo nome + mesmo console
    m = 0;
    for (int i = 0; i < n; i++) if (games[i].romDl && !games[i].avulso && (groupKeyTmp[i] = romNameKey(games[i])) != 0) groupOrd[m++] = i;
    qsort(groupOrd, m, sizeof(int), cmpCodeIdx);
    for (int k = 1; k < m; k++) if (groupKeyTmp[groupOrd[k]] == groupKeyTmp[groupOrd[k - 1]]) ufJoin(groupOrd[k], groupOrd[k - 1]);
    // 1c) juntados pela pessoa no Desktop (campo "group"), mesmo com nomes ou códigos diferentes
    m = 0;
    for (int i = 0; i < n; i++) if (!games[i].rom && !games[i].avulso && games[i].grupo) { groupKeyTmp[i] = games[i].grupo ^ (games[i].romDl ? 1ull << 62 : 0) ^ (games[i].comp ? 1ull << 63 : 0); groupOrd[m++] = i; }
    qsort(groupOrd, m, sizeof(int), cmpCodeIdx);
    for (int k = 1; k < m; k++) if (groupKeyTmp[groupOrd[k]] == groupKeyTmp[groupOrd[k - 1]]) ufJoin(groupOrd[k], groupOrd[k - 1]);
    // 2) regra antiga do Fast, só para quem NÃO tem código (variantes regionais pelo nome)
    for (int i = 0; i < n; i++) {
        if (!fastGroupEligible(i) || groupHasCode[i]) continue;
        for (int j = 0; j < i; j++) {
            if (!fastGroupEligible(j) || groupHasCode[j] || ufFind(j) != j) continue;
            if (sameFastGroupTitle(games[i].title, games[j].title)) { ufJoin(i, j); break; }
        }
    }
    // 3) monta as listas: representante = primeira opção na ordem (jogo base antes de patch/DLC)
    //    (ordena todos os itens pela raiz do grupo; dentro do grupo, pela ordem das opções)
    for (int i = 0; i < n; i++) { groupOrd[i] = i; groupKeyTmp[i] = (unsigned long long)ufFind(i); }
    qsort(groupOrd, n, sizeof(int), cmpCodeIdx);
    for (int a = 0; a < n;) {
        int b = a; while (b < n && groupKeyTmp[groupOrd[b]] == groupKeyTmp[groupOrd[a]]) b++;
        if (b - a > 1) {
            qsort(groupOrd + a, b - a, sizeof(int), cmpOptionIdx);
            int rep = groupOrd[a];
            for (int k = a; k < b; k++) { groupRep[groupOrd[k]] = rep; groupNext[groupOrd[k]] = k + 1 < b ? groupOrd[k + 1] : -1; }
            groupCount[rep] = b - a;
        }
        a = b;
    }
    groupCatGen = catGen;
}
// posição de g dentro do card (0 = primeira opção)
static int groupPos(int g) {
    if (g < 0 || g >= nGames) return 0;
    int p = 0; for (int x = groupRep[g]; x >= 0 && x != g; x = groupNext[x]) p++;
    return p;
}
static bool groupHas(int g, const char* type) {
    if (g < 0 || g >= nGames) return false;
    for (int x = groupRep[g]; x >= 0; x = groupNext[x]) if (games[x].genre && streq(games[x].genre, type)) return true;
    return false;
}
static bool inGroupedCard(int i) { return i >= 0 && i < nGames && groupCount[groupRep[i]] > 1; }
static int groupSize(int g) {
    ensureFastGroups();
    return g >= 0 && g < nGames ? groupCount[groupRep[g]] : 1;
}
static int modalGameIndex() {
    int r = modalRep >= 0 ? modalRep : (nVis ? vis[sel] : -1);
    if (r < 0 || r >= nGames) return r;
    r = groupRep[r]; int g = r;
    for (int i = 0; i < modalOpt && g >= 0; i++) g = groupNext[g];
    return g >= 0 ? g : r;
}
// homebrew que já está no PS4 (baixado ou instalado) aparece em Games
// (ROM baixada não entra aqui: ela aparece como jogo da biblioteca, depois que o app relê as pastas)
// 2.3.7: marcado uma vez por mudança na fila (antes, cada pergunta percorria a fila inteira, e o topo
// perguntava isso para todos os itens do catálogo a cada quadro).
static unsigned char ownedF[LUME_GAME_CAP]; static unsigned ownedQGen = 0, ownedCatGen = 0, ownedRomGen = 0;
static void ensureOwned() {
    if (ownedQGen == queueGen && ownedCatGen == catGen && ownedRomGen == romGen) return;
    for (int i = 0; i < nGames && i < LUME_GAME_CAP; i++) ownedF[i] = 0;
    for (int q = 0; q < nQueue; q++) {
        int g = queue[q].game; if (g < 0 || g >= nGames || g >= LUME_GAME_CAP || games[g].romDl) continue;
        if (queueFind(g) != q) continue;   // como antes: vale o primeiro registro do item na fila
        if (queue[q].state == LUME_DL_DONE || queue[q].state == LUME_DL_INSTALLED || queue[q].onDisk) ownedF[g] = 1;
    }
    ownedQGen = queueGen; ownedCatGen = catGen; ownedRomGen = romGen;
}
static bool ownedItem(int i) {
    if (i < 0 || i >= LUME_GAME_CAP || games[i].romDl) return false;
    ensureOwned();
    return ownedF[i] != 0;
}
static bool inTab(int i) {
    if (tab == TAB_LIB) return games[i].rom && games[i].sys == libSys;
    if (tab == TAB_ROMS) return games[i].romDl && !games[i].avulso;
    if (tab == TAB_JOGOS) return games[i].rom || ownedItem(i);
    return !games[i].rom && !games[i].avulso;   // Loja do PS4
}
// Loja: seletor de console, separado dos chips de tipo (Todos, ROMs, PKG, Homebrew, Emuladores). Os dois
// filtros se somam. consF[0] = todos os consoles; os outros são plataformas (PS4, PS1, Super Nintendo...),
// sem repetir o nome (PS1 em PKG e PS1 em ROM são o mesmo "PlayStation").
static int consF[PL_COUNT + 1] = {-1}; static int NCONS = 1, consSel = 0; static uint64_t consMask = 0;
// As ROMs da Loja nunca mostram a lista inteira: há sempre um console escolhido.
static bool romConsoleFilter() {
    return tab == TAB_HOME && filterSel > 0 && filt[filterSel] == FILT_ROM;
}
static int loadedSys = -1;          // console cujos jogos estão no catálogo agora (biblioteca sob demanda)
static int sourceOfUrl(const char* url) {
    if (!url) return 3;
    const char* h = url;
    while (*h && !(h[0] == ':' && h[1] == '/' && h[2] == '/')) h++;
    if (!*h) return 3;
    h += 3; const char* e = h;
    while (*e && *e != '/' && *e != ':' && *e != '?' && *e != '#') e++;
    const char* domain = "archive.org"; int len = (int)(e - h);
    if (len < 11) return 3;
    const char* tail = e - 11;
    for (int i = 0; i < 11; i++) { char c = tail[i]; if (c >= 'A' && c <= 'Z') c += 'a' - 'A'; if (c != domain[i]) return 3; }
    return tail == h || tail[-1] == '.' ? 1 : 3;
}
// 2.4.0: Loja em 3 seções fixas (filt[1] Jogos, filt[2] Homebrew e emuladores, filt[3] ROMs; sem "Home").
// Embaixo delas, a fileira "Console" fica sempre à mostra: em Jogos, Todos/PS4/PS5/PS3/PS2/PS1/PSP (PS5 ainda
// sem itens: a lista definitiva vem depois, como no desktop); em ROMs, os consoles das listas, um por vez;
// em Homebrew e emuladores não há filtro de console.
// 2.6.9: a Loja do PS4 fica só com Jogos (sem filtro de console: aparecem todos) e ROMs (com a fileira de consoles).
// Compactados e Homebrew e emuladores saíram; os números deles ficam fora do alcance de storeSec().
enum { SEC_GAMES = 1, SEC_ROMS = 2, SEC_COMP = 3, SEC_HBEMU = 4 };
static int storeSec() { return tab == TAB_HOME && filterSel >= SEC_GAMES && filterSel <= SEC_ROMS ? filterSel : SEC_GAMES; }
#define NJOGO 7
static const char* JOGO_NAME[NJOGO] = {"Todos", "PS4", "PS5", "PS3", "PS2", "PS1", "PSP"};
static const int JOGO_PL[NJOGO] = {-1, PL_PS4, -2, PL_PS3, PL_PS2, PL_PS1, PL_PSP};   // -2 = PS5 (nenhum item ainda)
static int jogoSel = 0;
// Tipo (painel Filtros da Loja do PS4): separa jogo, patch, DLC e demo; em Homebrew, os emuladores e os temas.
static int tipoSel = 0;
static const char* const TIPO_JOGO[] = {"Todos", "Jogos base", "Patches", "DLC", "Demos", "Sem tipo"}; static const int TIPO_JOGO_F[] = {0, FILT_BASE, FILT_PATCH, FILT_DLC, FILT_DEMO, FILT_UNKNOWN};
static const char* const TIPO_HB[] = {"Todos", "Homebrew", "Emuladores", "Temas"}; static const int TIPO_HB_F[] = {0, PL_HB, PL_EMU, FILT_THEMES};
static int tipoN() { return 0; }   // 2.6.9: sem filtro de tipo na Loja (Jogos mostra tudo)
static const char* const* tipoNomes() { return storeSec() == SEC_GAMES ? TIPO_JOGO : TIPO_HB; }
static bool tipoPassa(const Game& g) {
    int n = tipoN(); if (!n || tipoSel <= 0 || tipoSel >= n) return true; int f = n == 6 ? TIPO_JOGO_F[tipoSel] : TIPO_HB_F[tipoSel];
    return filtMatch(f, g) && !(f == PL_HB && filtMatch(FILT_THEMES, g));   // os temas têm o tipo deles
}
static int storeChipCount() {
    if (tab != TAB_HOME) return 0;
    int s = storeSec(); if (s == SEC_ROMS) return NCONS > 1 ? NCONS - 1 : 0; return 0;   // 2.6.9: Jogos sem fileira de consoles
}
static const char* storeChipName(int i) {
    if (storeSec() == SEC_GAMES) return i >= 0 && i < NJOGO ? JOGO_NAME[i] : "";
    return i >= 0 && i + 1 < NCONS ? PL_NAME[consF[i + 1]] : "";
}
static int storeChipSel() { return storeSec() == SEC_GAMES ? jogoSel : (consSel > 0 ? consSel - 1 : 0); }
static int consIndexForPlat(int p) { for (int k = 1; k < NCONS; k++) if (consF[k] == p) return k; return -1; }
static bool consMatch(const Game& g) {
    if (tab == TAB_HOME && storeSec() == SEC_GAMES) return true;   // 2.6.9: Jogos mostra todos os consoles
    if (!romConsoleFilter()) return true;
    if (NCONS <= 1) return true;
    if (!consMask) return false;
    int k = consIndexForPlat(g.plat); return k > 0 && (consMask & (1ull << (k - 1))) != 0;
}
static void rebuildConsoleSel() {
    if (!romConsoleFilter()) return; // a escolha fica guardada para quando voltar
    const char* cur = consSel > 0 && consSel < NCONS ? PL_NAME[consF[consSel]] : 0;
    int count[PL_COUNT] = {0};
    for (int i = 0; i < nGames; i++) if (inTab(i) && (filterSel == 0 || filtMatch(filt[filterSel], games[i]))) count[games[i].plat]++;
    NCONS = 1; consF[0] = -1;
    auto add = [&](int p) {
        if (p == PL_HB || p == PL_EMU || !count[p]) return;
        for (int k = 1; k < NCONS; k++) if (streq(PL_NAME[consF[k]], PL_NAME[p])) return;
        consF[NCONS++] = p;
    };
    const int first[] = {PL_PS4, PL_PS3, PL_PS2, PL_PS1, PL_PSP};
    for (int p : first) add(p);
    for (int s = 0; s < nSys; s++) add(SYS_PL[s]);
    for (int p = 0; p < PL_COUNT; p++) add(p);
    consSel = 0; if (cur) for (int k = 1; k < NCONS; k++) if (streq(PL_NAME[consF[k]], cur)) consSel = k;
    if (NCONS <= 1) { consMask = 0; consSel = 0; }
    else {
        uint64_t valid = NCONS >= 64 ? ~0ull : ((1ull << (NCONS - 1)) - 1ull);
        consMask &= valid;
        if (romConsoleFilter()) {
            // ROMs usam sempre um único console. Se a seleção anterior não
            // existe mais, escolhe o primeiro console disponível.
            if (consSel <= 0 || consSel >= NCONS) consSel = 1;
            consMask = 1ull << (consSel - 1);
        }
    }
}
// Um item entra na grade atual? (aba, origem, seção, console e busca)
static bool visPasses(int i, bool homeAll) {
    if (!inTab(i)) return false;
    if (homeAll && games[i].romDl) return false;
    if (filterSel != 0 && !filtMatch(filt[filterSel], games[i])) return false;
    if (!consMatch(games[i]) || !tipoPassa(games[i])) return false;
    if (searchQ[0] && !searchMatch(games[i].title, searchQ)) return false;
    return true;
}
static unsigned groupShown[LUME_GAME_CAP], visStamp = 0;
static void rebuildVisible(bool keepSel) {
    int cur = (keepSel && sel < nVis) ? vis[sel] : -1;
    ensureFastGroups();
    rebuildConsoleSel();
    nVis = 0; visStamp++;
    // Loja > Home: tudo menos os itens de listas de ROMs (eles têm a seção ROMs, com um console por vez)
    bool homeAll = tab == TAB_HOME && filterSel == 0;
    for (int i = 0; i < nGames && nVis < LUME_GAME_CAP; i++) {
        int pick = i;
        if (inGroupedCard(i)) {
            // 2.4.2: um card por jogo (código). O card usa a primeira opção do grupo
            // (jogo base antes de patch/DLC) que passa nos filtros atuais; assim
            // filtrar por "DLC" ou por uma fonte não some com o jogo.
            int rep = groupRep[i];
            if (groupShown[rep] == visStamp) continue;
            groupShown[rep] = visStamp;
            pick = -1;
            for (int x = rep; x >= 0; x = groupNext[x]) if (visPasses(x, homeAll)) { pick = x; break; }
            if (pick < 0) continue;
            // ROM: se uma das opções já foi baixada, o card é ela (Triângulo joga em vez de baixar outra)
            if (games[pick].romDl) for (int x = rep; x >= 0; x = groupNext[x]) { int q = queueFind(x); if (q >= 0 && queue[q].state == LUME_DL_DONE && visPasses(x, homeAll)) { pick = x; break; } }
        } else if (!visPasses(i, homeAll)) continue;
        visLetter[nVis] = (unsigned char)titleLetter(games[pick].title);
        vis[nVis++] = pick;
    }
    sortVis(nVis);
    for (int l = 0; l < 27; l++) letterFirst[l] = -1;
    for (int i = 0; i < nVis; i++) if (letterFirst[visLetter[i]] < 0) letterFirst[visLetter[i]] = i;
    sel = 0; if (cur >= 0) for (int i = 0; i < nVis; i++) if (vis[i] == cur || (games[cur].romDl && games[vis[i]].romDl && groupRep[vis[i]] == groupRep[cur])) sel = i;
    scrollRow = 0; int row = sel / COLS; if (row >= ROWS) scrollRow = row - ROWS + 1;
}
// L2/R2: pula para o começo da letra anterior/seguinte que tem itens (dá a volta no fim). Fora de A–Z/Z–A,
// volta para A–Z primeiro (a barra só faz sentido em ordem alfabética).
static void jumpLetter(int dir) {
    if (!nVis) return;
    if (sortMode > 1) { sortMode = 0; rebuildVisible(true); toast("Ordenado de A a Z"); }
    int cur = visLetter[sel], start = sel; while (start > 0 && visLetter[start - 1] == cur) start--;
    int to;
    if (dir > 0) { to = sel; while (to < nVis && visLetter[to] == cur) to++; if (to >= nVis) to = 0; }
    else if (start > 0) { to = start - 1; int pl = visLetter[to]; while (to > 0 && visLetter[to - 1] == pl) to--; }
    else { to = nVis - 1; int pl = visLetter[to]; while (to > 0 && visLetter[to - 1] == pl) to--; }
    sel = to; zone = Z_GRID;
    int maxRow = imax(0, (nVis + COLS - 1) / COLS - ROWS); scrollRow = imin(sel / COLS, maxRow);
    letterFlash = visLetter[sel]; letterFlashMs = 650; dirty = true;
}
#include "lume_pecas.h"
// ---------------------------------------------------------------- Comunidade (salas do Lume Desktop)
// Os dados chegam prontos de lume_comunidade.cpp (rede numa thread) por lume_comm_ui_*; aqui só desenho e controle.
// commEst: 0 sem conta, 1 carregando, 2 pronto, 3 falta aceitar as regras, 4 sem permissão (banido/silenciado).
enum { COMM_SALAS = 40, COMM_MSGS = 150, COMM_REGRAS = 10 };
struct CommSala { char nome[64], tema[160]; int aqui, total; };
struct CommMsg { char nick[48], texto[520], quando[24]; int minha; };
static CommSala commSalas[COMM_SALAS]; static int nCommSalas;
static CommMsg commMsgs[COMM_MSGS]; static int nCommMsgs;
static char commRegras[COMM_REGRAS][300]; static int nCommRegras;
static int commEst = 1; static char commAviso[200];
static int commSel = 0, commAberta = -1, commRolagem = 0;   // sala com foco, sala aberta, mensagens acima do fim
static char commTexto[512], commEnviar[512];                 // escrevendo / já mandado (o app lê)
static bool kbChat = false;                                  // teclado escrevendo mensagem (não busca)
static void commDigitar(char c); static void commApagar(); static void commMandar();   // (abaixo, com a tela)
static void scpy(char* d, int n, const char* s) { int k = 0; if (s) while (s[k] && k < n - 1) { d[k] = s[k]; k++; } d[k] = 0; }
// ---------------------------------------------------------------- teclado de busca (Quadrado)
// O teclado do sistema fechava na primeira letra; este é desenhado pelo Lume e filtra a grade a cada tecla.
static const char* const KB_ROWS[4] = {"1234567890", "QWERTYUIOP", "ASDFGHJKL-", "ZXCVBNM&'."};
static const char* const KB_ROWS_CHAT[4] = {"1234567890", "QWERTYUIOP", "ASDFGHJKL.", "ZXCVBNM,?!"};   // mensagem da Comunidade
static const char* const* kbRows() { return kbChat ? KB_ROWS_CHAT : KB_ROWS; }
static const char* const KB_SPECIAL[4] = {"Espa\xC3\xA7o", "Apagar", "Limpar", "Pronto"};
static const int KB_SPAN[5] = {0, 4, 6, 8, 10};   // colunas de cada tecla da última fileira
static int kbSpecialOf(int col) { int k = 0; while (k < 3 && col >= KB_SPAN[k + 1]) k++; return k; }
static const int KB_KW = 84, KB_KH = 56, KB_G = 8, KB_PAD = 28;
static const int KB_W = 10 * KB_KW + 9 * KB_G + 2 * KB_PAD, KB_H = KB_PAD + 60 + 18 + 5 * KB_KH + 4 * KB_G + KB_PAD;
static void searchLive() { rebuildVisible(false); sel = 0; scrollRow = 0; dirty = true; }
static void openKeyboard() {
    kbChat = false; kbOn = true; kbRow = 1; kbCol = 0; modal = false; actMenu = false;
    int n = 0; while (searchQ[n] && n < 127) { kbBefore[n] = searchQ[n]; n++; } kbBefore[n] = 0;
    dirty = true;
}
static void closeKeyboard() {
    kbOn = false;
    if (kbChat) { kbChat = false; dirty = true; return; }   // Comunidade: o texto fica guardado para depois
    zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel;
    if (searchQ[0]) { SB t; t.clear(); t.i(nVis).s(nVis == 1 ? " resultado para " : " resultados para ").s(searchQ); toast(t.b); }
    dirty = true;
}
static void kbType(char c) {
    if (kbChat) { commDigitar(c); return; }
    int n = slen(searchQ); if (n >= 120) return;
    if (c == ' ' && (n == 0 || searchQ[n - 1] == ' ')) return;
    searchQ[n] = c; searchQ[n + 1] = 0; searchLive();
}
static void kbBack() {
    if (kbChat) { commApagar(); return; }
    int n = slen(searchQ); if (!n) return;
    n--; while (n > 0 && (searchQ[n] & 0xC0) == 0x80) n--;   // apaga o caractere inteiro (UTF-8)
    searchQ[n] = 0; searchLive();
}
static void kbPress(int b) {
    if (kbChat && b == LB_OPTIONS) { commMandar(); return; }
    if (b == LB_CIRCLE || b == LB_OPTIONS) { closeKeyboard(); return; }
    if (b == LB_SQUARE) { kbBack(); return; }
    if (b == LB_TRIANGLE) { kbType(' '); return; }
    if (b == LB_UP) { if (kbRow > 0) kbRow--; return; }
    if (b == LB_DOWN) { if (kbRow < 4) kbRow++; return; }
    if (b == LB_LEFT) { if (kbRow == 4) { int k = kbSpecialOf(kbCol); kbCol = KB_SPAN[k > 0 ? k - 1 : 3]; } else kbCol = (kbCol + 9) % 10; return; }
    if (b == LB_RIGHT) { if (kbRow == 4) { int k = kbSpecialOf(kbCol); kbCol = KB_SPAN[k < 3 ? k + 1 : 0]; } else kbCol = (kbCol + 1) % 10; return; }
    if (b == LB_CROSS) {
        if (kbRow < 4) { kbType(kbRows()[kbRow][kbCol]); return; }
        switch (kbSpecialOf(kbCol)) {
            case 0: kbType(' '); break;
            case 1: kbBack(); break;
            case 2: if (kbChat) { commTexto[0] = 0; dirty = true; } else { searchQ[0] = 0; searchLive(); } break;
            default: if (kbChat) commMandar(); else closeKeyboard(); break;
        }
    }
}

// ---------------------------------------------------------------- Comunidade: tela
static void commDigitar(char c) {
    int n = slen(commTexto); if (n >= 480) return;
    if (c == ' ' && (n == 0 || commTexto[n - 1] == ' ')) return;
    // letra minúscula, exceto no começo e depois de . ? ! (o teclado só tem maiúsculas)
    bool maiuscula = n == 0;
    { int k = n - 1; while (k >= 0 && commTexto[k] == ' ') k--; if (k >= 0 && (commTexto[k] == '.' || commTexto[k] == '?' || commTexto[k] == '!') && k < n - 1) maiuscula = true; }
    if (c >= 'A' && c <= 'Z' && !maiuscula) c = (char)(c + 32);
    commTexto[n] = c; commTexto[n + 1] = 0; dirty = true;
}
static void commApagar() {
    int n = slen(commTexto); if (!n) return;
    n--; while (n > 0 && (commTexto[n] & 0xC0) == 0x80) n--;
    commTexto[n] = 0; dirty = true;
}
static void commMandar() {
    kbOn = false; kbChat = false; dirty = true;
    int n = slen(commTexto); while (n > 0 && commTexto[n - 1] == ' ') commTexto[--n] = 0;
    if (!n) { toast("Mensagem vazia: nada foi enviado"); return; }
    if (commAberta < 0) { toast("Abra uma sala para mandar mensagem"); return; }
    scpy(commEnviar, sizeof commEnviar, commTexto); commTexto[0] = 0; commRolagem = 0;
    pushAction(LUME_ACT_COMM, 1); toast("Enviando\xE2\x80\xA6");
}
static void commPress(int b) {
    if (commEst == 0) { if (b == LB_CROSS) pushAction(LUME_ACT_CLOUD, 0); return; }          // entrar na Conta Lume
    if (commEst == 3) { if (b == LB_CROSS) { pushAction(LUME_ACT_COMM, 2); toast("Aceitando as regras\xE2\x80\xA6"); } return; }
    if (b == LB_SQUARE) { pushAction(LUME_ACT_COMM, 3); toast("Atualizando a Comunidade\xE2\x80\xA6"); return; }
    if (commAberta < 0) {   // lista de salas
        if (b == LB_UP && commSel > 0) commSel--;
        else if (b == LB_DOWN && commSel < nCommSalas - 1) commSel++;
        else if (b == LB_CROSS && nCommSalas) { commAberta = commSel; commRolagem = 0; nCommMsgs = 0; pushAction(LUME_ACT_COMM, 0); }
        dirty = true; return;
    }
    if (b == LB_CIRCLE) { commAberta = -1; commRolagem = 0; dirty = true; return; }
    if (b == LB_UP && commRolagem < nCommMsgs - 1) commRolagem++;
    else if (b == LB_DOWN && commRolagem > 0) commRolagem--;
    else if (b == LB_TRIANGLE || b == LB_CROSS) { kbChat = true; kbOn = true; kbRow = 1; kbCol = 0; }
    dirty = true;
}
#ifdef LUME_LINUX
// ---------------------------------------------------------------- Wi-Fi (Configurações > Wi-Fi)
// As redes vêm prontas do app (linux/app/compat/lume_wifi.cpp); aqui só a lista, o teclado da senha e o controle.
enum { WIFI_MAX = 40, WIFI_SENHA = 64 };
struct WifiRede { char id[200], nome[100]; int forca, senha, salva, ligada; };
static WifiRede wifiRedes[WIFI_MAX]; static int nWifi = 0;
static bool wifiOn = false, wifiTeclado = false, wifiOcupado = false;
static int wifiSel = 0, wifiPag = 0, wifiRow = 1, wifiCol = 0;
static char wifiAviso[200] = "", wifiSenha[WIFI_SENHA + 1] = "", wifiId[200] = "", wifiNome[100] = "";
static const char* const WIFI_TECLAS[3][4] = {
    {"1234567890", "qwertyuiop", "asdfghjkl-", "zxcvbnm_.@"},
    {"1234567890", "QWERTYUIOP", "ASDFGHJKL-", "ZXCVBNM_.@"},
    {"1234567890", "!\"#$%&'()*", "+,/:;<=>?[", "\\]^`{|}~-_"}};
static const char* wifiEspecial(int k) { return k == 0 ? (wifiPag == 1 ? "abc" : "ABC") : k == 1 ? (wifiPag == 2 ? "abc" : "#+=") : k == 2 ? "Espaço" : k == 3 ? "Apagar" : "Conectar"; }
static void wifiAbrir() { wifiOn = true; wifiTeclado = false; wifiSel = 0; nWifi = 0; wifiOcupado = true; scpy(wifiAviso, sizeof wifiAviso, "Procurando redes…"); pushAction(LUME_ACT_WIFI, 0); }
static void wifiConectar() {
    if (wifiTeclado && slen(wifiSenha) < 8) { toast("A senha do Wi-Fi tem pelo menos 8 caracteres"); return; }
    wifiTeclado = false; wifiOcupado = true;
    SB t; t.clear(); t.s("Conectando em ").s(wifiNome).s("…"); scpy(wifiAviso, sizeof wifiAviso, t.b);
    pushAction(LUME_ACT_WIFI, 1);
}
static void wifiTecla(char c) { int n = slen(wifiSenha); if (n < WIFI_SENHA - 1) { wifiSenha[n] = c; wifiSenha[n + 1] = 0; } }
static void wifiPress(int b) {
    if (wifiTeclado) {
        if (b == LB_CIRCLE) { wifiTeclado = false; wifiSenha[0] = 0; }
        else if (b == LB_OPTIONS) wifiConectar();
        else if (b == LB_SQUARE) { int n = slen(wifiSenha); if (n) wifiSenha[n - 1] = 0; }
        else if (b == LB_L1 || b == LB_TRIANGLE) wifiPag = wifiPag == 1 ? 0 : 1;
        else if (b == LB_R1) wifiPag = wifiPag == 2 ? 0 : 2;
        else if (b == LB_UP) { if (wifiRow > 0) wifiRow--; }
        else if (b == LB_DOWN) { if (wifiRow < 4) wifiRow++; }
        else if (b == LB_LEFT) wifiCol = wifiRow == 4 ? (wifiCol / 2 + 4) % 5 * 2 : (wifiCol + 9) % 10;
        else if (b == LB_RIGHT) wifiCol = wifiRow == 4 ? (wifiCol / 2 + 1) % 5 * 2 : (wifiCol + 1) % 10;
        else if (b == LB_CROSS) {
            if (wifiRow < 4) { wifiTecla(WIFI_TECLAS[wifiPag][wifiRow][wifiCol]); return; }
            switch (wifiCol / 2) {
                case 0: wifiPag = wifiPag == 1 ? 0 : 1; break;
                case 1: wifiPag = wifiPag == 2 ? 0 : 2; break;
                case 2: wifiTecla(' '); break;
                case 3: { int n = slen(wifiSenha); if (n) wifiSenha[n - 1] = 0; } break;
                default: wifiConectar();
            }
        }
        return;
    }
    if (b == LB_CIRCLE) { wifiOn = false; pushAction(LUME_ACT_WIFI, 3); return; }
    if (b == LB_UP) { if (wifiSel > 0) wifiSel--; return; }
    if (b == LB_DOWN) { if (wifiSel < nWifi - 1) wifiSel++; return; }
    if (wifiOcupado) return;   // procurando ou conectando: espera o resultado
    if (b == LB_SQUARE) { wifiOcupado = true; scpy(wifiAviso, sizeof wifiAviso, "Procurando redes…"); pushAction(LUME_ACT_WIFI, 0); return; }
    if (!nWifi) return;
    const WifiRede& r = wifiRedes[wifiSel];
    if (b != LB_CROSS && b != LB_TRIANGLE) return;
    scpy(wifiId, sizeof wifiId, r.id); scpy(wifiNome, sizeof wifiNome, r.nome); wifiSenha[0] = 0;
    if (b == LB_TRIANGLE) { if (r.salva) { wifiOcupado = true; scpy(wifiAviso, sizeof wifiAviso, "Esquecendo a rede…"); pushAction(LUME_ACT_WIFI, 2); } return; }
    if (r.ligada) { toast("Já conectado nesta rede"); return; }
    if (r.senha == 2) { toast("Esta rede pede usuário ou usa proteção antiga: não dá para usar aqui"); return; }
    if (r.senha && !r.salva) { wifiTeclado = true; wifiPag = 0; wifiRow = 1; wifiCol = 0; return; }
    wifiConectar();
}
// ---------------------------------------------------------------- Controles sem fio (Configurações > Controles sem fio)
// Quem procura e pareia é o app (linux/app/compat/lume_controles.cpp). Abrir a janela já começa a procurar.
enum { CTL_MAX = 16 };
struct Controle { char id[20], nome[64]; int ligado, bateria; };
static Controle ctls[CTL_MAX]; static int nCtl = 0, ctlSel = 0;
static bool ctlOn = false, ctlOcupado = false;
static char ctlAviso[160] = "", ctlId[20] = "";
static void ctlProcurar() { ctlOcupado = true; scpy(ctlAviso, sizeof ctlAviso, "Procurando controles…"); pushAction(LUME_ACT_CONTROLES, 0); }
static void ctlAbrir() { ctlOn = true; ctlSel = 0; if (!ctlOcupado) ctlProcurar(); }   // fechou no meio da procura: ela continua
static void ctlPress(int b) {
    if (b == LB_CIRCLE) { ctlOn = false; pushAction(LUME_ACT_CONTROLES, 2); }
    else if (b == LB_UP) { if (ctlSel > 0) ctlSel--; }
    else if (b == LB_DOWN) { if (ctlSel < nCtl - 1) ctlSel++; }
    else if (ctlOcupado) return;
    else if (b == LB_CROSS) ctlProcurar();
    else if (b == LB_TRIANGLE && ctlSel < nCtl) {
        if (ctls[ctlSel].ligado) { toast("Desligue o controle antes de esquecer"); return; }   // pode ser o que está na mão da pessoa
        scpy(ctlId, sizeof ctlId, ctls[ctlSel].id); ctlOcupado = true; scpy(ctlAviso, sizeof ctlAviso, "Esquecendo o controle…"); pushAction(LUME_ACT_CONTROLES, 1);
    }
}
// ---------------------------------------------------------------- Reiniciar ou desligar. Começa em Cancelar: Cruz sem ler não desliga.
static bool enOn = false; static int enSel = 2;
static void enPress(int b) {
    if (b == LB_UP) { if (enSel > 0) enSel--; }
    else if (b == LB_DOWN) { if (enSel < 2) enSel++; }
    else if (b == LB_CIRCLE || (b == LB_CROSS && enSel == 2)) enOn = false;
    else if (b == LB_CROSS) { enOn = false; toast(enSel ? "Desligando o Bartop…" : "Reiniciando o Bartop…"); pushAction(LUME_ACT_ENERGIA, enSel); }
}
#endif
#include "lume_estado.h"
static int voltaPara = -1; static bool esperava = false;     // onde o foco estava antes de ler as pastas de novo
#include "lume_telas.h"
#include "lume_tv.h"          // Bartop: aba TV (streaming, espelhamento e Spotify)
#include "lume_iptv_tela.h"   // Bartop: aba TV ao vivo (listas de canais M3U)
#ifdef LUME_LINUX
#include "../../linux/app/compat/lume_spotify.h"   // Bartop (caminho inteiro: os testes compilam o lume_core sem a pasta compat): teclas e tamanhos do painel do Spotify
#endif
#include "lume_janelas.h"
#include "lume_menu_jogo.h"

// ---------------------------------------------------------------- catálogo: utilidades
static const int GAME_CAP = LUME_GAME_CAP;   // catálogo (PKG + listas de ROMs) + biblioteca (2.5.0: era 16384)
static const int LIB_RESERVE = 2048; // as listas param antes, para sobrar lugar para os jogos da biblioteca

// Fileira de consoles de cada aba, na mesma ordem do desktop: do console com mais jogos para o com menos (empate: nome).
static void filtraConsoles(const int* quantos) {
    int tem[LUME_SYS_MAX], ordem[LUME_SYS_MAX]; const char* nomes[LUME_SYS_MAX];
    for (int s = 0; s < nSys; s++) { tem[s] = SYS_CORE[s] != nullptr; nomes[s] = PL_NAME[SYS_PL[s]]; }
    int k = lume_ordem_consoles(quantos, nomes, tem, nSys, ordem); for (int i = 0; i < k; i++) filt[NFILTER++] = SYS_PL[ordem[i]];
}
static void rebuildFilters() {
    int count[PL_COUNT] = {0}, q[LUME_SYS_MAX];
    for (int i = 0; i < nGames; i++) if (inTab(i)) count[games[i].plat]++;
    NFILTER = 1; filt[0] = -1;
    if (tab == TAB_HOME) { // Loja do PS4: as 4 seções fixas
        filt[SEC_GAMES] = FILT_GAMES; filt[SEC_ROMS] = FILT_ROM; NFILTER = 3; jogoSel = 0; tipoSel = 0;
        if (filterSel < SEC_GAMES || filterSel > SEC_ROMS) filterSel = SEC_GAMES;
        return;
    }
    if (tab == TAB_ROMS) { // Loja do Bartop: um console por vez; filt[0] só existe para o código comum
        for (int s = 0; s < nSys; s++) q[s] = lojaCount[s] = count[SYS_PL[s]];
        filtraConsoles(q); if (NFILTER <= 1) { filterSel = 0; return; }
        if (filterSel < 1 || filterSel >= NFILTER) filterSel = 1;
        for (int i = 1; i < NFILTER; i++) if (romPlat >= 0 && filt[i] == romPlat) { filterSel = i; break; }
        return;
    }
    // Jogos e Emuladores: pela quantidade de cada console, não pelos itens carregados (sob demanda, nem todos estão na memória)
    for (int s = 0; s < nSys; s++) q[s] = sysCount[s];
    if (tab == TAB_LIB) { filtraConsoles(q); filterSel = NFILTER > 1 ? 1 : 0; for (int i = 1; i < NFILTER; i++) if (filt[i] == SYS_PL[libSys]) filterSel = i; return; }
    if (tab != TAB_JOGOS) return;
    filt[NFILTER++] = FILT_FAV; bool loja = false; for (int p = 0; p < PL_RETRO0; p++) loja |= count[p] > 0; if (loja) filt[NFILTER++] = FILT_NOPS4;
    filtraConsoles(q); const int extra[] = {PL_HB, PL_EMU, PL_PS4, PL_PS3, PL_PS2, PL_PS1, PL_PSP}; for (int p : extra) if (count[p]) filt[NFILTER++] = p;
    filterSel = 0; for (int i = 1; i < NFILTER; i++) if (filt[i] == jogoFiltro) filterSel = i;
}

// Lista de consoles da aba Emuladores (com jogos; e os vazios se a configuração mandar).
static void rebuildCons() {
    int antes = nCon && conSel < nCon ? conList[conSel] : -1;
    for (int s = 0; s < nSys; s++) sysCount[s] = libLazy ? sysTotal[s] : 0; // sob demanda: a contagem vem do app
    if (!libLazy) for (int i = 0; i < nGames; i++) if (games[i].rom && games[i].sys >= 0 && games[i].sys < nSys) sysCount[games[i].sys]++;
    bool showEmpty = settingVal("emu_empty") != 0; nCon = 0;
    for (int s = 0; s < nSys; s++) if ((sysCount[s] || showEmpty) && SYS_CORE[s]) conList[nCon++] = s; // sem core: console desligado
    for (int k = 0; k < nCon; k++) if (conList[k] == antes) conSel = k;      // o foco segue o console, não a posição
    if (conSel >= nCon) conSel = nCon ? nCon - 1 : 0;
    if (libLevel == 1 && !sysCount[libSys]) libLevel = 0;
}
static int sysOfPlat(int p) { for (int s = 0; s < nSys; s++) if (SYS_PL[s] == p) return s; return 0; }
// Abre os jogos de um console. Sob demanda, o app lê a pasta e avisa com lume_console_loaded.
static void openConsole(int s) {
    libSys = s; libLevel = 1; sel = 0; scrollRow = 0; searchQ[0] = 0; chipPrim = 0; trocouAba = true; rebuildFilters(); rebuildVisible(false); zone = nVis ? Z_GRID : Z_FILTER; rowSel = chipSel(); secFocus = 0; pedeJogos(); dirty = true;
}
static void closeConsole() {
    libLevel = 0; modal = false; zone = Z_GRID; searchQ[0] = 0; trocouAba = true; rebuildCons();
    for (int k = 0; k < nCon; k++) if (conList[k] == libSys) conSel = k;
    nVis = 0; dirty = true;
}

// Nome estável do arquivo de capa no cache: hash FNV-1a da URL.
static void coverKey(const char* url, char out[24]) {
    u32 h = 2166136261u; for (const u8* p = (const u8*)url; p && *p; p++) { h ^= *p; h *= 16777619u; }
    const char* hx = "0123456789abcdef"; int n = 0; out[n++] = 'c'; out[n++] = '_';
    for (int s = 28; s >= 0; s -= 4) out[n++] = hx[(h >> s) & 15];
    out[n++] = '.'; out[n++] = 'i'; out[n++] = 'm'; out[n++] = 'g'; out[n] = 0;
}

static char* sdup(const char* s, int n = -1) { if (!s) s = ""; if (n < 0) n = slen(s); char* d = (char*)lume_alloc(n + 1); mcpy(d, s, n); d[n] = 0; return d; }

// Capa 3:4 em qualquer tamanho. Imagem quadrada ou larga (ícone de homebrew) vira um pôster: fundo com as cores do ícone,
// desfocado e escuro, e o ícone inteiro no centro. Não usa nada da interface: a thread de capas do app também chama.
static bool posteriza(const u32* src, int sw, int sh, u32* out, int pw, int ph) {
    float a = (float)sw / sh; if (a < .9f) { reamostra(src, sw, sh, out, pw, ph, true); return true; }
    u32 tiny[9 * 12]; reamostra(src, sw, sh, tiny, 9, 12, true);
    for (int y = 0; y < ph; y++) {
        float fy = (y + .5f) * 12 / (float)ph - .5f; int y0 = iclamp((int)fy, 0, 11), y1 = imin(y0 + 1, 11); float ty = fclamp(fy - y0, 0, 1), v = .42f - .18f * y / (float)ph;   // escurece para baixo
        for (int x = 0; x < pw; x++) {
            float fx = (x + .5f) * 9 / (float)pw - .5f; int x0 = iclamp((int)fx, 0, 8), x1 = imin(x0 + 1, 8); float tx = fclamp(fx - x0, 0, 1); u32 r = 0xFF000000u;
            u32 c00 = tiny[y0 * 9 + x0], c01 = tiny[y0 * 9 + x1], c10 = tiny[y1 * 9 + x0], c11 = tiny[y1 * 9 + x1];
            for (int sh2 = 0; sh2 <= 16; sh2 += 8) { float t0 = ((c00 >> sh2) & 255) * (1 - tx) + ((c01 >> sh2) & 255) * tx, t1 = ((c10 >> sh2) & 255) * (1 - tx) + ((c11 >> sh2) & 255) * tx; r |= (u32)((t0 * (1 - ty) + t1 * ty) * v + 8) << sh2; }
            out[y * pw + x] = r;
        }
    }
    int iw = pw * 5 / 6, ih = (int)(iw / a + .5f); if (ih > ph * 3 / 4) { ih = ph * 3 / 4; iw = (int)(ih * a + .5f); } if (iw < 1 || ih < 1) return true;
    u32* ic = (u32*)lume_alloc((size_t)iw * ih * 4); if (!ic) return false; reamostra(src, sw, sh, ic, iw, ih, true);
    int ix = (pw - iw) / 2, iy = (ph - ih) / 2; float r = pw * .09f;
    for (int y = 0; y < ih; y++) for (int x = 0; x < iw; x++) {
        float dx = x + .5f < r ? r - x - .5f : x + .5f > iw - r ? x + .5f - iw + r : 0, dy = y + .5f < r ? r - y - .5f : y + .5f > ih - r ? y + .5f - ih + r : 0, cob = dx > 0 && dy > 0 ? fclamp(r - fsqrt(dx * dx + dy * dy) + .5f, 0, 1) : 1;
        u32 s = ic[y * iw + x], &d = out[(iy + y) * pw + ix + x]; int q = (int)(cob * 255 + .5f); if (q == 255 && (s >> 24) == 255) { d = s; continue; }
        u32 m = 0; for (int k = 0; k < 32; k += 8) m |= div255(((s >> k) & 255) * q) << k; d = sobre(d, m);
    }
    lume_free(ic); return true;
}

// --- leitor JSON mínimo para o feed FPKGi
struct JP { const char* p; const char* e; };
static void jws(JP& j) { while (j.p < j.e && (*j.p == ' ' || *j.p == '\n' || *j.p == '\r' || *j.p == '\t')) j.p++; }
static int jhex(char c) { return c >= '0' && c <= '9' ? c - '0' : (c >= 'a' && c <= 'f' ? c - 'a' + 10 : (c >= 'A' && c <= 'F' ? c - 'A' + 10 : 0)); }
static void putUtf8(char*& o, u32 cp) {
    if (cp < 0x80) *o++ = (char)cp;
    else if (cp < 0x800) { *o++ = (char)(0xC0 | (cp >> 6)); *o++ = (char)(0x80 | (cp & 63)); }
    else if (cp < 0x10000) { *o++ = (char)(0xE0 | (cp >> 12)); *o++ = (char)(0x80 | ((cp >> 6) & 63)); *o++ = (char)(0x80 | (cp & 63)); }
    else { *o++ = (char)(0xF0 | (cp >> 18)); *o++ = (char)(0x80 | ((cp >> 12) & 63)); *o++ = (char)(0x80 | ((cp >> 6) & 63)); *o++ = (char)(0x80 | (cp & 63)); }
}
static char* jstr(JP& j) { // espera '"'; devolve texto UTF-8 alocado
    if (j.p >= j.e || *j.p != '"') return 0;
    j.p++; const char* s = j.p; int n = 0;
    while (j.p < j.e && *j.p != '"') { if (*j.p == '\\' && j.p + 1 < j.e) j.p++; j.p++; n++; }
    char* out = (char*)lume_alloc(n * 4 + 1); char* o = out; const char* q = s;
    while (q < j.p) {
        char c = *q++;
        if (c != '\\') { *o++ = c; continue; }
        char e = q < j.p ? *q++ : 0;
        if (e == 'n' || e == 'r' || e == 't') *o++ = ' ';
        else if (e == 'u' && q + 4 <= j.p) {
            u32 cp = (jhex(q[0]) << 12) | (jhex(q[1]) << 8) | (jhex(q[2]) << 4) | jhex(q[3]); q += 4;
            if (cp >= 0xD800 && cp < 0xDC00 && q + 6 <= j.p && q[0] == '\\' && q[1] == 'u') { u32 lo = (jhex(q[2]) << 12) | (jhex(q[3]) << 8) | (jhex(q[4]) << 4) | jhex(q[5]); q += 6; cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00); }
            putUtf8(o, cp);
        } else if (e) *o++ = e;
    }
    *o = 0; if (j.p < j.e) j.p++;
    return out;
}
static void jskip(JP& j) {
    jws(j); if (j.p >= j.e) return;
    char c = *j.p;
    if (c == '"') { j.p++; while (j.p < j.e && *j.p != '"') { if (*j.p == '\\') j.p++; j.p++; } j.p++; return; }
    if (c == '{' || c == '[') {
        int depth = 0;
        while (j.p < j.e) {
            char d = *j.p;
            if (d == '"') { jskip(j); continue; }
            if (d == '{' || d == '[') depth++; else if (d == '}' || d == ']') { depth--; if (depth == 0) { j.p++; return; } }
            j.p++;
        }
        return;
    }
    while (j.p < j.e && *j.p != ',' && *j.p != '}' && *j.p != ']') j.p++;
}
static long long jnum(JP& j) { // número ou string numérica
    jws(j); bool q = j.p < j.e && *j.p == '"'; if (q) j.p++;
    long long v = 0; bool neg = false; if (j.p < j.e && *j.p == '-') { neg = true; j.p++; }
    while (j.p < j.e && *j.p >= '0' && *j.p <= '9') v = v * 10 + (*j.p++ - '0');
    while (j.p < j.e && *j.p != ',' && *j.p != '}' && *j.p != ']' && *j.p != '"') j.p++;
    if (q && j.p < j.e && *j.p == '"') j.p++;
    return neg ? -v : v;
}

// console/file: listas de ROMs ("console" no item ou no topo do arquivo; "system"/"platform" também valem).
struct FeedItem { char *url, *name, *titleId, *region, *version, *release, *minFw, *cover, *console, *file, *contentType, *grupo, *capaPropria; long long size; };
typedef void (*FeedVisitor)(FeedItem& it, void* ctx);
static void feedFree(FeedItem& it) { char* f[13] = {it.grupo, it.capaPropria, it.url, it.name, it.titleId, it.region, it.version, it.release, it.minFw, it.cover, it.console, it.file, it.contentType}; for (int i = 0; i < 13; i++) if (f[i]) lume_free(f[i]); }
struct JP;
static void parseFeedData(JP& j, FeedVisitor visit, void* ctx, const char* listConsole);
static char* sdupN(const char* s) { if (!s) return 0; int n = 0; while (s[n]) n++; char* d = (char*)lume_alloc(n + 1); mcpy(d, s, n + 1); return d; }

// Formato de catálogo rápido do Lume:
// {"version":1,"source":"fast","type":"pkg","items":[
//   {"id":"...","title":"...","version":"...","size":123,
//    "sha1":"...","url":"https://...","kind":"pkg","source":"fast"}
// ]}
// O parser lê somente os campos que alimentam o catálogo; metadados extras
// continuam ignorados para manter o formato extensível.
static void parseFastItems(const char* json, int len, FeedVisitor visit, void* ctx) {
    JP j = {json, json + len}; jws(j); if (j.p >= j.e || *j.p != '{') return; j.p++;
    for (;;) {
        jws(j); if (j.p >= j.e || *j.p == '}') return;
        char* key = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
        bool items = key && streq(key, "items"); if (key) lume_free(key);
        if (!items || j.p >= j.e || *j.p != '[') { jskip(j); }
        else {
            j.p++;
            for (;;) {
                jws(j); if (j.p >= j.e) return; if (*j.p == ']') { j.p++; break; }
                FeedItem it = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
                if (*j.p != '{') { jskip(j); }
                else {
                    j.p++;
                    for (;;) {
                        jws(j); if (j.p >= j.e) break; if (*j.p == '}') { j.p++; break; }
                        char* f = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
                        char** dst = 0;
                        if (f) {
                            if (streq(f, "id") || streq(f, "title_id")) dst = &it.titleId;
                            else if (streq(f, "title") || streq(f, "name")) dst = &it.name;
                            else if (streq(f, "version")) dst = &it.version;
                            else if (streq(f, "url")) dst = &it.url;
                            else if (streq(f, "cover") || streq(f, "cover_url")) dst = &it.cover;
                            else if (streq(f, "region")) dst = &it.region;
                            else if (streq(f, "release")) dst = &it.release;
                            else if (streq(f, "min_fw")) dst = &it.minFw;
                            else if (streq(f, "file")) dst = &it.file;
                            else if (streq(f, "contentType") || streq(f, "content_type") || streq(f, "package_type")) dst = &it.contentType;
                        }
                        if (f && streq(f, "size")) it.size = jnum(j);
                        else if (dst && j.p < j.e && *j.p == '"') { if (*dst) lume_free(*dst); *dst = jstr(j); }
                        else jskip(j);
                        if (f) lume_free(f);
                        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
                    }
                    if (it.url && it.name) visit(it, ctx);
                }
                feedFree(it);
                jws(j); if (j.p < j.e && *j.p == ',') j.p++;
            }
        }
        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
    }
}

static void parseFeed(const char* json, int len, FeedVisitor visit, void* ctx) {
    // Detecta o formato novo sem alterar o leitor FPKGi legado.
    JP probe = {json, json + len}; jws(probe); if (probe.p < probe.e && *probe.p == '{') {
        probe.p++; bool hasItems = false;
        for (;;) {
            jws(probe); if (probe.p >= probe.e || *probe.p == '}') break;
            char* k = jstr(probe); jws(probe); if (probe.p < probe.e && *probe.p == ':') probe.p++; jws(probe);
            if (k && streq(k, "items")) hasItems = true;
            if (k) lume_free(k);
            jskip(probe); jws(probe); if (probe.p < probe.e && *probe.p == ',') probe.p++; else break;
        }
        if (hasItems) { parseFastItems(json, len, visit, ctx); return; }
    }
    JP j; j.p = json; j.e = json + len;
    jws(j); if (j.p >= j.e || *j.p != '{') return; j.p++;
    // 1ª passada: "console" no topo do arquivo vale para os itens que não têm o seu
    char* listConsole = 0;
    { JP k = j;
      for (;;) {
          jws(k); if (k.p >= k.e || *k.p == '}') break;
          char* key = jstr(k); jws(k); if (k.p < k.e && *k.p == ':') k.p++; jws(k);
          bool isCon = key && (streq(key, "console") || streq(key, "system") || streq(key, "platform")); if (key) lume_free(key);
          if (isCon && k.p < k.e && *k.p == '"') { if (listConsole) lume_free(listConsole); listConsole = jstr(k); } else jskip(k);
          jws(k); if (k.p < k.e && *k.p == ',') k.p++; else if (k.p < k.e && *k.p != '}') break;
      } }
    parseFeedData(j, visit, ctx, listConsole);
    if (listConsole) lume_free(listConsole);
}
static void parseFeedData(JP& j, FeedVisitor visit, void* ctx, const char* listConsole) {
    for (;;) {
        jws(j); if (j.p >= j.e || *j.p == '}') return;
        char* key = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
        bool isData = key && streq(key, "DATA"); if (key) lume_free(key);
        if (!isData || j.p >= j.e || *j.p != '{') { jskip(j); }
        else {
            j.p++;
            for (;;) {
                jws(j); if (j.p >= j.e) return; if (*j.p == '}') { j.p++; break; }
                        FeedItem it = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
                it.url = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
                if (j.p < j.e && *j.p == '{') {
                    j.p++;
                    for (;;) {
                        jws(j); if (j.p >= j.e) break; if (*j.p == '}') { j.p++; break; }
                        char* f = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
                        char** dst = 0;
                        if (f) {
                            if (streq(f, "name")) dst = &it.name; else if (streq(f, "title_id")) dst = &it.titleId; else if (streq(f, "region")) dst = &it.region;
                            else if (streq(f, "version")) dst = &it.version; else if (streq(f, "release")) dst = &it.release; else if (streq(f, "min_fw")) dst = &it.minFw;
                            else if (streq(f, "cover_url")) dst = &it.cover;
                            else if (streq(f, "group")) dst = &it.grupo; else if (streq(f, "cover_own")) dst = &it.capaPropria;
                            else if (streq(f, "console") || streq(f, "system") || streq(f, "platform")) dst = &it.console;
                            else if (streq(f, "file")) dst = &it.file;
                            else if (streq(f, "contentType") || streq(f, "content_type") || streq(f, "package_type")) dst = &it.contentType;
                        }
                        if (f && streq(f, "size")) it.size = jnum(j);
                        else if (dst && j.p < j.e && *j.p == '"') { if (*dst) lume_free(*dst); *dst = jstr(j); }
                        else jskip(j);
                        if (f) lume_free(f);
                        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
                    }
                } else jskip(j);
                if (!it.console && listConsole) it.console = sdupN(listConsole);
                if (it.url && it.name) visit(it, ctx);
                feedFree(it);
                jws(j); if (j.p < j.e && *j.p == ',') j.p++;
            }
        }
        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
    }
}

static bool containsCI(const char* s, const char* w) {
    for (; s && *s; s++) { const char *a = s, *b = w; while (*a && *b) { char x = *a, y = *b; if (x >= 'A' && x <= 'Z') x += 32; if (x != y) break; a++; b++; } if (!*b) return true; }
    return false;
}
static bool typeToken(const char* t, const char* token) {
    if (!t || !token) return false;
    while (*t && *token) { char a = *t++, b = *token++; if (a >= 'A' && a <= 'Z') a += 32; if (b >= 'A' && b <= 'Z') b += 32; if (a != b) return false; }
    return !*t && !*token;
}
static const char* packageLabel(int kind, const FeedItem& it) {
    if (kind == LUME_FEED_PATCH) return "Patch";
    if (kind == LUME_FEED_DLC) return "DLC";
    if (it.contentType && (typeToken(it.contentType, "demo") || typeToken(it.contentType, "trial") || typeToken(it.contentType, "beta"))) return "Demo";
    if (it.contentType && (typeToken(it.contentType, "gp") || containsCI(it.contentType, "patch"))) return "Patch";
    if (it.contentType && (typeToken(it.contentType, "ac") || containsCI(it.contentType, "dlc"))) return "DLC";
    if (it.contentType && (typeToken(it.contentType, "unknown") || containsCI(it.contentType, "unclassified"))) return "Tipo não confirmado";
    // Fast feeds now carry content_type. This fallback is intentionally
    // conservative for older/custom feeds: an absent type is not a proof of
    // a complete game, so it must not enter the "Jogos base" filter.
    if (kind == LUME_FEED_FAST) return "Tipo não confirmado";
    return "Jogo base";
}
static bool looksLikeEmulator(const char* name) {
    static const char* KW[] = {"retroarch", "emulat", "snes9x", "psnes", "pnes", "nestopia", "pgen", "genesis plus", "final burn", "pfbn", "mame", "ppsspp", "duckstation", "pcsx", "dosbox", "scummvm", "mgba", "mednafen", "stella", 0};
    for (int i = 0; KW[i]; i++) if (containsCI(name, KW[i])) return true;
    return false;
}
static int yearOf(const char* s) { // "08-01-2025" ou "2025-01-08"
    for (const char* p = s; p && *p; p++) if (p[0] >= '1' && p[0] <= '2' && p[1] >= '0' && p[1] <= '9' && p[2] >= '0' && p[2] <= '9' && p[3] >= '0' && p[3] <= '9' && !(p[4] >= '0' && p[4] <= '9')) return (p[0] - '0') * 1000 + (p[1] - '0') * 100 + (p[2] - '0') * 10 + (p[3] - '0');
    return 0;
}

struct FeedAdd { int kind, added, skipped; };
// Textos do catálogo em blocos: trocar a lista solta tudo de uma vez. Os da lista anterior duram até a troca seguinte, porque
// uma thread de download pode estar usando um nome.
struct TextoBloco { TextoBloco* prox; int usado, cap; };
static TextoBloco *textos = 0, *textosAntes = 0;
static char* catDup(const char* s) {
    if (!s) s = "";
    int n = slen(s) + 1;
    if (!textos || textos->cap - textos->usado < n) {
        int cap = n > 262144 ? n : 262144;
        TextoBloco* b = (TextoBloco*)lume_alloc(sizeof(TextoBloco) + (size_t)cap); if (!b) return (char*)"";
        b->prox = textos; b->usado = 0; b->cap = cap; textos = b;
    }
    char* d = (char*)(textos + 1) + textos->usado; textos->usado += n; mcpy(d, s, n); return d;
}
static int pulados[LUME_PULADO_N];   // itens da lista que este aparelho não mostra, por motivo (desde lume_begin_catalog)
static void pula(FeedAdd& ctx, int motivo) { ctx.skipped++; pulados[motivo]++; }
static void extras(Game& g, const FeedItem& it) {
    g.avulso = false; g.capaPropria = it.capaPropria && it.capaPropria[0] == '1'; g.grupo = 0;
    if (!it.grupo || !*it.grupo) return;
    unsigned long long h = 14695981039346656037ull; for (const char* p = it.grupo; *p; p++) { h ^= (u8)*p; h *= 1099511628211ull; }
    g.grupo = (h >> 2) | 1;
}
// Nome do arquivo a gravar: campo "file" ou o fim da URL (sem ?query, com %XX decodificado). Só caracteres
// seguros (nada de / \ : * ? " < > |), no máximo 150 bytes. "" = não deu.
static void romFileName(const char* url, const char* file, char* out, int n) {
    int k = 0; const char* s = file && *file ? file : 0;
    if (!s) { const char* e = url; while (*e && *e != '?' && *e != '#') e++; const char* b = e; while (b > url && b[-1] != '/') b--;
              for (const char* p = b; p < e && k < n - 1; p++) {
                  char c = *p;
                  if (c == '%' && p + 2 < e) { int v = 0; bool ok = true; for (int q = 1; q <= 2; q++) { char h = p[q]; v *= 16; if (h >= '0' && h <= '9') v += h - '0'; else if (h >= 'a' && h <= 'f') v += h - 'a' + 10; else if (h >= 'A' && h <= 'F') v += h - 'A' + 10; else ok = false; } if (ok) { c = (char)v; p += 2; } }
                  else if (c == '+') c = ' ';
                  out[k++] = c;
              } }
    else { while (*s && k < n - 1) out[k++] = *s++; }
    out[k] = 0;
    for (int i = 0; out[i]; i++) { unsigned char c = (unsigned char)out[i]; if (c < 32 || c == '/' || c == '\\' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|') out[i] = '_'; }
    if (k > 150) { const char* d = 0; for (int i = 0; out[i]; i++) if (out[i] == '.') d = out + i; int el = d ? (int)(out + k - d) : 0; if (el > 12) el = 0; if (el) mcpy(out + 150 - el, d, el + 1); else out[150] = 0; }
    while (out[0] == '.' || out[0] == ' ') { int i = 0; while (out[i]) { out[i] = out[i + 1]; i++; } }
}
static int sysByName(const char* c) {
    if (!c || !*c) return -1;
    for (int s = 0; s < nSys; s++) if (SYS_CORE[s] && (streq(c, SYS_FOLDER[s]) || streq(c, PL_NAME[SYS_PL[s]]) || streq(c, PL_SHORT[SYS_PL[s]]))) return s;
    return -1;
}
static void feedAddRom(FeedItem& it, FeedAdd& ctx) {
    char fn[160]; romFileName(it.url, it.file, fn, sizeof fn);
    int sys = !fn[0] ? -1 : (romResolver ? romResolver(it.console ? it.console : "", fn) : sysByName(it.console));
    if (!fn[0]) { pula(ctx, LUME_PULADO_ARQUIVO); return; }
    if (sys == -1 || sys >= nSys) { pula(ctx, LUME_PULADO_CONSOLE); return; }
    if (sys < 0 || !SYS_CORE[sys]) { pula(ctx, LUME_PULADO_EMULADOR); return; }   // conhecido, mas este aparelho não tem o emulador
    Game& g = games[nGames];
    g.title = catDup(it.name); g.orig = g.title; g.plat = SYS_PL[sys]; g.sys = sys; g.rom = false; g.romDl = true; g.file = catDup(fn); g.comp = false;
    g.sizeMB = it.size > 0 ? (int)((it.size + 524288) / 1048576) : 0; g.sizeKB = it.size > 0 ? (int)((it.size + 1023) / 1024) : 0;
    g.year = yearOf(it.release); g.genre = "ROM";
    SB t; t.clear(); const char* d = 0; for (const char* p = fn; *p; p++) if (*p == '.') d = p;
    t.s("Arquivo ").s(d ? d : "sem extensão"); g.players = catDup(t.b);
    t.clear(); t.s("ROM de ").s(PL_NAME[g.plat]).s("  \xE2\x80\xA2  vai para /data/lume/roms/").s(SYS_FOLDER[sys]).s("  \xE2\x80\xA2  ").s(fn);
    if (it.region && *it.region) t.s("  \xE2\x80\xA2  ").s(it.region);
    g.desc = catDup(t.b);
    g.sourceUrl = catDup(it.url); g.titleId = ""; g.path = "";
    gameSource[nGames] = (unsigned char)sourceOfUrl(it.url);
    g.coverUrl = catDup(it.cover ? it.cover : "");
    if (it.cover && *it.cover) coverKey(it.cover, g.key); else g.key[0] = 0;
#ifdef LUME_LINUX
    // Sem capa na lista: ganha uma chave pelo console e arquivo, e a capa vem do pacote ou do libretro-thumbnails (main.cpp)
    if (!g.key[0]) { t.clear(); t.s(SYS_FOLDER[sys]).s("/").s(fn); coverKey(t.b, g.key); }
#endif
    g.cover = g.key;
    g.full = Img{0, 0, 0, 0, false}; g.tom = g.capaGer = 0; g.hasCover = false;
    extras(g, it);
    nGames++; ctx.added++;
}
static void feedAddVisitor(FeedItem& it, void* c) {
    FeedAdd& ctx = *(FeedAdd*)c; if (nGames >= GAME_CAP - LIB_RESERVE) { pula(ctx, LUME_PULADO_LIMITE); return; }
    if (ctx.kind == LUME_FEED_ROMS) { feedAddRom(it, ctx); return; }
    Game& g = games[nGames];
    g.romDl = false; g.file = ""; g.comp = ctx.kind == LUME_FEED_COMP;
    g.title = g.orig = catDup(it.name);
    if (ctx.kind == LUME_FEED_PS1) g.plat = PL_PS1;
    else if (ctx.kind == LUME_FEED_PS2) g.plat = PL_PS2;
    else if (ctx.kind == LUME_FEED_PSP) g.plat = PL_PSP;
    else if (ctx.kind == LUME_FEED_GAMES || ctx.kind == LUME_FEED_PS4 || ctx.kind == LUME_FEED_FAST || ctx.kind == LUME_FEED_DLC || ctx.kind == LUME_FEED_PATCH || ctx.kind == LUME_FEED_COMP) g.plat = PL_PS4;
    else if (ctx.kind == LUME_FEED_THEMES) g.plat = PL_HB;
    else g.plat = (ctx.kind == LUME_FEED_EMULATORS || looksLikeEmulator(it.name)) ? PL_EMU : PL_HB;
    // 2.6.3: lista feita de arquivos traz "Jogo - [US] [EN] [1.04].pkg" como nome; o card mostra "Jogo" (igual ao desktop)
    if (g.plat != PL_HB && g.plat != PL_EMU) { char nm[320]; lume_nome_jogo(it.name, nm, sizeof nm); if (nm[0] && strcmp(nm, g.orig)) g.title = catDup(nm); }
    if (g.comp && it.file && *it.file) g.file = catDup(it.file);   // nome do .zip/.7z a gravar
    g.genre = ctx.kind == LUME_FEED_COMP ? "Compactado" : ctx.kind == LUME_FEED_THEMES ? "Tema" : ((ctx.kind == LUME_FEED_GAMES || ctx.kind == LUME_FEED_PS4 || ctx.kind == LUME_FEED_FAST || ctx.kind == LUME_FEED_DLC || ctx.kind == LUME_FEED_PATCH) ? packageLabel(ctx.kind, it) : (g.plat == PL_EMU ? "Emulador" : (g.plat == PL_HB ? "Homebrew" : "Jogo")));
    g.sizeMB = it.size > 0 ? (int)((it.size + 524288) / 1048576) : 0; if (it.size > 0 && g.sizeMB < 1) g.sizeMB = 1;
    g.year = yearOf(it.release);
    SB t; t.clear(); if (it.version && *it.version) t.s("Versão ").s(it.version); else t.s("Versão única");
    g.players = catDup(t.b);
    t.clear(); t.s(g.plat == PL_EMU ? "Emulador" : (g.plat == PL_HB ? "Homebrew" : PL_NAME[g.plat]));
    if (it.titleId && *it.titleId) t.s("  \xE2\x80\xA2  ").s(it.titleId);
    if (it.region && *it.region) t.s("  \xE2\x80\xA2  ").s(it.region);
    if (it.minFw && *it.minFw) t.s("  \xE2\x80\xA2  firmware ").s(it.minFw);
    g.desc = catDup(t.b);
    g.sourceUrl = catDup(it.url);
    gameSource[nGames] = ctx.kind == LUME_FEED_FAST ? 2 : (unsigned char)sourceOfUrl(it.url);
    g.titleId = catDup(it.titleId ? it.titleId : "");
    // A lista Fast/PSN normalmente não traz cover_url. Reaproveite a capa já
    // conhecida do mesmo Title ID na lista Archive/FPKGi, sem baixar outra
    // imagem nem duplicar cache. O feed Archive vem antes do fast-pkgs.
    const char* inheritedCover = it.cover;
    char fastCover[240] = "";
    if ((!inheritedCover || !*inheritedCover) && ctx.kind == LUME_FEED_FAST && it.titleId && *it.titleId) {
        for (int k = 0; k < nGames; k++) {
            if (games[k].titleId && sameTitleId(games[k].titleId, it.titleId) && games[k].coverUrl && *games[k].coverUrl) {
                inheritedCover = games[k].coverUrl; break;
            }
        }
        if (!inheritedCover || !*inheritedCover) { fastCoverUrl(it.titleId, fastCover, sizeof fastCover); if (fastCover[0]) inheritedCover = fastCover; }
    }
    g.coverUrl = catDup(inheritedCover ? inheritedCover : "");
    if (inheritedCover && *inheritedCover) coverKey(inheritedCover, g.key); else g.key[0] = 0;
    g.cover = g.key;
    g.full = Img{0, 0, 0, 0, false}; g.tom = g.capaGer = 0; g.hasCover = false; g.rom = false; g.path = ""; g.sys = -1; g.sizeKB = g.sizeMB * 1024;
    extras(g, it);
    nGames++; ctx.added++;
}

struct FeedScan { void (*cb)(const char*, const char*, void*); void* user; int n; };
static void feedScanVisitor(FeedItem& it, void* c) {
    FeedScan& ctx = *(FeedScan*)c; if (!it.cover || !*it.cover) return;
    char key[24]; coverKey(it.cover, key); ctx.cb(it.cover, key, ctx.user); ctx.n++;
}

// Renovação de links temporários: a lista pode ser baixada novamente sem
// alterar a biblioteca já exibida. O PS4 usa isso quando um CDN responde 410.
struct FeedFindUrl {
    const char* titleId;
    const char* title;
    const char* oldUrl;
    char* out;
    int cap;
    int sys;   // ROM: console do download (-1 = qualquer)
};
static bool feedTextEq(const char* a, const char* b) {
    if (!a || !b) return false;
    while (*a && *b) {
        char x = *a++, y = *b++;
        if (x >= 'A' && x <= 'Z') x = (char)(x + 32);
        if (y >= 'A' && y <= 'Z') y = (char)(y + 32);
        if (x != y) return false;
    }
    return !*a && !*b;
}
static void feedFindUrlVisitor(FeedItem& it, void* c) {
    FeedFindUrl& f = *(FeedFindUrl*)c;
    if (f.out[0] || !it.url || !*it.url) return;
    bool id = f.titleId && *f.titleId && it.titleId && *it.titleId && feedTextEq(f.titleId, it.titleId);
    char nm[320]; if (it.name) lume_nome_jogo(it.name, nm, sizeof nm); else nm[0] = 0;
    bool name = f.title && *f.title && it.name && *it.name && (feedTextEq(f.title, it.name) || feedTextEq(f.title, nm));
    bool old = f.oldUrl && *f.oldUrl && feedTextEq(f.oldUrl, it.url);
    if (name && f.sys >= 0) {   // ROM: o mesmo nome em outro console não é o mesmo jogo
        char fn[160]; romFileName(it.url, it.file, fn, sizeof fn);
        int s = romResolver ? romResolver(it.console ? it.console : "", fn) : sysByName(it.console);
        if (s != f.sys) name = false;
    }
    if (id || (!f.titleId || !*f.titleId) && name || old) {
        int n = 0; while (it.url[n] && n < f.cap - 1) { f.out[n] = it.url[n]; n++; }
        f.out[n] = 0;
    }
}

#include "lume_controle.h"

// ---------------------------------------------------------------- API
extern "C" {

void lume_init(int w, int h) { desenhoIniciar(w, h); applyGrid(); dirty = true; }

static const char* const FONT_NAMES[LF_COUNT] = {"s20", "s24", "r24", "m24", "r28", "m28", "m36", "l40", "l58", "l64", "l120"};
const char* lume_font_name(int id) { return (id >= 0 && id < LF_COUNT) ? FONT_NAMES[id] : ""; }

static const char* P_; static const char* PE_;
static void pSkip() { while (P_ < PE_ && (*P_ == ' ' || *P_ == '\r' || *P_ == '\t')) P_++; }
static int pInt() { pSkip(); int s = 1, v = 0; if (P_ < PE_ && *P_ == '-') { s = -1; P_++; } while (P_ < PE_ && *P_ >= '0' && *P_ <= '9') v = v * 10 + (*P_++ - '0'); return v * s; }
static void pLine() { while (P_ < PE_ && *P_ != '\n') P_++; if (P_ < PE_) P_++; }
int lume_add_font(int id, const uint8_t* rgba_, int w, int h, const char* meta, int metaLen) {
    if (id < 0 || id >= LF_COUNT) return 0;
    Font& f = fonts[id]; f.aw = w; f.ah = h; f.a = (u8*)lume_alloc((size_t)w * h); f.claro = (u8*)lume_alloc((size_t)w * h); if (!f.a || !f.claro) return 0;
    u8 mais[256]; for (int i = 0; i < 256; i++) { float v = i / 255.f, lo = 0, hi = 1; for (int k = 0; k < 18; k++) { float m = (lo + hi) * .5f; if (m * m * fsqrt(fsqrt(fsqrt(m))) < v) lo = m; else hi = m; } mais[i] = (u8)(lo * 255 + .5f); }   // v^(1/2,125): letra clara sobre fundo escuro
    for (int i = 0; i < w * h; i++) { f.a[i] = rgba_[i * 4 + 3]; f.claro[i] = mais[f.a[i]]; }
    for (int i = 0; i < 256; i++) f.has[i] = 0; f.nx = 0;
    P_ = meta; PE_ = meta + metaLen;
    while (P_ < PE_) {
        pSkip(); char k = P_ < PE_ ? *P_ : 0;
        if (k == 'i') { while (P_ < PE_ && *P_ != ' ') P_++; f.px = pInt(); f.asc = pInt(); f.desc = pInt(); f.lineH = pInt(); pInt(); pInt(); f.cap64 = pInt(); }
        else if (k == 'g') { P_++; int cp = pInt(); Glyph g; g.x = (i16)pInt(); g.y = (i16)pInt(); g.w = (i16)pInt(); g.h = (i16)pInt(); g.ox = (i16)pInt(); g.oy = (i16)pInt(); g.adv = pInt();
            if (cp < 256) { f.g[cp] = g; f.has[cp] = 1; } else if (f.nx < 160) { f.xcp[f.nx] = cp; f.xg[f.nx++] = g; } }
        pLine();
    }
    f.ok = true; tudoSujo = true; dirty = true; return 1;
}

// 2.4.0: perfil da conta Lume
void lume_set_avatar_art(int idx, const uint8_t* p, int w, int h) {
    if (idx < 0 || idx >= LUME_AVATAR_MAX || !p || w <= 0 || h <= 0) return;
    Img src = imgFromRGBA(p, w, h); imgFree(avArt[idx]);
    if (w == AV_PICK && h == AV_PICK) avArt[idx] = src; else { avArt[idx] = resample(src, AV_PICK, AV_PICK); imgFree(src); }
    if (idx == profAvatar) avTopoDe = -2;
    dirty = true;
}
void lume_profile_info(int linked, const char* nick, int avatar) {
    bool l = linked != 0; char n[48]; int k = 0; if (nick) while (nick[k] && k < 47) { n[k] = nick[k]; k++; } n[k] = 0;
    if (avatar < -1 || avatar >= LUME_AVATAR_MAX) avatar = -1;
    if (l == profLinked && avatar == profAvatar && streq(n, profNick)) return;
    profLinked = l; profAvatar = avatar; mcpy(profNick, n, k + 1); avTopoDe = -2;
    if (!l) avOn = false;
    dirty = true;
}

// ---------------------------------------------------------------- capas
// O cache persistente fica no disco; a RAM mantém só a janela à vista (mais duas fileiras, ou cinco capas para cada lado
// na estante). Sem esse limite, navegar por centenas de itens esgotava a memória do PS4.
enum { CAPAS_RAM = 96 };
static int naRam[CAPAS_RAM + 8], nNaRam = 0;       // jogos com a capa decodificada agora
static int capasNaTela(int* out, int cap) {        // só os jogos da aba; a de cima (ou do centro) primeiro
    int n = 0; if (!isGridTab(tab) || (tab == TAB_LIB && !libLevel) || nVis <= 0) return 0;
    if (estanteOn()) { int c = imin(sel, nVis - 1); for (int d = 0; d <= 5; d++) for (int s = 1; s >= -1; s -= 2) { int p = c + s * d; if ((!d && s < 0) || p < 0 || p >= nVis || n >= cap) continue; out[n++] = vis[p]; } return n; }
    for (int p = scrollRow * COLS, f = imin(nVis, (scrollRow + ROWS + 2) * COLS); p < f && n < cap; p++) out[n++] = vis[p];
    return n;
}
static int capasDaFila(int* out, int cap) {        // linhas da aba Downloads que estão à vista
    int n = 0; if (tab != TAB_DOWNLOADS) return 0; int ord[256], m = dlOrder(ord);
    for (int k = 0; k < m && n < cap; k++) { int y = dlTopo(ord, k) - (int)rolaDlAlvo; if (y > -2 * DL_H && y < 1012 - DL_Y0 + DL_H) out[n++] = queue[ord[k]].game; }
    return n;
}
static bool capaQuer(int i) {
    int l[CAPAS_RAM]; if (modal && (i == modalRep || (modalRep >= 0 && modalRep < nGames && i < nGames && groupRep[i] == groupRep[modalRep]))) return true;
    int n = capasNaTela(l, CAPAS_RAM); for (int k = 0; k < n; k++) if (l[k] == i) return true;
    n = capasDaFila(l, CAPAS_RAM); for (int k = 0; k < n; k++) if (l[k] == i) return true;
    return false;
}
static void capaSolta(int k) { Game& g = games[naRam[k]]; imgFree(g.full); g.hasCover = false; naRam[k] = naRam[--nNaRam]; }
static void capaPoda() { for (int k = nNaRam - 1; k >= 0; k--) if (naRam[k] >= nGames) naRam[k] = naRam[--nNaRam]; else if (nNaRam > CAPAS_RAM || !capaQuer(naRam[k])) capaSolta(k); }
static void setPoster(int i, Img p) {
    Game& g = games[i]; if (!p.px) return; imgFree(g.full); g.full = p; if (!g.hasCover) { if (nNaRam >= CAPAS_RAM + 8) capaSolta(0); naRam[nNaRam++] = i; } g.hasCover = true;
    // cor da capa para a luz do fundo: média em que as cores vivas pesam mais; e um número que só muda se a imagem mudar
    u32 h = 2166136261u; float s[3] = {0, 0, 0}, w = .001f;
    for (int k = 0, n = p.w * p.h; k < n; k++) { u32 c = p.px[k]; h = (h ^ c) * 16777619u; if (k % 7) continue; int r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255, mx = imax(r, imax(gg, b)), mn = imin(r, imin(gg, b)); float q = .04f + (mx ? (float)(mx - mn) / mx : 0) * mx / 255; s[0] += r * q; s[1] += gg * q; s[2] += b * q; w += q; }
    g.capaGer = h | 1; g.tom = 0xFF000000u | ((u32)(s[0] / w) << 16) | ((u32)(s[1] / w) << 8) | (u32)(s[2] / w); dirty = true;
    if (syncMode == 1) { Img& r = recentImg[nRecent % 12]; imgFree(r); r = resample(p, 120, 160); nRecent++; }
    capaPoda();
}
void lume_set_cover(int i, const uint8_t* p, int w, int h) {
    if (i < 0 || i >= nGames || !p || w <= 0 || h <= 0) return;
    Img src = imgFromRGBA(p, w, h), d = imgNew(LUME_POSTER_W, LUME_POSTER_H); if (src.px && d.px) posteriza(src.px, w, h, d.px, d.w, d.h); imgFree(src); imgOpaca(d); setPoster(i, d);
}
// 2.3.7: pôster já pronto (120x160, guardado em covers-mini): entra sem decodificar o PNG de novo.
void lume_set_cover_poster(int i, const uint32_t* argb, int w, int h) { if (i >= 0 && i < nGames && argb && w == LUME_POSTER_W && h == LUME_POSTER_H) setPoster(i, imgFromARGB(argb, w, h)); }
int lume_cover_poster(int i, const uint32_t** argb, int* w, int* h) {
    if (i < 0 || i >= nGames || !games[i].hasCover || !games[i].full.px) return 0;
    *argb = games[i].full.px; *w = games[i].full.w; *h = games[i].full.h; return 1;
}
int lume_cover_wanted(int i) { return i >= 0 && i < nGames && capaQuer(i) ? 1 : 0; }
static int semCapaAinda(const int* l, int n, int* out, int cap) { int k = 0; for (int i = 0; i < n && k < cap; i++) if (l[i] >= 0 && l[i] < nGames && games[l[i]].key[0] && !games[l[i]].hasCover) out[k++] = l[i]; return k; }
int lume_queue_cover_indices(int* out, int cap) { int l[CAPAS_RAM]; return out && cap > 0 ? semCapaAinda(l, capasDaFila(l, CAPAS_RAM), out, cap) : 0; }
int lume_cover_prefetch_indices(int* out, int cap) { int l[CAPAS_RAM]; return out && cap > 0 ? semCapaAinda(l, capasNaTela(l, CAPAS_RAM), out, cap) : 0; }
// Capas no tamanho exato da tela, feitas pela thread do app.
int lume_art_want(int* game, uint32_t* ger, int* w, int* h) {
    arteFora = true;
    for (;;) {
        int b = -1; for (int i = 0; i < nPedArte; i++) { if (!pedArte[i].foi && (b < 0 || pedArte[i].uso > pedArte[b].uso)) b = i; }
        if (b < 0) return 0;
        PedArte& p = pedArte[b]; if (p.uso < quadroN - 40 || p.g >= nGames || games[p.g].capaGer != p.ger || !games[p.g].full.px) { pedArte[b] = pedArte[--nPedArte]; continue; }     // já saiu da tela
        p.foi = true; *game = p.g; *ger = p.ger; *w = p.w; *h = p.h; return 1;
    }
}
int lume_art_make(const uint32_t* src, int sw, int sh, uint32_t* dst, int dw, int dh) { return posteriza(src, sw, sh, dst, dw, dh) ? 1 : 0; }
void lume_art_done(int game, uint32_t ger, uint32_t* px, int w, int h) {
    for (int i = 0; i < nPedArte; i++) if (pedArte[i].g == game && pedArte[i].ger == ger && pedArte[i].w == w && pedArte[i].h == h) { pedArte[i] = pedArte[--nPedArte]; break; }
    if (!px) return; if (game < 0 || game >= nGames || games[game].capaGer != ger) { lume_free(px); return; }
    Img im = {w, h, px, serieNova(), false}; imgBytes += (size_t)w * h * 4; imgOpaca(im); arteGuarda(game, ger, im); dirty = true;
}

// O core do emulador precisa de um bloco grande de RAM. As capas continuam no disco; as cópias prontas saem da memória.
void lume_release_covers(void) { while (nNaRam) { if (naRam[0] >= nGames) naRam[0] = naRam[--nNaRam]; else capaSolta(0); } arteLimpa(); for (int i = 0; i < 12; i++) imgFree(recentImg[i]); nRecent = 0; dirty = true; }
void lume_prepare_for_game(void) { lume_release_covers(); for (int s = 0; s < LUME_SYS_MAX; s++) imgFree(sysArtFit[s]); }   // as fotos dos consoles são refeitas da original

int lume_game_count(void) { return nGames; }
const char* lume_cover_url(int i) { return (i >= 0 && i < nGames && games[i].coverUrl) ? games[i].coverUrl : ""; }
const char* lume_cover_key(int i) { return (i >= 0 && i < nGames) ? games[i].key : ""; }
int lume_game_has_cover(int i) { return i >= 0 && i < nGames && games[i].hasCover ? 1 : 0; }
void lume_key_for_url(const char* url, char out[24]) { coverKey(url, out); }

void lume_begin_catalog(void) {
    if (!games) games = (Game*)lume_alloc(sizeof(Game) * GAME_CAP);
    if (nGames) { lume_remove_roms(); lume_release_covers(); nVis = 0; }   // troca da lista com o app aberto
    for (TextoBloco* b = textosAntes; b;) { TextoBloco* p = b->prox; lume_free(b); b = p; }
    textosAntes = textos; textos = 0;
    for (int i = 0; i < LUME_PULADO_N; i++) pulados[i] = 0;
    nGames = 0; nQueue = 0; nAct = 0; actMenu = false; filterSel = 0; sel = 0; scrollRow = 0;
    catGen++; romGen++; queueGen++;
}

int lume_add_feed(const char* json, int len, int kind) {
    if (!games) lume_begin_catalog();
    FeedAdd ctx; ctx.kind = kind; ctx.added = 0; ctx.skipped = 0;
    parseFeed(json, len, feedAddVisitor, &ctx);
    lastFeedSkipped = ctx.skipped;
    catGen++;
    return ctx.added;
}

int lume_end_catalog(void) {
    rebuildCons(); rebuildFilters(); rebuildVisible(false);
    if (tab == TAB_LIB && libLevel == 0) zone = Z_GRID; else if (isGridTab(tab)) poeFoco();
    pedeJogos(); dirty = true; return nGames;
}

int lume_feed_scan(const char* json, int len, void (*cb)(const char*, const char*, void*), void* user) {
    FeedScan ctx; ctx.cb = cb; ctx.user = user; ctx.n = 0;
    parseFeed(json, len, feedScanVisitor, &ctx);
    return ctx.n;
}

int lume_feed_find_url(const char* json, int len, const char* titleId, const char* title,
                       const char* oldUrl, char* out, int outLen) {
    if (!out || outLen <= 0) return 0;
    out[0] = 0;
    FeedFindUrl ctx; ctx.titleId = titleId; ctx.title = title; ctx.oldUrl = oldUrl; ctx.out = out; ctx.cap = outLen; ctx.sys = -1;
    parseFeed(json, len, feedFindUrlVisitor, &ctx);
    return out[0] ? 1 : 0;
}

int lume_feed_find_rom_url(const char* json, int len, const char* title, int sys, const char* oldUrl, char* out, int outLen) {
    if (!out || outLen <= 0) return 0;
    out[0] = 0;
    FeedFindUrl ctx; ctx.titleId = ""; ctx.title = title; ctx.oldUrl = oldUrl; ctx.out = out; ctx.cap = outLen; ctx.sys = sys;
    parseFeed(json, len, feedFindUrlVisitor, &ctx);
    return out[0] ? 1 : 0;
}

void lume_sync_state(int mode, int done, int total, int failed, const char* status) {
    if (mode != syncMode) dirty = true;
    else if (done != syncDone || total != syncTotal || failed != syncFailed) bgDirty = true;
    if (mode == 1 && syncMode != 1) nRecent = 0;
    syncMode = mode; syncDone = done; syncTotal = total; syncFailed = failed;
    int n = 0; if (status) while (status[n] && n < 158) { syncStatus[n] = status[n]; n++; }
    syncStatus[n] = 0;
}

int lume_sync_request(void) { int r = syncReq; syncReq = 0; return r; }

void lume_toast(const char* text) { toast(text); dirty = true; }

void lume_button(int b, int down) {
    if (b < 0 || b >= LB_COUNT) return;
    bool dir = b >= LB_UP && b <= LB_RIGHT;
    if (down && !held[b]) {
        // Proteção: se chegar outra direção no mesmo instante (dois caminhos de entrada
        // reportando o mesmo toque), só a primeira conta. Evita o pulo na diagonal.
        if (dir && lastDirBtn != b && nowMs - lastDirMs < 60) return;
        if (dir) { lastDirBtn = b; lastDirMs = nowMs; }
        aperta(b); holdMs[b] = 380;
    }
    if (!down && dir && lastDirBtn == b) lastDirBtn = -1;
    held[b] = down != 0;
}

int lume_tick(int dt) {
    if (dt > 250) dt = 250;
    nowMs += dt;
    for (int b = LB_UP; b <= LB_RIGHT; b++) if (held[b]) { holdMs[b] -= dt; while (holdMs[b] <= 0) { aperta(b); holdMs[b] += 85; } }
    if (isGridTab(tab) && !janelaAberta() && !flOn) for (int b = LB_L2; b <= LB_R2; b++) if (held[b]) { holdMs[b] -= dt; while (holdMs[b] <= 0) { aperta(b); holdMs[b] += 160; } }
    if (letterFlashMs > 0) { letterFlashMs -= dt; dirty = true; }
    if (toastMs > 0) { bool some = toastMs < 140; toastMs -= dt; if (some || toastMs < 140) dirty = true; }
    if (bgDirty && !dirty && nowMs - bgLastMs >= (tab == TAB_DOWNLOADS ? 250 : 500)) dirty = true;
    acompanha(); if (anda(dt) || faltaArte) dirty = true;
    if (subidaMs < 1400) { subidaMs += dt; dirty = true; }
#ifdef LUME_LINUX
    if (iptvTick(dt)) dirty = true;
#endif
    return dirty ? 1 : 0;
}

int lume_take_action(int* game) {
    if (!nAct) return LUME_ACT_NONE;
    int a = actQ[0][0]; if (game) *game = actQ[0][1];
    for (int i = 1; i < nAct; i++) { actQ[i - 1][0] = actQ[i][0]; actQ[i - 1][1] = actQ[i][1]; }
    nAct--; return a;
}

void lume_dl_set(int g, int state, float progress, float speedMBs, int etaSec, int onDisk, const char* note) {
    if (g < 0 || g >= nGames) return;
    int q = queueFind(g);
    bool fresh = false;
    if (q < 0) { if (nQueue >= 256) return; q = nQueue++; queue[q].game = g; queue[q].note[0] = 0; fresh = true; }
    QItem& it = queue[q];
    int oldPct = (int)(it.prog * 100), oldState = it.state; bool oldDisk = it.onDisk;
    it.state = state; it.prog = fclamp(progress, 0, 1); it.speed = speedMBs; it.eta = etaSec; it.onDisk = onDisk != 0;
    int n = 0; if (note) while (note[n] && n < 298) { it.note[n] = note[n]; n++; } it.note[n] = 0;
    if (fresh || oldState != state || oldDisk != it.onDisk) queueGen++;
    // 2.3.7: mudança de estado redesenha na hora; progresso/velocidade só a cada 0,25–0,5 s (bgDirty)
    if (fresh || oldState != state) dirty = true;
    else if (oldPct != (int)(it.prog * 100) || tab == TAB_DOWNLOADS) bgDirty = true;
    // ROM baixada que divide o card com outras opções: o card passa a ser ela (sem mexer na posição da grade)
    if (oldState != state && state == LUME_DL_DONE && games[g].romDl && groupCatGen == catGen)
        for (int k = 0; k < nVis; k++) if (vis[k] < nGames && games[vis[k]].romDl && groupRep[vis[k]] == groupRep[g]) vis[k] = g;
    if (oldState != state && tab == TAB_JOGOS) { rebuildFilters(); rebuildVisible(true); } // baixou ou instalou: entra em Jogos
}

void lume_dl_set_size(int g, long long bytes) {
    if (g < 0 || g >= nGames || bytes <= 0) return;
    int mb = (int)((bytes + 524288) / 1048576);
    if (mb < 1) mb = 1;
    if (games[g].sizeMB == mb && games[g].sizeKB == (int)((bytes + 1023) / 1024)) return;
    games[g].sizeMB = mb;
    games[g].sizeKB = (int)((bytes + 1023) / 1024);
    int q = queueFind(g);
    if (q >= 0) queueGen++;
    dirty = true;
}

void lume_dl_remove(int g) {
    int q = queueFind(g); if (q < 0) return;
    for (int k = q; k < nQueue - 1; k++) queue[k] = queue[k + 1];
    nQueue--; queueGen++; dirty = true;
    if (dlSel >= nQueue) dlSel = nQueue ? nQueue - 1 : 0;
}

int lume_find_game_by_url(const char* url) {
    if (!url) return -1;
    for (int i = 0; i < nGames; i++) { const char *a = games[i].sourceUrl, *b = url; if (!a) continue; while (*a && *a == *b) { a++; b++; } if (!*a && !*b) return i; }
    return -1;
}
const char* lume_game_title(int i) { return (i >= 0 && i < nGames) ? games[i].title : ""; }
const char* lume_game_orig(int i) { return (i >= 0 && i < nGames) ? (games[i].orig && *games[i].orig ? games[i].orig : games[i].title) : ""; }
int lume_game_is_ps4(int i) { return i >= 0 && i < nGames && games[i].plat == PL_PS4; }
const char* lume_game_title_id(int i) { return (i >= 0 && i < nGames && games[i].titleId) ? games[i].titleId : ""; }
const char* lume_game_pkg_url(int i) { return (i >= 0 && i < nGames && games[i].sourceUrl) ? games[i].sourceUrl : ""; }

// ---------------------------------------------------------------- biblioteca de jogos (ROMs)
int lume_add_rom(int sys, const char* title, const char* path, int sizeKB, const char* coverUrl,
                 const char* genre, const char* developer, int year, const char* players, const char* desc) {
    if (!games) lume_begin_catalog();
    if (nGames >= GAME_CAP || sys < 0 || sys >= nSys) return -1;
    Game& g = games[nGames];
    g.rom = true; g.romDl = false; g.comp = false; g.file = ""; g.sys = sys; g.plat = SYS_PL[sys];
    g.title = g.orig = sdup(title); g.path = sdup(path);
    g.sizeKB = sizeKB; g.sizeMB = (sizeKB + 512) / 1024; g.year = year;
    SB t; t.clear();
    if (genre && *genre) t.s(genre); else t.s(PL_NAME[g.plat]);
    if (developer && *developer) t.s("  \xE2\x80\xA2  ").s(developer);
    g.genre = sdup(t.b);
    g.players = sdup(players && *players ? players : "Seu backup");
    if (desc && *desc) g.desc = sdup(desc);
    else { t.clear(); t.s("Jogo de ").s(PL_NAME[g.plat]).s(" da sua biblioteca. Aperte Triângulo para jogar."); g.desc = sdup(t.b); }
    g.sourceUrl = ""; g.titleId = "";
    g.coverUrl = sdup(coverUrl ? coverUrl : "");
    if (coverUrl && *coverUrl) coverKey(coverUrl, g.key); else g.key[0] = 0;
    g.cover = g.key;
    g.full = Img{0, 0, 0, 0, false}; g.tom = g.capaGer = 0; g.hasCover = false;
    romGen++;
    // sem isto, os detalhes deste jogo abriam os do primeiro item do catálogo (os grupos só são refeitos com o catálogo)
    groupRep[nGames] = nGames; groupNext[nGames] = -1; groupCount[nGames] = 1;
    g.grupo = 0; g.capaPropria = g.avulso = false;
    return nGames++;
}
// Item da fila de downloads que não está na lista atual (lista nova, outra conta): continua na fila, sem aparecer na Loja.
int lume_add_avulso(const char* url, const char* title, const char* titleId, int sys, const char* file) {
    if (!games) lume_begin_catalog();
    if (nGames >= GAME_CAP - LIB_RESERVE + 256 || nGames >= GAME_CAP || (nGames && games[nGames - 1].rom)) return -1;
    Game& g = games[nGames]; bool r = sys >= 0 && sys < nSys;
    g.title = g.orig = catDup(title && *title ? title : "Download"); g.genre = r ? "ROM" : "Tipo não confirmado"; g.players = ""; g.desc = "Este item saiu da lista. O que você baixou continua guardado.";
    g.sourceUrl = catDup(url); g.titleId = catDup(titleId); g.path = ""; g.file = catDup(file); g.coverUrl = ""; g.key[0] = 0; g.cover = g.key;
    g.plat = r ? SYS_PL[sys] : PL_PS4; g.sys = r ? sys : -1; g.sizeMB = g.sizeKB = g.year = 0;
    g.full = Img{0, 0, 0, 0, false}; g.tom = g.capaGer = 0; g.hasCover = g.rom = g.comp = false; g.romDl = r;
    g.grupo = 0; g.capaPropria = false; g.avulso = true; gameSource[nGames] = 0;
    groupRep[nGames] = nGames; groupNext[nGames] = -1; groupCount[nGames] = 1; catGen++;
    return nGames++;
}
// Atualizar biblioteca: os jogos (ROMs) ficam sempre no fim da lista, depois do catálogo de homebrew;
// remove só eles (o catálogo e a fila de downloads não mudam de índice) e o app adiciona de novo.
void lume_remove_roms(void) {
    loadedSys = -1; int onde = tab == TAB_JOGOS || (tab == TAB_LIB && libLevel) ? sel : -1;
    while (nGames > 0 && games[nGames - 1].rom) {
        Game& g = games[nGames - 1];
        imgFree(g.full);
        lume_free((void*)g.title); lume_free((void*)g.path); lume_free((void*)g.genre);
        lume_free((void*)g.players); lume_free((void*)g.desc); lume_free((void*)g.coverUrl);
        nGames--; romGen++;
    }
    for (int k = nNaRam - 1; k >= 0; k--) if (naRam[k] >= nGames) naRam[k] = naRam[--nNaRam];
    modal = false; actMenu = false;
    rebuildVisible(tab == TAB_ROMS || tab == TAB_HOME); if (onde > 0) voltaPara = onde; dirty = true; // a grade não pode apontar para jogos que saíram
}
// Depois de ler as pastas de novo, o foco volta para onde estava.
static void listaChegou() {
    rebuildCons(); rebuildFilters(); if (!isGridTab(tab) || (tab == TAB_LIB && !libLevel)) { dirty = true; return; }
    rebuildVisible(tab == TAB_ROMS || tab == TAB_HOME); if (voltaPara > 0 && nVis) { sel = imin(voltaPara, nVis - 1); ensureVisible(); } if (nVis) voltaPara = -1;
    if (!nVis && zone == Z_GRID) poeFoco(); else if (nVis && zone == Z_FILTER && esperava) zone = Z_GRID;
    rowSel = zone == Z_FILTER ? chipSel() : rowSel; esperava = false; dirty = true;
}
void lume_library_updated(void) { listaChegou(); pedeJogos(); }
void lume_set_system_count(int sys, int count) {
    if (sys < 0 || sys >= LUME_SYS_MAX) return;
    bool first = !libLazy; libLazy = true; int c = count < 0 ? 0 : count;
    if (!first && sysTotal[sys] == c) return;
    sysTotal[sys] = c; sysGen++; rebuildCons(); if (tab == TAB_JOGOS || (tab == TAB_LIB && libLevel)) rebuildFilters(); dirty = true;
}
void lume_console_loaded(int sys) { loadedSys = sys; esperava = pedindoSys >= 0; pedindoSys = -1; listaChegou(); pedeJogos(); }
void lume_system_warn(int sys, const char* t) { if (sys < 0 || sys >= LUME_SYS_MAX) return; int n = 0; while (t && t[n] && n < 63) { SYS_AVISO[sys][n] = t[n]; n++; } SYS_AVISO[sys][n] = 0; dirty = true; }
int lume_emu_state(int* sys) {
    if (tab != TAB_LIB) return 0;
    if (sys) *sys = libSys;
    return libLevel == 1 ? 2 : 1;
}
int lume_game_is_rom(int i) { return (i >= 0 && i < nGames && games[i].rom) ? 1 : 0; }
int lume_game_sys(int i) { return (i >= 0 && i < nGames && (games[i].rom || games[i].romDl)) ? games[i].sys : -1; }
int lume_game_is_romdl(int i) { return (i >= 0 && i < nGames && games[i].romDl) ? 1 : 0; }
const char* lume_game_file(int i) { return (i >= 0 && i < nGames && games[i].file) ? games[i].file : ""; }
int lume_game_is_comp(int i) { return (i >= 0 && i < nGames && games[i].comp) ? 1 : 0; }
void lume_set_rom_resolver(int (*fn)(const char*, const char*)) { romResolver = fn; }
int lume_feed_skipped(void) { return lastFeedSkipped; }
int lume_feed_pulados(int motivo) { return motivo >= 0 && motivo < LUME_PULADO_N ? pulados[motivo] : 0; }
const char* lume_game_capa_console(int i) { int p = i >= 0 && i < nGames ? games[i].plat : -1; return p == PL_PS1 ? "ps1" : p == PL_PS2 ? "ps2" : p == PL_PSP ? "psp" : ""; }
int lume_cover_own(int i) { return i >= 0 && i < nGames && games[i].capaPropria ? 1 : 0; }
// Nenhuma janela, menu ou teclado aberto: trocar a lista agora não atrapalha.
int lume_pode_recarregar(void) { return !janelaAberta() && !flOn && !emuModo; }   // no modo emulador a lista nova espera a saída
int lume_emu_modo(void) { return emuModo ? 1 : 0; }
int lume_selecionado(void) { return isGridTab(tab) && zone == Z_GRID && sel >= 0 && sel < nVis ? vis[sel] : -1; }
// Depois de trocar a lista: volta ao mesmo jogo, se ele continua nela.
void lume_selecionar(int g) {
    if (g < 0 || g >= nGames || !isGridTab(tab)) return;
    ensureFastGroups();
    for (int k = 0; k < nVis; k++) if (groupRep[vis[k]] == groupRep[g]) { sel = k; zone = Z_GRID; ensureVisible(); dirty = true; return; }
}
const char* lume_game_path(int i) { return (i >= 0 && i < nGames && games[i].path) ? games[i].path : ""; }
static void copyTxt(char* d, int n, const char* s) { int k = 0; if (s) while (s[k] && k < n - 1) { d[k] = s[k]; k++; } d[k] = 0; }
static bool sameTxt(const char* a, const char* b) { if (!b) b = ""; while (*a && *a == *b) { a++; b++; } return *a == *b; }
void lume_conta_ajuda(const char* text) { if (sameTxt(contaAjuda, text)) return; copyTxt(contaAjuda, sizeof contaAjuda, text); if (tab == TAB_SETTINGS) dirty = true; }
void lume_cloud_info(const char* account, const char* sync) {
    if (sameTxt(cloudVal[0], account) && sameTxt(cloudVal[1], sync)) return;
    copyTxt(cloudVal[0], 160, account); copyTxt(cloudVal[1], 160, sync); if (tab == TAB_SETTINGS) dirty = true;
}
void lume_lists_info(const char* text) { if (sameTxt(cloudVal[3], text)) return; copyTxt(cloudVal[3], 160, text); if (tab == TAB_SETTINGS) dirty = true; }
void lume_pair_show(const char* code, const char* url, const uint8_t* qr, int qrSize, const char* status) {
    if (pairOn && sameTxt(pairCode, code) && sameTxt(pairStatus, status) && pairQrN == qrSize && sameTxt(pairUrl, url)) return;
    pairOn = true; copyTxt(pairCode, sizeof pairCode, code); copyTxt(pairUrl, sizeof pairUrl, url); copyTxt(pairStatus, sizeof pairStatus, status);
    pairQrN = (qr && qrSize > 0 && qrSize <= 177) ? qrSize : 0; if (pairQrN) mcpy(pairQr, qr, (size_t)pairQrN * pairQrN);
    if (qrM.m) lume_free(qrM.m); qrM = Masc{0, 0, 0, 0};
    if (pairQrN) { int ms = 440 / (pairQrN + 8), l = ms * pairQrN; qrM = mascNova(l, l); if (qrM.m) for (int y = 0; y < l; y++) for (int x = 0; x < l; x++) qrM.m[y * l + x] = pairQr[y / ms * pairQrN + x / ms] ? 255 : 0; }   // 4 módulos de borda branca
    dirty = true;
}
void lume_pair_hide(void) { if (pairOn) { pairOn = false; dirty = true; } }
void lume_account_prompt(int show) { bool s = show != 0; if (s == acctOn) return; acctOn = s; actMenu = false; modal = false; dirty = true; }
int lume_account_prompt_open(void) { return acctOn ? 1 : 0; }
void lume_update_info(const char* text) { if (sameTxt(cloudVal[4], text)) return; copyTxt(cloudVal[4], 160, text); if (tab == TAB_SETTINGS) dirty = true; }
void lume_update_prompt(const char* version, const char* notes) {
    copyTxt(updVer, sizeof updVer, version); copyTxt(updNotes, sizeof updNotes, notes);
    updOn = true; updBtn = 0; actMenu = false; modal = false; dirty = true;
#ifdef LUME_LINUX
    updReinicia = false;
#endif
}
#ifdef LUME_LINUX
void lume_remote_prompt(const char* nome, const char* codigo) {
    if (!nome) { if (remOn) { remOn = false; dirty = true; } return; }
    if (remOn && sameTxt(remCod, codigo)) return;
    copyTxt(remNome, sizeof remNome, nome); copyTxt(remCod, sizeof remCod, codigo); remOn = true; remBtn = 1; dirty = true;
}
void lume_bartop_version(const char* v) { copyTxt(bartopVer, sizeof bartopVer, v); dirty = true; }
void lume_update_restart_prompt(const char* version) { lume_update_prompt(version, ""); updReinicia = true; }
#endif
int lume_update_prompt_open(void) { return updOn ? 1 : 0; }
const char* lume_sys_name(int s) { return (s >= 0 && s < nSys) ? PL_NAME[SYS_PL[s]] : ""; }
const char* lume_sys_folder(int s) { return (s >= 0 && s < nSys && SYS_FOLDER[s]) ? SYS_FOLDER[s] : ""; }
void lume_register_system(int sys, const char* name, const char*, const char* shortName, uint32_t rgb,
                          const char* coreName, const char* folder) {
    if (sys < 0 || sys >= LUME_SYS_MAX) return;
    int p = PL_RETRO0 + sys;
    PL_NAME[p] = sdup(name); PL_SHORT[p] = sdup(shortName); plRgb[p] = rgb ? rgb : 0xFFD246;
    SYS_PL[sys] = p; SYS_CORE[sys] = coreName ? sdup(coreName) : nullptr; SYS_FOLDER[sys] = sdup(folder);
    if (sys >= nSys) { for (int k = nSys; k < sys; k++) { SYS_PL[k] = PL_RETRO0 + k; if (!PL_NAME[PL_RETRO0 + k]) { PL_NAME[PL_RETRO0 + k] = PL_SHORT[PL_RETRO0 + k] = "?"; SYS_CORE[k] = nullptr; SYS_FOLDER[k] = "?"; } } nSys = sys + 1; }
    rebuildCons(); dirty = true;
}
void lume_system_info(int sys, const char* sub) {
    if (sys < 0 || sys >= LUME_SYS_MAX) return;
    SYS_SUB[sys] = (sub && *sub) ? sdup(sub) : nullptr; dirty = true;
}
void lume_set_system_art(int sys, const uint8_t* rgba, int w, int h) {
    if (sys < 0 || sys >= LUME_SYS_MAX || !rgba || w <= 0 || h <= 0) return;
    imgFree(sysArt[sys]); imgFree(sysArtFit[sys]); sysArt[sys] = imgFromRGBA(rgba, w, h); dirty = true;
}
void lume_set_rom_hint(const char* text) { int n = 0; if (text) while (text[n] && n < 298) { romHint[n] = text[n]; n++; } romHint[n] = 0; dirty = true; }

// ---------------------------------------------------------------- busca
const char* lume_search_text(void) { return searchQ; }

// ---------------------------------------------------------------- configurações
int lume_setting(const char* key) { return settingVal(key); }
int lume_setting_count(const char* key) { int i = setIdx(key); return i < 0 ? 0 : SETTINGS[i].n; }
const char* lume_setting_label(const char* key) { int i = setIdx(key); return i < 0 ? "" : SETTINGS[i].label; }
const char* lume_setting_choice(const char* key, int v) { int i = setIdx(key); return (i < 0 || v < 0 || v >= SETTINGS[i].n) ? "" : SETTINGS[i].ch[v]; }
void lume_setting_set(const char* key, int v) {
    int i = setIdx(key); if (i < 0 || v < 0 || v >= SETTINGS[i].n || SETTINGS[i].value == v) return;
    SETTINGS[i].value = v; ajusteMudou(i); dirty = true;
}
int lume_settings_dirty(void) { int d = settingsDirty ? 1 : 0; settingsDirty = false; return d; }
int lume_settings_dump(char* out, int cap) { // "chave=valor\n"
    SB t; int n = 0;
    for (int i = 0; i < NSET; i++) {
        t.clear(); t.s(SETTINGS[i].key).s("=").i(SETTINGS[i].value).s("\n");
        if (n + t.n >= cap) break; mcpy(out + n, t.b, t.n); n += t.n;
    }
    if (n < cap) out[n] = 0;
    return n;
}
void lume_settings_load(const char* text, int len) {
    const char* p = text; const char* e = text + len;
    while (p < e) {
        const char* ls = p; while (p < e && *p != '\n') p++;
        const char* eq = ls; while (eq < p && *eq != '=') eq++;
        if (eq < p) {
            char k[40]; int kn = 0; for (const char* q = ls; q < eq && kn < 39; q++) k[kn++] = *q; k[kn] = 0;
            int v = 0; for (const char* q = eq + 1; q < p && *q >= '0' && *q <= '9'; q++) v = v * 10 + (*q - '0');
            int i = setIdx(k); if (i >= 0 && v < SETTINGS[i].n) SETTINGS[i].value = v;
        }
        if (p < e) p++;
    }
    rebuildCons(); applyGrid(); dirty = true;
}

// ---------------------------------------------------------------- telas durante o jogo
uint32_t* lume_framebuffer(void) { return FB; }
void lume_invalidate(void) { dirty = true; tudoSujo = true; }
void lume_draw_loading(const char* title, const char* sub) { T = &TEMAS[settingVal("tema") ? 1 : 0]; quadroInicio(); desenhaEspera(title, sub); quadroSobre(); }
// Contador no canto de cima à esquerda (FPS e temperatura). Ocupa no máximo 760x130 a partir de (24, 20).
void lume_draw_hud(const char* line1, const char* line2) {
    if (!line1 || !*line1) return; T = &TEMAS[0]; quadroInicio(); bool d = line2 && *line2; int w = imin(740, imax(textW(LF_M24, line1), d ? textW(LF_R24, line2) : 0) + 44), h = d ? 88 : 52, x = 36, y = 32;
    fillRound(x, y, w, h, 18, withA(T->carvao, 205)); drawTextFit(LF_M24, x + 22, d ? y + 10 : textYCenter(LF_M24, y, h), line1, T->texto, w - 40); if (d) drawTextFit(LF_R24, x + 22, y + 46, line2, T->apoio, w - 40); quadroSobre();
}
void lume_draw_osd(const char* text) {
    if (!text || !*text) return; T = &TEMAS[0]; quadroInicio(); int w = imin(textW(LF_M24, text) + 90, 976 - MX()), h = 56, x = SW - w - MX(), y = 48;
    fillRound(x, y, w, h, 28, withA(T->chapa, 240)); drawIcone(IC_CERTO, x + 36, y + h / 2, 26, T->luz, 28); drawTextFit(LF_M24, x + 62, textYCenter(LF_M24, y, h), text, T->texto, w - 88); quadroSobre();
}
#ifdef LUME_LINUX
// Bartop: painel do Spotify à direita, por cima do menu e do jogo (linux/app/compat/lume_spotify.h). A página do Spotify
// (imagem do Chrome sem janela) ocupa quase toda a altura; o teclado aparece no pé da tela, também à direita.
// Ampliado (R3): a página deitada no meio da tela, quase do tamanho dela.
static void spotPainelArea(int grande, int* x, int* y, int* w, int* h) {
    int iw, ih; lume_spot_imagem_tam(grande, &iw, &ih); *w = iw + 32; *h = 56 + ih + 16;
    *x = grande ? (SW - *w) / 2 : SW - *w - 24; *y = (SH - *h) / 2;
}
static void spotTecladoArea(int* x, int* y, int* w, int* h) { *w = tecladoLarg() + 48; *h = 56 + 5 * (TEC_H + TEC_G) + 16; *x = SW - *w - 24; *y = SH - *h - 24; }
void lume_spotify_area(int teclado, int grande, int* x, int* y, int* w, int* h) {
    spotPainelArea(grande, x, y, w, h); if (!teclado) return;
    int kx, ky, kw, kh; spotTecladoArea(&kx, &ky, &kw, &kh);
    int x1 = imax(*x + *w, kx + kw), y1 = imax(*y + *h, ky + kh); *x = imin(*x, kx); *y = imin(*y, ky); *w = x1 - *x; *h = y1 - *y;
}
void lume_draw_spotify(const uint32_t* img, const char* aviso, int px, int py, int grande, int teclado, int kbPag, int kbLin, int kbCol) {
    T = &TEMAS[0]; quadroInicio(); int x, y, w, h; spotPainelArea(grande, &x, &y, &w, &h); const int ix = x + 16, iy = y + 56;
    int IW, IH, PW, PH; lume_spot_imagem_tam(grande, &IW, &IH); lume_spot_pagina(grande, &PW, &PH);
    fillRound(x, y, w, h, 26, withA(T->carvao, 246)); strokeRound(x, y, w, h, 26, 2, withA(T->luz, 160));
    int tx = drawText(LF_M24, x + 24, y + 14, "Spotify", T->luz);
    drawTextFit(LF_R24, tx + 24, y + 14, teclado ? "Teclado aberto: Bola fecha" : grande ? "X clica  ·  Triângulo teclado  ·  Quadrado toca  ·  Bola volta  ·  R3 volta ao painel" : "X clica  ·  Triângulo teclado  ·  Quadrado toca  ·  R3 amplia", T->apoio, x + w - 24 - tx - 24);
    if (!img) { fillRect(ix, iy, IW, IH, T->carvao); drawTextFitC(LF_M28, ix + IW / 2, iy + IH / 2 - 18, aviso && *aviso ? aviso : "Abrindo o Spotify…", T->texto, IW - 48); }
    quadroSobre();
    if (img) for (int r = 0; r < IH && iy + r < SH; r++) {
        if (iy + r < 0) continue; u32* d = FB + (size_t)(iy + r) * SW + ix; const uint32_t* s = img + (size_t)r * IW;
        for (int k = 0; k < IW; k++) d[k] = s[k] | 0xFF000000u;
    }
    quadroInicio();
    if (img && !teclado) {   // ponteiro: bolinha clara com borda escura, visível em fundo claro e escuro
        int cx = ix + px * IW / PW, cy = iy + py * IH / PH;
        fillRound(cx - 13, cy - 13, 26, 26, 13, withA(T->carvao, 230)); fillRound(cx - 9, cy - 9, 18, 18, 9, T->luz);
    }
    if (teclado) {
        int kx, ky, kw, kh; spotTecladoArea(&kx, &ky, &kw, &kh);
        fillRound(kx, ky, kw, kh, 26, withA(T->carvao, 250)); strokeRound(kx, ky, kw, kh, 26, 2, withA(T->luz, 160));
        drawTextFit(LF_R24, kx + 24, ky + 14, "X escreve  ·  Quadrado apaga  ·  L1 maiúsculas  ·  R1 símbolos  ·  Bola fecha", T->apoio, kw - 48);
        Tecla5 U[5]; for (int k = 0; k < 5; k++) U[k] = Tecla5{lume_spot_especial(kbPag, k), k * 2, k * 2 + 2, -1, k == 4};
        tecladoDesenha(kx + 24, ky + 56, LUME_SPOT_TECLAS[kbPag], U, 5, kbLin, kbLin == 4 ? kbCol / 2 * 2 : kbCol);
    }
    quadroSobre();
}
#endif

// ---- Comunidade: dados vindos do app (lume_comunidade.cpp)
void lume_comm_ui_begin(int estado, const char* aviso) { commEst = estado; scpy(commAviso, sizeof commAviso, aviso); nCommSalas = 0; nCommMsgs = 0; nCommRegras = 0; }
void lume_comm_ui_rule(const char* t) { if (nCommRegras < COMM_REGRAS) scpy(commRegras[nCommRegras++], 300, t); }
void lume_comm_ui_room(const char* nome, const char* tema, int aqui, int total) {
    if (nCommSalas >= COMM_SALAS) return; CommSala& s = commSalas[nCommSalas++];
    scpy(s.nome, sizeof s.nome, nome); scpy(s.tema, sizeof s.tema, tema); s.aqui = aqui; s.total = total;
}
void lume_comm_ui_msg(const char* nick, const char* texto, const char* quando, int minha) {
    if (nCommMsgs >= COMM_MSGS) return; CommMsg& m = commMsgs[nCommMsgs++];
    scpy(m.nick, sizeof m.nick, nick); scpy(m.texto, sizeof m.texto, texto); scpy(m.quando, sizeof m.quando, quando); m.minha = minha;
}
void lume_comm_ui_end(void) { if (commAberta >= nCommSalas) commAberta = -1; if (tab == TAB_COMM) dirty = true; }
int lume_comm_ui_visible(void) { return tab == TAB_COMM; }
int lume_comm_ui_room_open(void) { return commAberta; }
const char* lume_comm_ui_text(void) { return commEnviar; }

#ifdef LUME_LINUX
int lume_screen_width(void) { return SW; }
// Wi-Fi: dados vindos de lume_wifi.cpp
void lume_wifi_ui_linha(const char* t) { if (!sameTxt(wifiLinha, t)) { copyTxt(wifiLinha, sizeof wifiLinha, t); if (tab == TAB_SETTINGS) dirty = true; } }
void lume_wifi_ui_comeco(void) { nWifi = 0; }
void lume_wifi_ui_rede(const char* id, const char* nome, int forca, int senha, int salva, int ligada) {
    if (nWifi >= WIFI_MAX) return; WifiRede& r = wifiRedes[nWifi++];
    copyTxt(r.id, sizeof r.id, id); copyTxt(r.nome, sizeof r.nome, nome); r.forca = forca; r.senha = senha; r.salva = salva; r.ligada = ligada;
}
void lume_wifi_ui_pronto(const char* aviso) { wifiOcupado = false; copyTxt(wifiAviso, sizeof wifiAviso, aviso); if (wifiOn) dirty = true; }
const char* lume_wifi_ui_id(void) { return wifiId; }
const char* lume_wifi_ui_nome(void) { return wifiNome; }
const char* lume_wifi_ui_senha(void) { return wifiSenha; }
int lume_wifi_ui_aberta(void) { return wifiOn; }
// Controles sem fio: dados vindos de lume_controles.cpp. Só redesenha se a lista mudou (ela chega a cada 3 s com a janela aberta).
static Controle ctlNovos[CTL_MAX]; static int nCtlNovos = 0;
void lume_controles_ui_comeco(void) { nCtlNovos = 0; }
void lume_controles_ui_um(const char* id, const char* nome, int ligado, int bateria) {
    if (nCtlNovos >= CTL_MAX) return; Controle& c = ctlNovos[nCtlNovos++];
    copyTxt(c.id, sizeof c.id, id); copyTxt(c.nome, sizeof c.nome, nome); c.ligado = ligado; c.bateria = bateria;
}
void lume_controles_ui_fim(int temPlaca) {
    bool mudou = nCtl != nCtlNovos; int lig = 0;
    for (int i = 0; i < nCtlNovos; i++) {
        const Controle &a = ctls[i], &b = ctlNovos[i]; lig += b.ligado != 0;
        if (!mudou && (!sameTxt(a.id, b.id) || !sameTxt(a.nome, b.nome) || a.ligado != b.ligado || a.bateria != b.bateria)) mudou = true;
    }
    if (mudou) { for (int i = 0; i < nCtlNovos; i++) ctls[i] = ctlNovos[i]; nCtl = nCtlNovos; }
    SB t; t.clear(); if (!temPlaca) t.s("Sem Bluetooth"); else if (lig) t.i(lig).s(lig > 1 ? " conectados" : " conectado"); else t.s("Parear");
    if (!sameTxt(ctlLinha, t.b)) { copyTxt(ctlLinha, sizeof ctlLinha, t.b); mudou = true; }
    if (mudou && (ctlOn || tab == TAB_SETTINGS)) dirty = true;
}
void lume_controles_ui_pronto(const char* aviso) { ctlOcupado = false; copyTxt(ctlAviso, sizeof ctlAviso, aviso); if (ctlOn) dirty = true; }
const char* lume_controles_ui_id(void) { return ctlId; }
int lume_controles_ui_aberta(void) { return ctlOn; }
#endif

// ---------------------------------------------------------------- app: relógio, sons, favoritos, quadro
void lume_set_clock(int min) { if (min != relogio) { relogio = min; dirty = true; } }
int lume_take_sound(void) { if (!nSom) return -1; int s = sons[0]; for (int i = 1; i < nSom; i++) sons[i - 1] = sons[i]; nSom--; return s; }
void lume_fav_load(const char* t, int len) {      // um número em hexadecimal por linha
    nFav = 0; u64 v = 0; int d = 0;
    for (int i = 0; i <= len; i++) { char c = i < len ? t[i] : '\n'; int h = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1; if (h >= 0) { v = v * 16 + h; d++; } else { if (d == 16 && nFav < FAV_MAX && favAcha(v) < 0) favs[nFav++] = v; v = 0; d = 0; } }
    dirty = true;
}
int lume_fav_dump(char* out, int cap) { int n = 0; for (int i = 0; i < nFav && n + 18 < cap; i++) { for (int s = 60; s >= 0; s -= 4) out[n++] = "0123456789abcdef"[(favs[i] >> s) & 15]; out[n++] = '\n'; } if (n < cap) out[n] = 0; return n; }
int lume_fav_dirty(void) { int d = favSujo; favSujo = false; return d; }
void lume_set_parallel(int (*fn)(void (*)(int, void*), int, void*)) { paraleloFn = fn; }
void lume_set_level(int n) { n = iclamp(n, 0, 3); if (n != nivel) { nivel = n; dirty = true; } }
int lume_dirty_area(int* x, int* y, int* w, int* h) { if (!sujoPx) return 0; *x = sujoX0; *y = sujoY0; *w = sujoX1 - sujoX0; *h = sujoY1 - sujoY0; return sujoPx; }
void lume_set_wordmark(const uint8_t* rgba, int w, int h) { lume_free(nomeLume.m); nomeLume = Masc{0, 0, 0, 0}; if (!rgba || w <= 0 || h <= 0) return; nomeLume = mascNova(w, h); if (nomeLume.m) for (int i = 0; i < w * h; i++) nomeLume.m[i] = rgba[i * 4 + 3]; }
uint32_t* lume_opening(int ms, int saiMs) { T = &TEMAS[settingVal("tema") ? 1 : 0]; quadroInicio(); desenhaAbertura(ms, saiMs); quadroFim(); return FB; }
void lume_opening_end(void) { subidaMs = 0; animPoe(entraA, 1); trocouAba = false; dirty = true; }
int lume_menu_rows(const LumeMenu* m) { return mjCabe(m); }
void lume_draw_game_menu(const LumeMenu* m) { const Tema* t = T; T = &TEMAS[0]; quadroInicio(); desenhaMenuJogo(m); if (m->fundo) quadroFim(); else quadroSobre(); T = t; }
void lume_menu_begin(void) { tudoSujo = true; }

uint32_t* lume_render(void) { desenhaTudo(); dirty = false; bgDirty = false; bgLastMs = nowMs; return FB; }

} // extern "C"
