// O lado do app na interface nova: mostrar o quadro, medir e economizar, capas grandes, abertura, sons, favoritos e relógio.
// Incluído por main.cpp (usa a janela, o controle e os arquivos de lá). As contas ficam em lume_fluidez.h.
#pragma once

// ---- ajudantes que pintam a tela em pedaços. Dormem de verdade quando a tela está parada ou há um jogo aberto.
#ifdef LUME_LINUX
static const int GRUPO_N = 1;      // Pentium G2030: dois núcleos
#else
static const int GRUPO_N = 3;
#endif
static LumeGrupo grupo; static SDL_sem* grupoSem = nullptr; static int grupoDormindo = 0; static bool grupoLigado = false;
static int grupoMain(void*) {
    uint32_t ult = SDL_GetTicks();
    for (;;) {
        if (lume_grupo_passo(&grupo)) { ult = SDL_GetTicks(); continue; }
        if (SDL_GetTicks() - ult < 120) { sceKernelUsleep(150); continue; }       // em movimento: acorda em menos de um quadro
        __atomic_add_fetch(&grupoDormindo, 1, __ATOMIC_ACQ_REL); SDL_SemWait(grupoSem); ult = SDL_GetTicks();
    }
    return 0;
}
static int grupoRoda(void (*fn)(int, void*), int n, void* dado) {
    lume_grupo_abre(&grupo, fn, n, dado);
    for (int d = __atomic_exchange_n(&grupoDormindo, 0, __ATOMIC_ACQ_REL); d > 0; d--) SDL_SemPost(grupoSem);
    while (lume_grupo_passo(&grupo)) {}
    // 2.6.1: esperar o último pedaço girando sem parar travava o PS4 antes da primeira imagem (2.6.0): lá um ajudante de
    // prioridade menor no mesmo núcleo não volta a rodar enquanto esta thread gira. Gira pouco e depois dorme, para ele terminar.
    for (int k = 0; !lume_grupo_pronto(&grupo, n); k++) { if (k < 64) __builtin_ia32_pause(); else sceKernelUsleep(50); }
    return 1;
}
static void grupoInicia() {
    grupoSem = SDL_CreateSemaphore(0); int ok = 0;
    if (grupoSem) for (int i = 0; i < GRUPO_N; i++) if (SDL_CreateThreadWithStackSize(grupoMain, "lume-tela", 512 << 10, nullptr)) ok++;
    if (ok) { grupoLigado = true; lume_set_parallel(grupoRoda); }
    printf("[lume] tela pintada por %d threads\n", ok + 1);
}

