// Menu do jogo (L3 + R3 ou touchpad): painel à esquerda, com a foto do jogo parado atrás. Incluído por lume_retro.cpp.
// O desenho fica no núcleo (lume_draw_game_menu); aqui ficam as opções, os botões e a foto. A thread do emulador está parada
// durante todo o menu, inclusive na animação de fechar, então nenhum botão passa para o jogo.
#pragma once

enum { M_CONTINUE, M_SAVE, M_LOAD, M_DISK, M_SMOOTH, M_SCALE, M_SCAN, M_OPTS, M_RESET, M_EXIT, M_MTAP, M_HUD, M_BUTTONS, M_INTRO };
static const int PAUSA_ENTRA = 240, PAUSA_SAI = 180;      // ms
static uint32_t* capaJogo = nullptr; static int capaJogoW = 0, capaJogoH = 0; static uint32_t capaJogoId = 0;
void lume_retro_set_cover(const uint32_t* px, int w, int h) {
    free(capaJogo); capaJogo = px && w > 0 && h > 0 ? (uint32_t*)malloc((size_t)w * h * 4) : nullptr; capaJogoW = w; capaJogoH = h; capaJogoId++;
    if (capaJogo) memcpy(capaJogo, px, (size_t)w * h * 4);
}

// ---- a tela do jogo no framebuffer da interface
static struct { uint32_t* foto; uint32_t fotoId, prev, hs, t0; bool redesenha; } pz;
static void pausaFoto() {
    lastDw = -1;
    bool ok = false;
#ifdef LUME_LINUX
    // a mesma imagem que a placa de vídeo estava mostrando: ao abrir e fechar o menu, o jogo não pula nem muda de nitidez
    SDL_Renderer* r = gpuRenderer(); int i = cvShown >= 0 ? cvShown : cvReady;
    if (r && i >= 0 && cv[i].px && cv[i].w && cv[i].h) {
        int W = 0, H = 0; SDL_GetRendererOutputSize(r, &W, &H); const ConvBuf& c = cv[i];
        SDL_Rect d; lume_imagem_rect(W, H, (int)c.h, c.aspect, lume_setting("scale"), &d.x, &d.y, &d.w, &d.h); SDL_Rect t = lume_linux_fit(FB_W, FB_H, W, H);
        if (lume_gpu_jogo(&gpu, r, c.px, (int)c.w, (int)c.h, d, lume_setting("smooth"), lume_setting("scanlines"))) {
            if (t.w == FB_W && t.h == FB_H) ok = SDL_RenderReadPixels(r, &t, SDL_PIXELFORMAT_ARGB8888, lume_framebuffer(), FB_W * 4) == 0;
            else {
                SDL_Surface *a = SDL_CreateRGBSurfaceWithFormat(0, t.w, t.h, 32, SDL_PIXELFORMAT_ARGB8888), *b = SDL_CreateRGBSurfaceWithFormatFrom(lume_framebuffer(), FB_W, FB_H, 32, FB_W * 4, SDL_PIXELFORMAT_ARGB8888);
                if (a && b) { SDL_SetSurfaceBlendMode(a, SDL_BLENDMODE_NONE); ok = SDL_RenderReadPixels(r, &t, SDL_PIXELFORMAT_ARGB8888, a->pixels, a->pitch) == 0 && SDL_BlitScaled(a, nullptr, b, nullptr) == 0; }
                SDL_FreeSurface(a); SDL_FreeSurface(b);
            }
        }
    }
#endif
    if (!ok) scaleToFb();
    uint32_t* fb = lume_framebuffer(); size_t n = (size_t)FB_W * FB_H;
    if (pz.foto) { for (size_t k = 0; k < n; k++) pz.foto[k] = fb[k] | 0xFF000000u; pz.fotoId++; }
    lume_menu_begin();
}

