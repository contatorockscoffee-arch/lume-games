// Emuladores no Linux: o Lume pede /app0/sce_module/lume_<core>.prx e as funções <prefixo>_retro_*. O arquivo é uma
// biblioteca .so comum do core (funções retro_*), aberta com RTLD_LOCAL: cada core fica isolado, como os .prx no PS4.
// Sair da memória entre um jogo e outro é necessário: muitos cores guardam restos do jogo anterior em variáveis
// globais (Atari 800 não abria depois do 5200; SuperGrafx derrubava o Lume depois do PC Engine).
#pragma once
#include <dlfcn.h>
#include <stdio.h>
#include <string.h>
#include <mutex>
#include <vector>
static std::mutex modMtx; static std::vector<void*> mods;   // handle = índice + 1; NULL = já saiu da memória
static int lume_mod_abrir(const char* path) {
    void* h = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (!h) { printf("[linux] dlopen %s: %s\n", path, dlerror()); return -1; }
    std::lock_guard<std::mutex> g(modMtx);
    mods.push_back(h);
    return (int)mods.size();
}
static void* lume_mod_funcao(int handle, const char* symbol) {
    void* h = nullptr;
    { std::lock_guard<std::mutex> g(modMtx); if (handle >= 1 && (size_t)handle <= mods.size()) h = mods[handle - 1]; }
    if (!h || !symbol) return nullptr;
    void* p = dlsym(h, symbol);
    if (!p) { const char* r = strstr(symbol, "_retro_"); if (r) p = dlsym(h, r + 1); }   // snes9x2010_retro_run -> retro_run
    return p;
}
static int lume_mod_fechar(int handle) {
    void* h = nullptr;
    { std::lock_guard<std::mutex> g(modMtx); if (handle >= 1 && (size_t)handle <= mods.size()) { h = mods[handle - 1]; mods[handle - 1] = nullptr; } }
    return h && dlclose(h) == 0 ? 0 : -1;
}