// ---- mostrar: copia só o que mudou para a tela do sistema
static LumeTelas telasSis; static LumeTempos tempos; static LumeEconomia economia; static uint32_t temposT0 = 0;
static float msDe(uint64_t a, uint64_t b) { return (float)((b - a) * 1000.0 / SDL_GetPerformanceFrequency()); }
#ifdef LUME_LINUX
// Tela de outro tamanho: amplia ou reduz só a parte que mudou, dividida entre as threads.
static LumeEscala escala; static SDL_Surface* escalaWs; static int escalaA[4];
static void escalaFaixa(int i, void*) {
    int n = 16, h = escalaA[3] - escalaA[2], a = escalaA[2] + h * i / n, b = escalaA[2] + h * (i + 1) / n;
    lume_escala_faz(&escala, (const uint32_t*)frame->pixels, frame->pitch / 4, (uint32_t*)escalaWs->pixels, escalaWs->pitch / 4, escalaA[0], escalaA[1], a, b);
}
static bool mostraEscalado(SDL_Surface* ws) {
    const SDL_PixelFormat *f = frame->format, *w = ws->format; if (w->BytesPerPixel != 4 || f->Rmask != w->Rmask || f->Gmask != w->Gmask || f->Bmask != w->Bmask || SDL_MUSTLOCK(ws)) return false;
    SDL_Rect r = {0, 0, ws->w, ws->h}; if (!lume_linux_esticar) r = lume_linux_fit(frame->w, frame->h, ws->w, ws->h);
    if (!lume_escala_monta(&escala, frame->w, frame->h, r.x, r.y, r.w, r.h)) return false;
    LumeArea a = lume_telas_copia(&telasSis, ws->pixels, frame->w, frame->h); if (a.x1 <= a.x0 || a.y1 <= a.y0) return true;
    if (a.x1 - a.x0 == frame->w && a.y1 - a.y0 == frame->h) SDL_FillRect(ws, nullptr, 0);      // faixas pretas
    lume_escala_trecho(a.x0, a.x1, frame->w, r.w, &escalaA[0], &escalaA[1]); lume_escala_trecho(a.y0, a.y1, frame->h, r.h, &escalaA[2], &escalaA[3]); escalaWs = ws;
    if (grupoLigado) grupoRoda(escalaFaixa, 16, nullptr); else for (int i = 0; i < 16; i++) escalaFaixa(i, nullptr);
    return true;
}
#endif
static void mostraQuadro() {
    SDL_Surface* ws = SDL_GetWindowSurface(window); if (!ws) return;
#ifdef LUME_LINUX
    lume_linux_foto(frame);      // lume-botao foto
    if (ws->w != frame->w || ws->h != frame->h) { if (!mostraEscalado(ws)) lume_linux_blit_menu(frame, ws); return; }
#endif
    LumeArea a = lume_telas_copia(&telasSis, ws->pixels, frame->w, frame->h); SDL_Rect r = {a.x0, a.y0, a.x1 - a.x0, a.y1 - a.y0}, d = r;
    if (r.w > 0 && r.h > 0) SDL_BlitSurface(frame, &r, ws, &d);
}
static void entrega();       // main.cpp: manda para a TV (e para o computador conectado)
// "Medir a fluidez" em Ajustes: uma linha a cada 10 s de movimento no registro do Lume. Só números.
static void temposAnota(float ms) {
    if (!lume_setting("tempos")) { tempos.n = 0; temposT0 = 0; return; }
    uint32_t t = SDL_GetTicks(); if (!temposT0) { lume_tempos_zera(&tempos); temposT0 = t; }
    lume_tempos_poe(&tempos, ms); if (t - temposT0 < 10000) return;
    char l[200]; snprintf(l, sizeof l, "quadros %u  mediana %.1f ms  p99 %.1f ms  pior %.1f ms  economia %d\n", tempos.n, lume_tempos_corte(&tempos, .5f), lume_tempos_corte(&tempos, .99f), tempos.pior, economia.nivel); printf("[fluidez] %s", l);
    struct stat st; FILE* f = fopen(DATA_DIR "/fluidez.txt", stat(DATA_DIR "/fluidez.txt", &st) == 0 && st.st_size > 200000 ? "wb" : "ab"); if (f) { fputs(l, f); fclose(f); }
    lume_tempos_zera(&tempos); temposT0 = t;
}
static void (*depoisDoMenu)() = nullptr;   // Bartop: o que vai por cima do menu no mesmo quadro (painel do Spotify)
static void present() {      // um quadro da interface
    static uint64_t ultimo = 0; uint64_t t0 = SDL_GetPerformanceCounter(); lume_render();
    int x, y, w, h, n = lume_dirty_area(&x, &y, &w, &h); if (n) lume_telas_mudou(&telasSis, x, y, x + w, y + h);
    if (depoisDoMenu) depoisDoMenu();
    mostraQuadro(); float ms = msDe(t0, SDL_GetPerformanceCounter()); temposAnota(ms);
    if (n > 0 && lume_economia(&economia, ms)) { lume_set_level(economia.nivel); printf("[fluidez] quadros acima de %.0f ms: economia %d\n", LUME_QUADRO_LIMITE, economia.nivel); }
    entrega();
    // se a entrega não espera a TV, o relógio segura em 60 por segundo
    for (float f; ultimo && (f = msDe(ultimo, SDL_GetPerformanceCounter())) < 15.5f;) sceKernelUsleep(f < 13 ? 1500 : 300);
    ultimo = SDL_GetPerformanceCounter();
}