// ---- controle
#ifdef LUME_LINUX
static void fotoMenu() {   // lume-botao foto com o menu de pausa aberto (ele só redesenha quando algo muda)
    static SDL_Surface* s = SDL_CreateRGBSurfaceFrom(lume_framebuffer(), FB_W, FB_H, 32, FB_W * 4, 0x00FF0000, 0x0000FF00, 0x000000FF, 0);
    if (s) lume_linux_foto(s);
    if (lume_remoto_pede_quadro()) lume_remoto_quadro(lume_framebuffer(), FB_W, FB_H, FB_W * 4, FB_W, FB_H, 0, 0, FB_W, FB_H, 1);
}
#else
static void fotoMenu() {}
#endif
// Lê o controle do jogador 1 e devolve os botões que acabaram de ser apertados (com repetição no direcional).
static uint32_t menuButtons(uint32_t& prev, uint32_t& heldSince) {
    fotoMenu();
#ifdef LUME_LINUX
    if (lume_linux_fechar_pendente()) return ORBIS_PAD_BUTTON_CIRCLE;   // pediram para fechar o Lume: sai dos menus
#endif
    pollPads(); uint32_t b = ps[0].raw;
    uint32_t down = prev == ~0u ? 0 : (b & ~prev);
    const uint32_t DIRS = ORBIS_PAD_BUTTON_UP | ORBIS_PAD_BUTTON_DOWN | ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT;
    if (b & DIRS) { if (down & DIRS) heldSince = SDL_GetTicks(); else if (SDL_GetTicks() - heldSince > 380) { down |= b & DIRS; heldSince = SDL_GetTicks() - 300; } }
    prev = b; return down;
}
static const uint32_t PZ_LADOS = ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT, PZ_MUDA = PZ_LADOS | ORBIS_PAD_BUTTON_CROSS;
static void pausaMostra(LumeMenu& m, float entra) { m.entra = entra; m.fundo = pz.foto; m.fundoId = pz.fotoId; lume_draw_game_menu(&m); presentFn(); }
// Um passo do menu: mostra o que mudou (ou a entrada do painel) e devolve os botões novos. Cima e baixo já andam na lista.
static uint32_t pausaPasso(LumeMenu& m) {
    uint32_t t = SDL_GetTicks() - pz.t0; static bool entrando = false;
    if (t < (uint32_t)PAUSA_ENTRA && pz.foto) { pausaMostra(m, (float)t / PAUSA_ENTRA); entrando = true; SDL_Delay(1); }
    else if (pz.redesenha || entrando) { pausaMostra(m, 1); entrando = false; }
    else SDL_Delay(8);
    pz.redesenha = false;
    uint32_t d = menuButtons(pz.prev, pz.hs);
    if (!m.pergunta && m.n > 0 && (d & (ORBIS_PAD_BUTTON_UP | ORBIS_PAD_BUTTON_DOWN))) { m.sel = (m.sel + ((d & ORBIS_PAD_BUTTON_UP) ? m.n - 1 : 1)) % m.n; lume_som_tocar(LSM_MOVER); }
    if (d) pz.redesenha = true;
    return d;
}
static void pausaVolta() { pz.prev = ~0u; pz.redesenha = true; lume_som_tocar(LSM_VOLTAR); }
static void pausaEntra() { pz.prev = ~0u; pz.redesenha = true; lume_som_tocar(LSM_CONFIRMAR); }
// Reiniciar e Sair perguntam antes, com o foco em Cancelar.
static bool pausaPergunta(LumeMenu& m, const char* titulo, const char* texto, const char* sim) {
    pausaEntra(); m.pergunta = titulo; m.perguntaTxt = texto; m.perguntaSim = sim; m.perguntaSel = 1; bool r = false;
    for (;;) {
        uint32_t d = pausaPasso(m);
        if (d & PZ_LADOS) { m.perguntaSel = !m.perguntaSel; lume_som_tocar(LSM_MOVER); }
        if (d & ORBIS_PAD_BUTTON_CIRCLE) break;
        if (d & ORBIS_PAD_BUTTON_CROSS) { r = m.perguntaSel == 0; break; }
    }
    m.pergunta = nullptr; if (!r) { if (!pz.foto) pausaFoto(); pausaVolta(); } return r;
}

