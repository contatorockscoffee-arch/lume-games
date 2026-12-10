// Teste do linux/app/compat/lume_web.cpp com o Google Chrome de verdade e a página inventada pagina.html.
//   teste-web CHROME PERFIL URL deixar     sobe o Chrome, espera o primeiro quadro e sai SEM fechar (o Lume fechou)
//   teste-web CHROME PERFIL URL completo   reaproveita o Chrome, confere quadro, clique, texto, tecla, roda, JS,
//                                          navegação, parar os quadros, Widevine, som e lume_web_parar
// Sai com 1 se algo obrigatório falhar. Widevine e som só são impressos (o script decide o que fazer com eles).
#include "lume_web.h"
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <string>
#include <vector>

static const int W = 400, H = 600;
static int falhas = 0;
static std::vector<uint32_t> px(W * H);
static uint32_t versao = 0;

static double agora() { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static void ok(const char* m) { printf("ok: %s\n", m); fflush(stdout); }
static void falha(const char* m) { printf("FALHOU: %s\n", m); fflush(stdout); falhas++; }

static bool perto(uint32_t a, uint32_t b) {   // JPEG mexe um pouco nas cores
    for (int s = 0; s < 24; s += 8) { int d = (int)((a >> s) & 255) - (int)((b >> s) & 255); if (d < -60 || d > 60) return false; }
    return true;
}
// Espera até "seg" segundos um quadro em que o ponto (x,y) tenha a cor esperada.
static bool esperar_cor(int x, int y, uint32_t cor, double seg, const char* nome) {
    double fim = agora() + seg; uint32_t visto = 0xFFFFFFFF;
    while (agora() < fim) {
        lume_web_quadro(px.data(), W, H, &versao);
        if (versao) { visto = px[y * W + x]; if (perto(visto, cor)) { char b[160]; snprintf(b, sizeof b, "%s (cor %06x em %d,%d)", nome, visto, x, y); ok(b); return true; } }
        usleep(50000);
    }
    char b[200]; snprintf(b, sizeof b, "%s: esperava %06x em %d,%d, veio %06x", nome, cor, x, y, visto);
    falha(b); return false;
}
static pid_t pid_arquivo() {
    const char* f = getenv("LUME_WEB_PID"); FILE* a = fopen(f ? f : "/run/lume-web.pid", "r");
    long p = 0; if (a) { if (fscanf(a, "%ld", &p) != 1) p = 0; fclose(a); }
    return (pid_t)p;
}
static void clique(int x, int y) { lume_web_mouse(x, y, 0); lume_web_mouse(x, y, 1); lume_web_mouse(x, y, 2); }

int main(int argc, char** argv) {
    if (argc < 5) { fprintf(stderr, "uso: teste-web CHROME PERFIL URL deixar|completo\n"); return 2; }
    const char *chrome = argv[1], *perfil = argv[2], *url = argv[3];
    bool deixar = !strcmp(argv[4], "deixar");
    pid_t antes = pid_arquivo();

    double t0 = agora();
    if (lume_web_iniciar(chrome, perfil, url, W, H) != 0) { falha("lume_web_iniciar"); return 1; }
    double gasto = agora() - t0;
    char b[1200];
    snprintf(b, sizeof b, "lume_web_iniciar voltou em %.0f ms (não espera o Chrome)", gasto * 1000);
    if (gasto < 0.5) ok(b); else falha(b);
    lume_web_quadros(1);   // pedido antes de conectar: tem que valer quando conectar
    if (lume_web_rodando()) ok("o processo do Chrome está vivo"); else falha("lume_web_rodando = 0 logo depois de iniciar");
    if (!deixar) {
        snprintf(b, sizeof b, "reaproveitou o Chrome que o Lume anterior deixou aberto (pid %d)", (int)antes);
        if (antes > 0 && pid_arquivo() == antes) ok(b); else falha("não reaproveitou o Chrome aberto");
    }
    double fim = agora() + 30;
    while (!lume_web_conectado() && agora() < fim) usleep(100000);
    if (!lume_web_conectado()) { falha("o CDP não conectou em 30 s"); return 1; }
    ok("CDP conectado à página");

    if (!esperar_cor(100, 100, 0xff0000, 20, "o quadro chegou com o quadrado vermelho")) return 1;
    if (deixar) { ok("saindo sem fechar o Chrome (como o Lume fechando)"); return falhas ? 1 : 0; }

    clique(100, 100);
    esperar_cor(100, 100, 0x00ff00, 10, "o clique chegou (vermelho -> verde)");
    clique(190, 280);                                    // foco no campo de texto
    usleep(300000);
    lume_web_texto("Lume Teste ç");
    esperar_cor(300, 100, 0x0000ff, 10, "Input.insertText chegou no campo (cinza -> azul)");
    lume_web_tecla("Enter");
    esperar_cor(300, 100, 0xffff00, 10, "a tecla Enter chegou (azul -> amarelo)");
    lume_web_rolar(200, 500, 120);
    esperar_cor(200, 500, 0x00ffff, 10, "a roda do mouse chegou (cinza -> ciano)");
    lume_web_js("document.getElementById('c').style.background = '#ffffff'");
    esperar_cor(200, 500, 0xffffff, 10, "Runtime.evaluate chegou (ciano -> branco)");
    char r[512];
    if (lume_web_avaliar("1 + 2", r, sizeof r, 5000) && !strcmp(r, "3")) ok("lume_web_avaliar(1 + 2) = 3");
    else { snprintf(b, sizeof b, "lume_web_avaliar(1 + 2) = '%s'", r); falha(b); }
    if (lume_web_avaliar("document.title", r, sizeof r, 5000) && !strcmp(r, "Lume Teste")) ok("lume_web_avaliar(document.title) = Lume Teste");
    else { snprintf(b, sizeof b, "document.title = '%s'", r); falha(b); }
    std::string ir = std::string(url) + "?ir=1";
    lume_web_ir(ir.c_str());
    esperar_cor(100, 100, 0xff8000, 15, "Page.navigate chegou (quadrado laranja)");

    // Desligar os quadros: depois de um respiro (o que já estava a caminho), mais nada chega mesmo com a página mudando.
    lume_web_quadros(0);
    usleep(1000000);
    lume_web_quadro(px.data(), W, H, &versao);
    lume_web_js("document.getElementById('c').style.background = '#ff00ff'");
    usleep(2500000);
    if (lume_web_quadro(px.data(), W, H, &versao) == 0) ok("lume_web_quadros(0): a página mudou e nenhum quadro chegou");
    else falha("lume_web_quadros(0) não parou os quadros");
    lume_web_quadros(1);
    esperar_cor(200, 500, 0xff00ff, 10, "lume_web_quadros(1) volta a mandar quadros (magenta)");

    // Widevine (a proteção que o Spotify Web exige) e som: só imprime, o script decide.
    const char* wv =
        "navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{initDataTypes:['cenc'],"
        "videoCapabilities:[{contentType:'video/mp4; codecs=\"avc1.42E01E\"'}],"
        "audioCapabilities:[{contentType:'audio/mp4; codecs=\"mp4a.40.2\"'}]}])"
        ".then(a => 'RESOLVEU (' + a.keySystem + ')', e => 'FALHOU (' + e.name + ': ' + e.message + ')')";
    printf("WIDEVINE: %s\n", lume_web_avaliar(wv, r, sizeof r, 15000) ? r : "(sem resposta)");
    printf("SOM-SAIDAS: %s\n", lume_web_avaliar("navigator.mediaDevices.enumerateDevices().then(l => l.filter(d => d.kind == 'audiooutput').length + ' saída(s) de áudio')", r, sizeof r, 5000) ? r : "(sem resposta)");
    printf("SOM-CONTEXTO: %s\n", lume_web_avaliar("tocar()", r, sizeof r, 5000) ? r : "(sem resposta)");
    fflush(stdout);
    const char* gravar = getenv("LUME_TESTE_GRAVAR");   // grava a placa de som virtual enquanto o tom toca
    if (gravar && *gravar) { int e = system(gravar); printf("gravação: saída %d\n", e); }
    else usleep(3000000);

    pid_t pid = pid_arquivo();
    lume_web_parar();
    // morto = sumiu ou virou zumbi (o processo que adota o Chrome no runner pode demorar para recolhê-lo)
    bool morto = pid > 0 && kill(pid, 0) != 0;
    if (!morto && pid > 0) {
        char cam[64], st[512] = {0}; snprintf(cam, sizeof cam, "/proc/%d/stat", (int)pid);
        FILE* f = fopen(cam, "r");
        if (f) { size_t n = fread(st, 1, sizeof st - 1, f); st[n] = 0; fclose(f); }
        const char* fecha = strrchr(st, ')');
        morto = !f || (fecha && fecha[1] == ' ' && fecha[2] == 'Z');
    }
    if (!lume_web_rodando() && morto) ok("lume_web_parar fechou o Chrome");
    else falha("o Chrome continua vivo depois de lume_web_parar");
    if (pid_arquivo() == 0) ok("o arquivo do pid foi apagado"); else falha("o arquivo do pid ficou");
    if (!lume_web_conectado()) ok("desconectado depois de parar"); else falha("ainda conectado depois de parar");
    printf(falhas ? "\n%d FALHA(S)\n" : "\ntudo certo\n", falhas);
    return falhas ? 1 : 0;
}
