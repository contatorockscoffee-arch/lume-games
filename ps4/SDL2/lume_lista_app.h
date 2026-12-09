// A lista do servidor dentro do app: busca, troca na tela sem reabrir e aviso ao servidor do que chegou. Incluído só pelo main.cpp
// (usa as funções dele). O que grava e confere no disco está em lume_lista.h.
#pragma once
#include "lume_lista.h"
#define LISTAS_DIR DATA_DIR "/listas"
#ifdef LUME_LINUX
#define LISTA_INTERVALO (5u * 60u * 1000u)
#else
#define LISTA_INTERVALO (10u * 60u * 1000u)
#endif
enum { FONTE_ANTIGA = 0, FONTE_GERAL, FONTE_CONTA, FONTE_OFICIAL_ANTIGA };   // ANTIGA: FEEDS; OFICIAL_ANTIGA: gravada por versão anterior do app
struct ListaFonte { int tipo; LumeListaMarca m; char pasta[300]; };
static ListaFonte listaFonte;              // a que está na tela
static char listaConta[96] = "";           // conta da lista que está na tela
static int listaItens = 0;
static volatile int listaResultado = 1;    // última busca (LUME_LISTA_*); 1 = ainda não buscou ou chegou lista nova
static volatile int listaBuscou = 0;       // a busca da abertura terminou
static SDL_mutex* listaMtx = nullptr;      // uma busca por vez
static char avisoCorpo[700] = "", avisoPasta[300] = ""; static volatile int avisoPendente = 0;   // protegidos por mtx

static int listaPegar(void*, const char* c, int conta, const char* etag, LumeRecebe r, void* u) { return lume_cloud_baixar(c, conta, etag, r, u, nullptr, 0); }
static void listaIniciar() { listaMtx = SDL_CreateMutex(); sceKernelMkdir(LISTAS_DIR, 0777); }

// Qual lista mostrar com o que está no disco: a da conta; sem ela, a geral; sem nada publicado, as de antes.
static void listaEscolher(ListaFonte& f, char* conta, int cn) {
    memset(&f, 0, sizeof f); lume_cloud_conta(conta, cn);
    if (conta[0]) {
        lume_lista_pasta(LISTAS_DIR, conta, f.pasta, sizeof f.pasta);
        if (lume_lista_guardada(f.pasta, conta, &f.m)) { f.tipo = f.m.versao > 0 ? FONTE_CONTA : FONTE_ANTIGA; return; }
    }
    lume_lista_pasta(LISTAS_DIR, "", f.pasta, sizeof f.pasta);
    if (lume_lista_guardada(f.pasta, "", &f.m)) { f.tipo = f.m.versao > 0 ? FONTE_GERAL : FONTE_ANTIGA; return; }
    int ml = 0; char* marca = readFile(CATALOGO_OFICIAL_MARCA, &ml); int v = marca ? lume_oficial_versao(marca, ml) : 0; free(marca);
    if (v > 0) { f.tipo = FONTE_OFICIAL_ANTIGA; f.m.versao = v; }
}
static bool listaUsaFeeds() { ListaFonte f; char c[96]; listaEscolher(f, c, sizeof c); return f.tipo == FONTE_ANTIGA; }