static const char* optValueLabel(const char* v) {
    if (!strcmp(v, "enabled")) return "Ligado"; if (!strcmp(v, "disabled")) return "Desligado";
    if (!strcmp(v, "auto") || !strcmp(v, "Auto")) return "Automático"; return v;
}
// "Opções do emulador": as opções que o próprio core oferece (como no RetroArch).
static void coreOptionsMenu(const char* coreName) {
    static LumeMenuItem it[256]; LumeMenu m; memset(&m, 0, sizeof m); m.titulo = "Opções do emulador"; m.sub = coreName; m.itens = it; m.n = nOpts; m.linhas2 = 1; m.dicaX = "Mudar";
    m.rodape = "Algumas opções só valem quando o jogo abre de novo."; pausaEntra();
    for (;;) {
        for (int i = 0; i < nOpts; i++) it[i] = LumeMenuItem{opts[i].desc[0] ? opts[i].desc : opts[i].key, optValueLabel(opts[i].value), -1, optChoiceCount(opts[i]) > 1, 0};
        uint32_t d = pausaPasso(m);
        if (d & PZ_MUDA) {
            Opt& o = opts[m.sel]; int n = optChoiceCount(o);
            if (n > 1) { optChoice(o, (optIndex(o) + ((d & ORBIS_PAD_BUTTON_LEFT) ? n - 1 : 1)) % n, o.value, sizeof o.value); optsUpdated = optsChanged = true; lume_som_tocar(LSM_MOVER); } else lume_som_tocar(LSM_LIMITE);
        }
        if (d & ORBIS_PAD_BUTTON_CIRCLE) break;
    }
    optsSave(); pausaVolta();
}

// "Botões do controle" (2.4.8): troca o botão de cada função, para todos os consoles ou só para este.
static void buttonsMenu(const char* conName) {
    enum { R_SCOPE = 0, R_FUNC0 = 1, R_SWAP = R_FUNC0 + BT_NFUNC, R_RESET, R_BACK, R_N };
    static char nome[BT_NFUNC][60], valor[BT_NFUNC][120]; LumeMenuItem it[R_N]; LumeMenu m; memset(&m, 0, sizeof m); m.titulo = "Botões do controle"; m.sub = conName; m.itens = it; m.n = R_N; m.sel = R_FUNC0; m.linhas2 = 1;
    const char* aviso = "Fica salvo na hora."; bool onlyThis = lume_bt_console_has(&botoes, curCon); pausaEntra();
    for (;;) {
        botoesApply(); int mapa[BT_NFUNC]; lume_bt_effective(&botoes, onlyThis ? curCon : nullptr, mapa);
        it[R_SCOPE] = LumeMenuItem{"Valer para", onlyThis ? conName : "Todos os consoles", -1, 1, 0};
        for (int f = 0; f < BT_NFUNC; f++) {
            int c = lume_bt_conflict(mapa, f); snprintf(nome[f], sizeof nome[f], "Função %s", BT_FUNC_NAME[f]);
            if (c >= 0) snprintf(valor[f], sizeof valor[f], "%s (também em %s)", BT_PHYS_NAME[mapa[f]], BT_FUNC_KEY[c]); else snprintf(valor[f], sizeof valor[f], "%s", BT_PHYS_NAME[mapa[f]]);
            it[R_FUNC0 + f] = LumeMenuItem{nome[f], valor[f], -1, 1, 0};
        }
        it[R_SWAP] = LumeMenuItem{"Inverter Cruz e Bola", "", -1, 0, 0}; it[R_RESET] = LumeMenuItem{"Restaurar padrão", onlyThis ? "Usar os botões de todos os consoles" : "", -1, 0, 0}; it[R_BACK] = LumeMenuItem{"Voltar", "", -1, 0, 0};
        m.rodape = aviso; m.dicaX = it[m.sel].setas ? "Mudar" : "Escolher";
        uint32_t d = pausaPasso(m); const char* layer = onlyThis ? curCon : nullptr; int s = m.sel;
        if (d & (ORBIS_PAD_BUTTON_UP | ORBIS_PAD_BUTTON_DOWN)) { aviso = "Fica salvo na hora."; continue; }
        if (d & ORBIS_PAD_BUTTON_CIRCLE) break;
        bool x = d & ORBIS_PAD_BUTTON_CROSS;
        if ((d & PZ_MUDA) && s == R_SCOPE) { onlyThis = !onlyThis; lume_som_tocar(LSM_MOVER); }
        else if ((d & PZ_MUDA) && s >= R_FUNC0 && s < R_FUNC0 + BT_NFUNC) { lume_bt_cycle(&botoes, layer, s - R_FUNC0, (d & ORBIS_PAD_BUTTON_LEFT) ? -1 : 1); botoesChanged = true; lume_som_tocar(LSM_MOVER); }
        else if (x && s == R_SWAP) { lume_bt_swap_phys(&botoes, layer, BT_CRUZ, BT_BOLA); botoesChanged = true; aviso = "Cruz e Bola trocados."; lume_som_tocar(LSM_CONFIRMAR); }
        else if (x && s == R_RESET) { lume_bt_reset(&botoes, layer); botoesChanged = true; aviso = onlyThis ? "Este console voltou a usar os botões de todos os consoles." : "Os botões voltaram ao padrão."; lume_som_tocar(LSM_CONFIRMAR); }
        else if (x && s == R_BACK) break;
    }
    botoesApply(); botoesSave(); pausaVolta();
}

