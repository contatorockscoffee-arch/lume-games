// Modo TV do Bartop: lê o controle enquanto o navegador ou o espelhamento estão na tela (o Lume está fechado).
//   lume-tv-controle --modo mouse|tv|sair [--uma-vez]
// mouse/tv: o controle vira mouse e teclado (/dev/uinput) do jeito de lume_tv_mapa.h. sair: só espera a saída.
// Termina com 0 quando a pessoa aperta PS (ou Select + Start juntos): o lume-tv fecha o programa e o Lume volta.
// --uma-vez: olha o controle uma vez e sai (0 = saída apertada, 1 = não), para as esperas do lume-tv.
#include <SDL2/SDL.h>
#include <fcntl.h>
#include <linux/uinput.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>
#include "lume_tv_mapa.h"

static int ui = -1;
static const int TECLA_LINUX[TK_N] = {0, BTN_LEFT, BTN_RIGHT, KEY_ESC, KEY_ENTER, KEY_SPACE, KEY_F, KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_BACK, KEY_FORWARD};

static void ev(int tipo, int cod, int val) {
    struct input_event e; memset(&e, 0, sizeof e); e.type = (unsigned short)tipo; e.code = (unsigned short)cod; e.value = val;
    if (write(ui, &e, sizeof e) != (ssize_t)sizeof e) {}
}
static int abre_uinput(void) {
    ui = open("/dev/uinput", O_WRONLY | O_NONBLOCK);
    if (ui < 0) { perror("[tv] /dev/uinput"); return 0; }
    ioctl(ui, UI_SET_EVBIT, EV_KEY); ioctl(ui, UI_SET_EVBIT, EV_REL); ioctl(ui, UI_SET_EVBIT, EV_SYN);
    for (int k = 1; k < TK_N; k++) ioctl(ui, UI_SET_KEYBIT, TECLA_LINUX[k]);
    ioctl(ui, UI_SET_KEYBIT, KEY_LEFTALT);
    ioctl(ui, UI_SET_RELBIT, REL_X); ioctl(ui, UI_SET_RELBIT, REL_Y); ioctl(ui, UI_SET_RELBIT, REL_WHEEL);
    struct uinput_setup u; memset(&u, 0, sizeof u); u.id.bustype = BUS_VIRTUAL; u.id.vendor = 0x4c55; u.id.product = 0x4d45;
    snprintf(u.name, sizeof u.name, "Lume controle do Modo TV");
    if (ioctl(ui, UI_DEV_SETUP, &u) < 0 || ioctl(ui, UI_DEV_CREATE) < 0) { perror("[tv] uinput"); close(ui); ui = -1; return 0; }
    return 1;
}

#define MAXC 8
static SDL_GameController* ctl[MAXC];
static void abre_controles(void) {
    for (int i = 0; i < SDL_NumJoysticks() && i < MAXC; i++)
        if (!ctl[i] && SDL_IsGameController(i)) ctl[i] = SDL_GameControllerOpen(i);
}
static void le(TvEstado* e) {   // todos os controles juntos; analógicos do primeiro que estiver mexendo
    static const SDL_GameControllerButton B[TVB_N] = {SDL_CONTROLLER_BUTTON_A, SDL_CONTROLLER_BUTTON_B, SDL_CONTROLLER_BUTTON_X, SDL_CONTROLLER_BUTTON_Y,
        SDL_CONTROLLER_BUTTON_BACK, SDL_CONTROLLER_BUTTON_GUIDE, SDL_CONTROLLER_BUTTON_START, SDL_CONTROLLER_BUTTON_LEFTSTICK, SDL_CONTROLLER_BUTTON_RIGHTSTICK,
        SDL_CONTROLLER_BUTTON_LEFTSHOULDER, SDL_CONTROLLER_BUTTON_RIGHTSHOULDER, SDL_CONTROLLER_BUTTON_DPAD_UP, SDL_CONTROLLER_BUTTON_DPAD_DOWN,
        SDL_CONTROLLER_BUTTON_DPAD_LEFT, SDL_CONTROLLER_BUTTON_DPAD_RIGHT};
    memset(e, 0, sizeof *e);
    for (int i = 0; i < MAXC; i++) {
        SDL_GameController* c = ctl[i]; if (!c) continue;
        if (!SDL_GameControllerGetAttached(c)) { SDL_GameControllerClose(c); ctl[i] = NULL; continue; }
        for (int b = 0; b < TVB_N; b++) if (SDL_GameControllerGetButton(c, B[b])) e->bot |= 1u << b;
        int lx = SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_LEFTX), ly = SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_LEFTY);
        int rx = SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_RIGHTX), ry = SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_RIGHTY);
        if (!e->lx && !e->ly && (lx * lx + ly * ly > 64000000)) { e->lx = lx; e->ly = ly; }
        if (!e->rx && !e->ry && (rx * rx + ry * ry > 64000000)) { e->rx = rx; e->ry = ry; }
        int r2 = SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_TRIGGERRIGHT); if (r2 > e->r2) e->r2 = r2;
    }
}