// Lê a lista do disco para a interface (entre lume_begin_catalog e lume_end_catalog).
static void listaCarregar() {
    char path[700]; listaItens = 0;
    listaEscolher(listaFonte, listaConta, sizeof listaConta);
    if (listaFonte.tipo != FONTE_ANTIGA) {
        for (int i = 0; i < LUME_OFICIAL_N; i++) {
            if (listaFonte.tipo == FONTE_OFICIAL_ANTIGA) { char nome[64]; lume_oficial_arquivo(LUME_OFICIAL_LISTAS[i].nome, nome, sizeof nome); snprintf(path, sizeof path, DATA_DIR "/%s", nome); }
            else lume_lista_caminho(listaFonte.pasta, listaFonte.m.rodada, LUME_OFICIAL_LISTAS[i].nome, path, sizeof path);
            int len = 0; char* json = readFile(path, &len); if (!json) continue;
            listaItens += lume_add_feed(json, len, LUME_OFICIAL_LISTAS[i].kind); free(json);
        }
    } else for (int f = 0; f < NFEEDS; f++) {
        int len = 0; snprintf(path, sizeof path, DATA_DIR "/%s", FEEDS[f].name); char* json = readFile(path, &len);
        if (!json) { snprintf(path, sizeof path, ASSETS "misc/%s", FEEDS[f].name); json = readFile(path, &len); }
        if (json) { listaItens += lume_add_feed(json, len, FEEDS[f].kind); free(json); }
    }
    printf("[lume] lista %s: versao %d, %d itens\n", listaFonte.tipo == FONTE_CONTA ? "da conta" : listaFonte.tipo ? "geral" : "de antes", listaFonte.m.versao, listaItens);
    if (listaConta[0] && listaFonte.m.conta[0]) {   // conta ao servidor o que este aparelho mostra de verdade
        static const char* const M[LUME_PULADO_N] = {"console desconhecido", "sem emulador neste aparelho", "sem nome de arquivo", "lista grande demais"};
#ifdef LUME_LINUX
        const char* tipo = "bartop";
#else
        const char* tipo = "ps4";
#endif
        SDL_LockMutex(mtx);
        int n = snprintf(avisoCorpo, sizeof avisoCorpo, "{\"marca\":\"%s\",\"versao\":%d,\"itens\":%d,\"tipo\":\"%s\",\"pulados\":[", listaFonte.m.marca, listaFonte.m.versao, listaItens, tipo);
        for (int i = 0, k = 0; i < LUME_PULADO_N; i++) if (lume_feed_pulados(i)) n += snprintf(avisoCorpo + n, sizeof avisoCorpo - n, "%s{\"motivo\":\"%s\",\"total\":%d}", k++ ? "," : "", M[i], lume_feed_pulados(i));
        snprintf(avisoCorpo + n, sizeof avisoCorpo - n, "]}"); snprintf(avisoPasta, sizeof avisoPasta, "%s", listaFonte.pasta); avisoPendente = 1;
        SDL_UnlockMutex(mtx);
    }
#if !LUME_CLEAN_BUILD
    sceKernelMkdir(ROM_LISTS_DIR, 0777);
    int nr = 0, nl = loadRomLists(&nr); char li[160];
    if (nl) snprintf(li, sizeof li, "%d %s  \xE2\x80\xA2  %d ROMs", nl, nl == 1 ? "lista" : "listas", nr); else snprintf(li, sizeof li, "Cruz adiciona um link");
    lume_lists_info(li);
#else
    lume_lists_info("Desativado nesta build de manutenção");
#endif
}

// Aviso "recebi a versão tal". Uma vez por lista: o que já foi avisado fica anotado na pasta dela.
static void listaAvisar() {
    char corpo[700], p[340];
    SDL_LockMutex(mtx); snprintf(corpo, sizeof corpo, "%s", avisoCorpo); snprintf(p, sizeof p, "%s/avisado", avisoPasta); avisoPendente = 0; SDL_UnlockMutex(mtx);
    int l = 0; char* ja = readFile(p, &l); bool igual = ja && !strcmp(ja, corpo); free(ja); if (igual) return;
    char why[200] = ""; int s = lume_cloud_api("POST", "/conta/catalogo/recebido", corpo, nullptr, nullptr, why, sizeof why);
    if (s >= 200 && s < 300) writeFileAtomic(p, corpo, (int)strlen(corpo));
    else if (s < 0 || s >= 500) avisoPendente = 1;   // tenta de novo na próxima volta
}