// ---- prévia de cada espaço: uma imagem pequena fora da pasta dos estados (a nuvem não a copia). Só vale para o estado com
// que foi gravada: se ele mudou (veio da nuvem, por exemplo), a prévia não aparece.
static bool estadoInfo(int slot, struct stat* st) { char p[420]; lume_state_path(p, sizeof p, stateBase, slot); return stat(p, st) == 0 && st->st_size > 0; }
static void previaGrava(int slot) {
    struct stat st; int i = cvShown >= 0 ? cvShown : cvReady; if (i < 0 || !cv[i].px || !cv[i].w || !cv[i].h || !estadoInfo(slot, &st)) return;
    const ConvBuf& c = cv[i]; LumePrevia h; lume_previa_cab(&h, c.aspect, (int64_t)st.st_size, (int64_t)st.st_mtime); size_t n = sizeof h + (size_t)h.w * h.h * 4; uint8_t* b = (uint8_t*)malloc(n); if (!b) return;
    memcpy(b, &h, sizeof h); lume_previa_reduz(c.px, (int)c.w, (int)c.h, (uint32_t*)(b + sizeof h), h.w, h.h);
    char p[420], d[420]; lume_previa_path(p, sizeof p, PREVIA_DIR, SYSTEMS[curSys].folder, stateBase, slot); snprintf(d, sizeof d, PREVIA_DIR "/%s", SYSTEMS[curSys].folder); mkdirs(d); writeAll(p, b, n); free(b);
}
static uint8_t* previaLe(int slot, const struct stat& st, LumePrevia* h) {      // devolve o arquivo; a imagem começa depois do cabeçalho
    char p[420]; lume_previa_path(p, sizeof p, PREVIA_DIR, SYSTEMS[curSys].folder, stateBase, slot); size_t n = 0; uint8_t* b = readAll(p, &n, 4u << 20);
    if (b && lume_previa_vale(b, n, (int64_t)st.st_size, (int64_t)st.st_mtime, h)) return b;
    free(b); return nullptr;
}
// "Salvar estado" / "Carregar estado" (2.4.8): escolhe o espaço (1 a LUME_STATE_SLOTS) vendo a data, a hora e a prévia
// de cada um. Devolve o espaço escolhido ou 0 (voltou). Carregar não aceita espaço vazio.
static int slotsMenu(bool save) {
    static char nome[LUME_STATE_SLOTS][24], quando[LUME_STATE_SLOTS][60], txt[120]; LumeMenuItem it[LUME_STATE_SLOTS]; bool has[LUME_STATE_SLOTS]; struct stat st[LUME_STATE_SLOTS];
    for (int i = 0; i < LUME_STATE_SLOTS; i++) {
        has[i] = estadoInfo(i + 1, &st[i]); struct tm t; memset(&t, 0, sizeof t); if (has[i]) lume_hora_local(st[i].st_mtime, &t);
        snprintf(nome[i], sizeof nome[i], "Espaço %d", i + 1); lume_state_quando(quando[i], sizeof quando[i], has[i], t.tm_mday, t.tm_mon + 1, t.tm_year + 1900, t.tm_hour, t.tm_min); it[i] = LumeMenuItem{nome[i], quando[i], -1, 0, 0};
    }
    const char* base = save ? "Salvar troca o que estiver no espaço." : "O jogo volta para o momento salvo."; LumeMenu m; memset(&m, 0, sizeof m); m.titulo = save ? "Salvar estado" : "Carregar estado"; m.sub = "Escolha o espaço"; m.itens = it; m.n = LUME_STATE_SLOTS; m.sel = stateSlot - 1; m.rodape = base; m.dicaX = save ? "Salvar" : "Carregar";
    int vista = -1, r = 0; uint8_t* arq = nullptr; static uint32_t id = 0; pausaEntra();
    for (;;) {
        if (vista != m.sel) {
            vista = m.sel; free(arq); arq = nullptr; LumePrevia h; m.previa = nullptr; m.previaTxt = nullptr; m.previaId = ++id; m.rodape = base;
            if (has[vista]) { snprintf(txt, sizeof txt, "%s, %s", nome[vista], quando[vista]); m.previaTxt = txt; if ((arq = previaLe(vista + 1, st[vista], &h))) { m.previa = (const uint32_t*)(arq + sizeof h); m.previaW = h.w; m.previaH = h.h; } }
        }
        uint32_t d = pausaPasso(m);
        if (d & ORBIS_PAD_BUTTON_CIRCLE) break;
        if ((d & ORBIS_PAD_BUTTON_CROSS) && vista == m.sel) { if (save || has[m.sel]) { r = m.sel + 1; break; } m.rodape = "Este espaço está vazio. Escolha um com data."; lume_som_tocar(LSM_ERRO); }
    }
    free(arq); if (r) pausaEntra(); else pausaVolta(); return r;
}