int main(int argc, char** argv) {
    const char* modo = "sair"; int umaVez = 0;
    for (int i = 1; i < argc; i++) { if (!strcmp(argv[i], "--modo") && i + 1 < argc) modo = argv[++i]; else if (!strcmp(argv[i], "--uma-vez")) umaVez = 1; }
    SDL_SetHint(SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS, "1");   // não há janela: o controle vale mesmo assim
    if (SDL_Init(SDL_INIT_GAMECONTROLLER) != 0) { fprintf(stderr, "[tv] SDL: %s\n", SDL_GetError()); return 2; }
    TvMapa m; memset(&m, 0, sizeof m); m.modo = tv_modo(modo);
    if (m.modo != TV_SAIR && !abre_uinput()) m.modo = TV_SAIR;   // sem uinput, ao menos a saída funciona
    printf("[tv] controle no modo %s\n", m.modo == TV_MOUSE ? "mouse" : m.modo == TV_TECLAS ? "tv" : "sair");
    // a saída só vale depois de soltar tudo (quem abriu pelo Lume ainda pode estar com o dedo no botão)
    int pronto = umaVez, voltas = 0;
    for (;;) {
        SDL_Event x; while (SDL_PollEvent(&x)) if (x.type == SDL_CONTROLLERDEVICEADDED || x.type == SDL_CONTROLLERDEVICEREMOVED) abre_controles();
        if (voltas++ % 100 == 0) abre_controles();
        TvEstado e; le(&e); TvSaida s; tv_passo(&m, &e, &s);
        if (umaVez && voltas >= 20) return s.sair ? 0 : 1;   // 0,2 s para os controles aparecerem
        if (!umaVez) {
            if (!pronto) { if (!e.bot) pronto = 1; }
            else if (s.sair) { printf("[tv] saída pedida pelo controle\n"); break; }
        }
        if (ui >= 0) {
            int mexeu = 0;
            for (int k = 1; k < TK_N; k++) if (s.muda[k]) {
                if (k == TK_VOLTAR || k == TK_AVANCAR) {   // Alt + seta: voltar e avançar página no navegador
                    if (s.muda[k] > 0) { ev(EV_KEY, KEY_LEFTALT, 1); ev(EV_KEY, k == TK_VOLTAR ? KEY_LEFT : KEY_RIGHT, 1); ev(EV_KEY, k == TK_VOLTAR ? KEY_LEFT : KEY_RIGHT, 0); ev(EV_KEY, KEY_LEFTALT, 0); }
                } else ev(EV_KEY, TECLA_LINUX[k], s.muda[k] > 0);
                mexeu = 1;
            }
            if (s.dx) { ev(EV_REL, REL_X, s.dx); mexeu = 1; } if (s.dy) { ev(EV_REL, REL_Y, s.dy); mexeu = 1; } if (s.roda) { ev(EV_REL, REL_WHEEL, s.roda); mexeu = 1; }
            if (mexeu) ev(EV_SYN, SYN_REPORT, 0);
        }
        SDL_Delay(10);
    }
    if (ui >= 0) { ioctl(ui, UI_DEV_DESTROY); close(ui); }
    SDL_Quit();
    return 0;
}