// ---- capas no tamanho da tela (lume_art_*): uma thread amplia o pôster de 120x160 ou, para a capa em foco, reduz uma maior:
// a do capas-grandes.pak ou a original guardada em covers/. A maior só vale se for a mesma imagem do pôster.
struct ArteJob { int g, w, h; uint32_t ger; char key[24]; uint64_t bk[3]; uint32_t *poster, *px; };
static const int ARTE_FILA = 6; static ArteJob arteQ[ARTE_FILA], arteR[ARTE_FILA]; static int nArteQ = 0, nArteR = 0, arteFora_ = 0, arteGeracao = 0;
static SDL_mutex* arteMtx = nullptr; static SDL_sem* arteSem = nullptr;
static uint32_t* origPx = nullptr; static int origW = 0, origH = 0; static char origKey[24] = "";     // só a thread usa; solta quando um jogo abre
static void origSolta() { free(origPx); origPx = nullptr; origKey[0] = 0; }
static char* origDoPacote(const uint64_t bk[3], int* len) {
    uint32_t off = 0, n = 0; if (lume_capas_escolhe(&capasGrandes, 1, bk, &off, &n) < 0 || n < 16 || n > (4u << 20)) return nullptr;
    FILE* f = fopen(capasGrandes.arquivo, "rb"); if (!f) return nullptr; char* d = (char*)malloc(n); bool ok = d && fseek(f, (long)off, SEEK_SET) == 0 && fread(d, 1, n, f) == n; fclose(f); if (!ok) { free(d); return nullptr; }
    *len = (int)n; return d;
}
static void origLe(const ArteJob& j, char* d, int len) {     // solta d; origPx continua vazio se não for a imagem do pôster
    if (!d) return;
    int w = 0, h = 0; uint8_t* px = lume_png_decode((const uint8_t*)d, len, &w, &h); free(d); if (!px || w <= 0 || h <= 0) { if (px) lume_png_free(px); return; }
    float s = 720.f / w; if (960.f / h > s) s = 960.f / h; int dw = w, dh = h; uint8_t* m = nullptr; if (s < 1) { dw = (int)(w * s + .5f); dh = (int)(h * s + .5f); m = shrinkRGBA(px, w, h, dw, dh); } else m = px;
    if (m && (origPx = (uint32_t*)malloc((size_t)dw * dh * 4))) { origW = dw; origH = dh; for (int i = 0; i < dw * dh; i++) origPx[i] = ((uint32_t)m[i * 4 + 3] << 24) | ((uint32_t)m[i * 4] << 16) | ((uint32_t)m[i * 4 + 1] << 8) | m[i * 4 + 2]; }
    if (m && m != px) free(m); lume_png_free(px); if (!origPx) return;
    const int n = LUME_POSTER_W * LUME_POSTER_H; uint32_t* c = (uint32_t*)malloc((size_t)n * 4); long long dif = 0; bool ok = c && lume_art_make(origPx, origW, origH, c, LUME_POSTER_W, LUME_POSTER_H);
    if (ok) for (int i = 0; i < n; i++) for (int k = 0; k < 24; k += 8) dif += abs((int)((c[i] >> k) & 255) - (int)((j.poster[i] >> k) & 255));
    free(c); if (!ok || dif > (long long)n * 3 * 14) { free(origPx); origPx = nullptr; }     // outra imagem: fica o pôster (a chave continua anotada)
}
static void origAbre(const ArteJob& j) {
    origSolta(); snprintf(origKey, sizeof origKey, "%s", j.key); int len = 0; char* d = origDoPacote(j.bk, &len); origLe(j, d, len); if (origPx) return;
    char p[256]; snprintf(p, sizeof p, COVER_DIR "/%s", j.key); d = readFile(p, &len); origLe(j, d, len);
}
static int arteMain(void*) {
    for (;;) {
        SDL_SemWaitTimeout(arteSem, 250); if (coverPaused) { SDL_LockMutex(arteMtx); origSolta(); SDL_UnlockMutex(arteMtx); continue; }
        for (;;) {
            SDL_LockMutex(arteMtx); bool tem = nArteQ > 0 && !coverPaused; ArteJob j; int ger = arteGeracao; if (tem) j = arteQ[--nArteQ];
            if (!tem) { SDL_UnlockMutex(arteMtx); break; }
            SDL_UnlockMutex(arteMtx);
            if (j.w > LUME_POSTER_W * 3 / 2 && j.key[0] && strcmp(j.key, origKey)) origAbre(j);
            bool o = origPx && j.w > LUME_POSTER_W * 3 / 2 && !strcmp(j.key, origKey); j.px = (uint32_t*)lume_alloc((size_t)j.w * j.h * 4);
            if (j.px && !lume_art_make(o ? origPx : j.poster, o ? origW : LUME_POSTER_W, o ? origH : LUME_POSTER_H, j.px, j.w, j.h)) { lume_free(j.px); j.px = nullptr; }
            free(j.poster); j.poster = nullptr; SDL_LockMutex(arteMtx); if (ger == arteGeracao && nArteR < ARTE_FILA) arteR[nArteR++] = j; else lume_free(j.px); SDL_UnlockMutex(arteMtx);
        }
    }
    return 0;
}
static bool arteOk = false;
static void arteInicia() { arteMtx = SDL_CreateMutex(); arteSem = SDL_CreateSemaphore(0); arteOk = arteMtx && arteSem && SDL_CreateThreadWithStackSize(arteMain, "lume-arte", 512 << 10, nullptr); }
static void artePassa() {      // thread principal: entrega o que ficou pronto (duas por volta) e pede o que falta
    if (!arteOk) return;       // sem a thread, a própria interface prepara as capas aos poucos
    ArteJob r[2]; int n = 0; SDL_LockMutex(arteMtx); while (n < 2 && nArteR > 0) { r[n++] = arteR[0]; memmove(arteR, arteR + 1, sizeof(ArteJob) * --nArteR); } SDL_UnlockMutex(arteMtx);
    for (int i = 0; i < n; i++) { arteFora_--; lume_art_done(r[i].g, r[i].ger, r[i].px, r[i].w, r[i].h); }
    while (arteFora_ < ARTE_FILA) {
        ArteJob j; memset(&j, 0, sizeof j); if (!lume_art_want(&j.g, &j.ger, &j.w, &j.h)) break; const uint32_t* p = nullptr; int w = 0, h = 0;
        if (!lume_cover_poster(j.g, &p, &w, &h) || w != LUME_POSTER_W || h != LUME_POSTER_H || !(j.poster = (uint32_t*)malloc((size_t)w * h * 4))) { lume_art_done(j.g, j.ger, nullptr, j.w, j.h); break; }
        memcpy(j.poster, p, (size_t)w * h * 4); snprintf(j.key, sizeof j.key, "%s", lume_cover_key(j.g)); capasKeys(j.g, j.bk); if (capaEscolhida(j.g)) j.bk[0] = j.bk[1] = 0; arteFora_++; SDL_LockMutex(arteMtx); arteQ[nArteQ++] = j; SDL_UnlockMutex(arteMtx); SDL_SemPost(arteSem);
    }
}
static void arteEsvazia() {    // antes de um jogo: nada de capa na memória
    if (!arteOk) return; SDL_LockMutex(arteMtx); arteGeracao++; for (int i = 0; i < nArteQ; i++) free(arteQ[i].poster); for (int i = 0; i < nArteR; i++) lume_free(arteR[i].px); nArteQ = nArteR = 0; arteFora_ = 0; SDL_UnlockMutex(arteMtx); SDL_SemPost(arteSem);
}