static int pauseMenu(const char* title) {
    pz.foto = (uint32_t*)malloc((size_t)FB_W * FB_H * 4); if (!pz.foto) printf("[retro] menu: sem memoria para a foto do jogo; painel simples\n");
    pausaFoto(); pz.prev = ~0u; pz.hs = 0; pz.t0 = SDL_GetTicks(); pz.redesenha = true;
    static const char* SET_KEY[4] = {"smooth", "scale", "scanlines", "hud"};
    static const char* SET_NAME[4] = {"Suavização", "Tamanho", "TV antiga", "Contador na tela"};
    static const int SET_IC[4] = {LMI_TELA, LMI_TAMANHO, LMI_TV, LMI_CONTADOR};
    auto si = [](int id) { return id == M_HUD ? 3 : id - M_SMOOTH; };
    char temp[96], sub[120], disco[40]; readTemps(); tempText(temp, sizeof temp); snprintf(sub, sizeof sub, "%s, parado", curConName ? curConName : "Jogo");
    const LumeAbertura* intro = lume_abertura(SYSTEMS[curSys].folder); Opt* introOpt = nullptr;
    if (intro) for (int i = 0; i < nOpts; i++) if (!strcmp(opts[i].key, intro->chave)) introOpt = &opts[i];
    bool introBios = introOpt && lume_abertura_tem_bios(intro, BIOS_DIR);
    int ids[14]; int n = 0;
    ids[n++] = M_CONTINUE; ids[n++] = M_SAVE; ids[n++] = M_LOAD;
    if (hasDisk && diskCb.get_num_images && diskCb.get_num_images() > 1) ids[n++] = M_DISK;
    if (lume_jog_modos(mtapKind)) ids[n++] = M_MTAP;
    ids[n++] = M_BUTTONS; ids[n++] = M_SMOOTH; ids[n++] = M_SCALE; ids[n++] = M_SCAN; ids[n++] = M_HUD;
    if (introOpt) ids[n++] = M_INTRO;
    if (nOpts) ids[n++] = M_OPTS;
    ids[n++] = M_RESET; ids[n++] = M_EXIT;
    LumeMenuItem it[14]; LumeMenu m; memset(&m, 0, sizeof m); m.titulo = title; m.sub = sub; m.itens = it; m.n = n; m.dicaBola = "Voltar ao jogo"; m.capa = capaJogo; m.capaW = capaJogoW; m.capaH = capaJogoH; m.capaId = capaJogoId;
    int result = M_CONTINUE;
    for (;;) {
        for (int i = 0; i < n; i++) {
            LumeMenuItem& o = it[i]; o = LumeMenuItem{"", "", -1, 0, 0};
            switch (ids[i]) {
                case M_CONTINUE: o.nome = "Continuar"; o.icone = LMI_CONTINUAR; break;
                case M_SAVE: o.nome = "Salvar estado"; o.icone = LMI_SALVAR; break;
                case M_LOAD: o.nome = "Carregar estado"; o.icone = LMI_CARREGAR; break;
                case M_DISK: snprintf(disco, sizeof disco, "%u de %u", diskCb.get_image_index() + 1, diskCb.get_num_images()); o.nome = "Trocar disco"; o.valor = disco; o.icone = LMI_DISCO; break;
                case M_OPTS: o.nome = "Opções do emulador"; o.icone = LMI_OPCOES; break;
                case M_BUTTONS: o.nome = "Botões do controle"; o.icone = LMI_BOTOES; break;
                case M_MTAP: o.nome = "Jogadores"; o.valor = mtapLabel(); o.icone = LMI_JOGADORES; o.setas = 1; break;
                case M_INTRO: o.nome = "Abertura do console"; o.valor = !strcmp(introOpt->value, intro->desliga) ? "Desligada" : introBios ? "Ligada" : "Falta a BIOS"; o.icone = LMI_ABERTURA; o.setas = 1; break;
                case M_RESET: o.nome = "Reiniciar o jogo"; o.icone = LMI_REINICIAR; o.perigo = 1; break;
                case M_EXIT: o.nome = "Sair do jogo"; o.icone = LMI_SAIR; o.perigo = 1; break;
                default: { const char* key = SET_KEY[si(ids[i])]; o.nome = SET_NAME[si(ids[i])]; o.valor = lume_setting_choice(key, lume_setting(key)); o.icone = SET_IC[si(ids[i])]; o.setas = 1; }
            }
        }
        int id = ids[m.sel]; m.dicaX = it[m.sel].setas ? "Mudar" : "Escolher";
        m.rodape = id != M_INTRO ? temp : introBios ? "Vale na próxima vez que abrir o jogo." : "Para a abertura aparecer, coloque a BIOS original deste console em /data/lume/bios.";
        uint32_t d = pausaPasso(m);
        if (d & (ORBIS_PAD_BUTTON_CIRCLE | ORBIS_PAD_BUTTON_TOUCH_PAD)) { lume_som_tocar(LSM_VOLTAR); break; }
        if (ids[m.sel] != id) continue;       // andou na lista: o resto do aperto não vale para o item novo
        bool isSet = id == M_SMOOTH || id == M_SCALE || id == M_SCAN || id == M_HUD;
        if (id == M_MTAP && (d & PZ_MUDA)) {
            int cnt = lume_jog_modos(mtapKind); mtapMode = (mtapMode + ((d & ORBIS_PAD_BUTTON_LEFT) ? cnt - 1 : 1)) % cnt;
            mtapUserSet = true; mtapApply(); lume_som_tocar(LSM_MOVER);
        } else if (id == M_INTRO && (d & PZ_MUDA)) {
            snprintf(introOpt->value, sizeof introOpt->value, "%s", strcmp(introOpt->value, intro->desliga) ? intro->desliga : intro->liga);
            optsChanged = true; optsSave(); lume_som_tocar(LSM_MOVER);   // vale na próxima vez que o jogo abrir
        } else if (isSet && (d & PZ_MUDA)) {
            const char* key = SET_KEY[si(id)]; int cnt = lume_setting_count(key);
            lume_setting_set(key, (lume_setting(key) + ((d & ORBIS_PAD_BUTTON_LEFT) ? cnt - 1 : 1)) % cnt);
            pausaFoto(); lume_som_tocar(LSM_MOVER);      // mostra o efeito na hora (bordas limpas)
        } else if (d & ORBIS_PAD_BUTTON_CROSS) {
            if (id == M_OPTS) coreOptionsMenu(C->name);
            else if (id == M_BUTTONS) buttonsMenu(curConName);
            else if (id == M_SAVE || id == M_LOAD) { int s = slotsMenu(id == M_SAVE); if (s) { stateSlot = s; result = id; break; } }
            else if (id == M_RESET) { if (pausaPergunta(m, "Reiniciar o jogo?", "O jogo recomeça do início. O que não foi salvo se perde.", "Reiniciar")) { result = id; break; } }
            else if (id == M_EXIT) { if (pausaPergunta(m, "Sair do jogo?", "O que você não salvou dentro do jogo ou em Salvar estado se perde.", "Sair")) { result = id; break; } }
            else { lume_som_tocar(LSM_CONFIRMAR); result = id; break; }
            if (!pz.foto) pausaFoto();
        }
    }
    if (pz.foto) {
        if (result != M_EXIT) for (uint32_t t0 = SDL_GetTicks(), t; (t = SDL_GetTicks() - t0) < (uint32_t)PAUSA_SAI; SDL_Delay(1)) { m.pergunta = nullptr; pausaMostra(m, 1 - (float)t / PAUSA_SAI); fotoMenu(); }
        memcpy(lume_framebuffer(), pz.foto, (size_t)FB_W * FB_H * 4); free(pz.foto); pz.foto = nullptr; lume_menu_begin();
    }
    inputBlocked = true;     // o jogo só volta a ler o controle quando os botões do menu forem soltos
    return result;
}
