// PS4 2.6.5: o PS4 limita quantas linhas paralelas um app pode ter. Ao retomar um magnet, o torrent cria várias de uma
// vez; quando o limite acabava, o erro saía com outras linhas vivas e o C++ fechava o Lume ao abrir (CE-34878-0,
// backtrace em std::terminate vindo do torrent). Aqui um pthread_create de mentira recusa linhas depois de 4: o
// programa tem que continuar vivo e a sessão parar normalmente. Magnet inventado, sem rede (sem tracker nem DHT).
#include "session.hpp"
#include <atomic>
#include <cerrno>
#include <chrono>
#include <cstdio>
#include <dlfcn.h>
#include <pthread.h>
#include <thread>

static std::atomic<int> criadas{0}, recusadas{0};
static std::atomic<int> limite{1 << 30};
extern "C" int pthread_create(pthread_t* t, const pthread_attr_t* a, void* (*f)(void*), void* arg) {
    using Fn = int (*)(pthread_t*, const pthread_attr_t*, void* (*)(void*), void*);
    static Fn real = reinterpret_cast<Fn>(dlsym(RTLD_NEXT, "pthread_create"));
    if (criadas.load() >= limite.load()) { recusadas++; return EAGAIN; }   // como o PS4 sem linha livre
    criadas++;
    return real(t, a, f, arg);
}

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    const std::string dir = argv[1];
    bt::SessionOptions op; op.enable_dht = false; op.metadata_timeout_sec = 2;
    bt::Session s(bt::MagnetLink::parse("magnet:?xt=urn:btih:00112233445566778899aabbccddeeff00112233&dn=Jogo%20Teste"), dir + "/baixa", op);
    limite = 4;   // progresso + tracker + 2 das 8 linhas de metadados
    try { s.start(); } catch (const std::exception& e) { std::printf("start: %s\n", e.what()); }
    std::printf("vivo; %d linha(s) recusada(s)\n", recusadas.load());
    return recusadas.load() > 0 ? 0 : 1;
}