// ---- sons, favoritos e relógio
#define FAVORITOS DATA_DIR "/favoritos.txt"
static void somAjusta() { lume_som_volume(lume_setting("som_menu"), lume_setting("mudo")); }
static void favoritosLe() { int n = 0; char* t = readFile(FAVORITOS, &n); if (t) { lume_fav_load(t, n); free(t); } }
static void interfacePassa() {
    for (int s; (s = lume_take_sound()) >= 0;) lume_som_tocar(s);
    if (lume_fav_dirty()) { const int cap = 4096 * 17 + 1; char* t = (char*)malloc(cap); if (t) { int n = lume_fav_dump(t, cap); if (n) writeFileAtomic(FAVORITOS, t, n); else remove(FAVORITOS); free(t); } }
    static uint32_t ult = 0; uint32_t t = SDL_GetTicks(); if (!ult || t - ult > 1000) { ult = t | 1; lume_set_clock(lume_hora_minutos()); }
    artePassa();
}

// ---- abertura: a marca se monta com o som enquanto outra thread carrega a biblioteca. Qualquer botão pula a animação.
static bool botaoNovo() {
    static uint32_t antes = ~0u; bool r = false; SDL_Event e; while (SDL_PollEvent(&e)) {
#ifdef LUME_LINUX
        if (lume_linux_pedido_fechar(&e)) lume_linux_sair();
#endif
        if (e.type == SDL_JOYBUTTONDOWN) r = true;
    }
    OrbisPadData d; if (padHandle >= 0 && scePadReadState(padHandle, &d) == 0) { if (antes != ~0u && (d.buttons & ~antes)) r = true; antes = d.buttons; prevButtons = d.buttons; }
    return r;
}
static bool aberturaInteira() {     // Bartop: o Lume reabre sozinho (tela, som, lista nova); a animação é só a primeira depois de ligar
#ifdef LUME_LINUX
    if (access("/tmp/lume-aberto", F_OK) == 0) return false; FILE* f = fopen("/tmp/lume-aberto", "wb"); if (f) fclose(f);
#endif
    return true;
}
static void aberturaQuadro(int ms, int sai) { lume_opening(ms, sai); int x, y, w, h; if (lume_dirty_area(&x, &y, &w, &h)) lume_telas_mudou(&telasSis, x, y, x + w, y + h); mostraQuadro(); entrega(); sceKernelUsleep(4000); }
template <class F> static int carregaMain(void* p) { F& f = *(F*)((void**)p)[0]; f(); __atomic_store_n((int*)((void**)p)[1], 1, __ATOMIC_RELEASE); return 0; }
template <class F> static void abertura(F carrega) {
    int pronto = 0; void* arg[2] = {&carrega, &pronto}; bool toda = aberturaInteira(), pulou = !toda; if (toda) lume_som_tocar(LSM_ABERTURA);
    uint32_t t0 = SDL_GetTicks(); aberturaQuadro(toda ? 0 : 2000, -1); marco("primeira imagem"); SDL_Thread* th = SDL_CreateThreadWithStackSize(carregaMain<F>, "lume-abre", 4 << 20, arg);
    if (!th) { printf("[lume] abertura sem thread: %s\n", SDL_GetError()); aberturaQuadro(2000, -1); carrega(); pronto = 1; pulou = true; }
    for (;;) {
        int ms = (int)(SDL_GetTicks() - t0) + (toda ? 0 : 2000); if (botaoNovo() && !pulou) { pulou = true; lume_som_parar(LSM_ABERTURA); }
        if (__atomic_load_n(&pronto, __ATOMIC_ACQUIRE) && (pulou || ms >= 1400)) break;
        aberturaQuadro(pulou && ms < 2000 ? 2000 : ms, -1);
    }
    marco("biblioteca pronta");
    if (th) SDL_WaitThread(th, nullptr);
    if (!pulou) for (uint32_t a = SDL_GetTicks(), t; (t = SDL_GetTicks() - a) < 240;) aberturaQuadro(2000, (int)t);
    lume_opening_end(); marco("abertura terminou");
}