// Roda fora do laço principal. true = o servidor respondeu.
static bool listaBuscar(bool abrindo) {
    SDL_LockMutex(listaMtx);
    char conta[96] = "", pasta[300] = ""; int r = LUME_LISTA_NAO_TEM; LumeListaMarca m;
    if (lume_cloud_conta(conta, sizeof conta)) {
        lume_lista_pasta(LISTAS_DIR, conta, pasta, sizeof pasta);
        r = lume_lista_buscar(pasta, conta, abrindo, listaPegar, nullptr, &coverPaused);
        if (r == LUME_LISTA_RECUSADA) { SDL_Delay(3000); r = lume_lista_buscar(pasta, conta, abrindo, listaPegar, nullptr, &coverPaused); }   // uma recusa só pode ser engano
        if (r == LUME_LISTA_RECUSADA) lume_lista_recusar(pasta);
    }
    // sem conta, sessão recusada, servidor antigo ou nada guardado da conta: a lista geral
    if (!conta[0] || r == LUME_LISTA_RECUSADA || r == LUME_LISTA_NAO_TEM || (r == LUME_LISTA_SEM_REDE && !lume_lista_guardada(pasta, conta, &m))) {
        lume_lista_pasta(LISTAS_DIR, "", pasta, sizeof pasta);
        int g = lume_lista_buscar(pasta, "", abrindo, listaPegar, nullptr, &coverPaused);
        if (r != LUME_LISTA_RECUSADA) r = g;
    }
    listaResultado = r; listaBuscou = 1;
    ListaFonte f; char c[96]; listaEscolher(f, c, sizeof c);   // o que vale no disco é o que está na tela?
    if (f.tipo != listaFonte.tipo || strcmp(f.m.marca, listaFonte.m.marca) || f.m.rodada != listaFonte.m.rodada || strcmp(c, listaConta)) listaPronta = 1;
    SDL_UnlockMutex(listaMtx);
    printf("[lume] busca da lista: %d\n", r);
    return r >= 0 || r == LUME_LISTA_RECUSADA;
}

// Menu aberto: pergunta de tempos em tempos, ao voltar de um jogo e ao trocar de conta. Nunca com jogo aberto.
static int listaVigia(void*) {
    uint32_t ultima = SDL_GetTicks(), espera = LISTA_INTERVALO, avisoEm = 0;
    for (;;) {
        SDL_Delay(1000);
        if (coverPaused || lume_emu_modo()) continue;   // jogo aberto ou modo emulador: nada de rede da lista
        if (!listaBuscou) { ultima = SDL_GetTicks(); continue; }   // a busca da abertura (workerMain) ainda não terminou
        if (avisoPendente && lume_cloud_linked() && SDL_GetTicks() >= avisoEm && httpInit()) { avisoEm = SDL_GetTicks() + 60000; listaAvisar(); }
        if (listaResultado == LUME_LISTA_SEM_REDE && espera == LISTA_INTERVALO) espera = 30000;   // sem internet: tenta logo e vai espaçando
        uint32_t passou = SDL_GetTicks() - ultima;
        if (!(listaPedida == 2 || (listaPedida == 1 && passou > 60000) || passou > espera) || !httpInit()) continue;
        listaPedida = 0; bool ok = listaBuscar(false); ultima = SDL_GetTicks();
        espera = ok || espera * 2 >= LISTA_INTERVALO ? LISTA_INTERVALO - (ok ? 0 : 1) : espera * 2;
    }
    return 0;
}

// Troca a lista com o app aberto. A fila de downloads acompanha: item que saiu da lista continua nela.
static void listaTrocar(bool vazia = false) {   // vazia: modo emulador, fica só a biblioteca de ROMs
    listaPronta = 0;
    int emu = emuSys, marcado = lume_selecionado(); char url[2000] = ""; if (marcado >= 0) snprintf(url, sizeof url, "%s", lume_game_is_rom(marcado) ? lume_game_path(marcado) : lume_game_pkg_url(marcado));
    bool daBiblioteca = marcado >= 0 && lume_game_is_rom(marcado);
    struct Fila { char *url, *titulo, *id, *arquivo; int sys; }; static Fila fila[256];
    SDL_LockMutex(dlMtx);
    for (int i = 0; i < nDl; i++) { int g = dls[i].game; fila[i] = {strdup(lume_game_pkg_url(g)), strdup(lume_game_title(g)), strdup(lume_game_title_id(g)), strdup(lume_game_file(g)), lume_game_is_romdl(g) ? lume_game_sys(g) : -1}; }
    unloadConsoleRoms(); decFlush(false); decForgetFrom(0);
    SDL_LockMutex(mtx); nReady = 0; nJobs = 0; jobHashClear(); SDL_UnlockMutex(mtx);   // capas da lista que saiu não baixam mais
    lume_begin_catalog(); if (vazia) listaItens = 0; else listaCarregar();
    for (int i = 0; i < nDl; i++) {
        Fila& q = fila[i]; int g = q.url && *q.url ? lume_find_game_by_url(q.url) : -1;
        if (g < 0 && !dls[i].removed) g = lume_add_avulso(q.url, q.titulo, q.id, q.sys, q.arquivo);
        dls[i].game = g; dls[i].changed = g >= 0 && !dls[i].removed;
        free(q.url); free(q.titulo); free(q.id); free(q.arquivo);
    }
    SDL_UnlockMutex(dlMtx);
    lume_end_catalog(); syncDownloadsToUi();
    bool leu = false; for (int g, a; (a = lume_take_action(&g)) != LUME_ACT_NONE;) if (a == LUME_ACT_CONSOLE_OPEN) { loadConsoleRoms(g, false); leu = true; }   // os jogos que a aba aberta mostra
    if (!leu && emu >= 0) loadConsoleRoms(emu, false);
    if (url[0] && daBiblioteca) { for (int g = lume_game_count() - 1; g >= 0 && lume_game_is_rom(g); g--) if (!strcmp(lume_game_path(g), url)) { lume_selecionar(g); break; } }
    else if (url[0]) lume_selecionar(lume_find_game_by_url(url));
    queueAllMissingCoverJobs();
    SDL_LockMutex(mtx); coverJobsAdded += nJobs; wTotal = wDone + nJobs; SDL_UnlockMutex(mtx);
}

// Ajustes > Conta Lume: como está a lista. Curto o bastante para caber em duas linhas; o e-mail não aparece na tela (COMPATIBILITY-CONTRACT.md).
static void listaTexto(char* curto, int cn, char* longo, int ln) {
    const char* st = listaPronta ? "Lista nova chegando" : !listaBuscou ? "Conferindo a lista" : listaResultado == LUME_LISTA_RECUSADA ? "Entre de novo na conta" : listaResultado < 0 ? "Sem internet, lista guardada" : "Lista em dia";
    snprintf(curto, cn, "%s", st);
    int n = snprintf(longo, ln, "%s: %d %s.", st, listaItens, listaItens == 1 ? "item" : "itens");
#ifdef LUME_LINUX
    if (n < ln) n += snprintf(longo + n, ln - n, " O Bartop recebe só as ROMs.");
#endif
    if (listaFonte.tipo == FONTE_CONTA && listaFonte.m.de[0] && n < ln) n += snprintf(longo + n, ln - n, " Quem muda a lista é a sua conta principal.");
    int s = lume_feed_pulados(LUME_PULADO_EMULADOR), c = lume_feed_pulados(LUME_PULADO_CONSOLE), o = lume_feed_pulados(LUME_PULADO_ARQUIVO) + lume_feed_pulados(LUME_PULADO_LIMITE);
    if (s + c + o && n < ln) snprintf(longo + n, ln - n, " Fora daqui: %d sem emulador, %d de console desconhecido, %d por outro motivo.", s, c, o);
}
