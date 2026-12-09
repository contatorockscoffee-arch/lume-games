// O pouco do SDL que os sons do menu usam, com pthread: o teste roda sem o SDL instalado e o TSan enxerga tudo.
#pragma once
#include <pthread.h>
#include <stdint.h>
#include <time.h>
struct SDL_Thread { pthread_t t; int (*f)(void*); void* a; SDL_Thread* outra; };
static SDL_Thread* sdlSoltas = nullptr;   // soltas continuam alcançáveis: o corpo ainda usa, e não é vazamento
static inline void* sdlFalsoCorpo(void* p) { SDL_Thread* t = (SDL_Thread*)p; t->f(t->a); return nullptr; }
static inline SDL_Thread* SDL_CreateThread(int (*f)(void*), const char*, void* a) {
    SDL_Thread* t = new SDL_Thread{{}, f, a, nullptr};
    if (pthread_create(&t->t, nullptr, sdlFalsoCorpo, t)) { delete t; return nullptr; }
    return t;
}
static inline void SDL_WaitThread(SDL_Thread* t, int*) { if (t) { pthread_join(t->t, nullptr); delete t; } }
static inline void SDL_DetachThread(SDL_Thread* t) { pthread_detach(t->t); t->outra = sdlSoltas; sdlSoltas = t; }
static inline uint32_t SDL_GetTicks(void) { struct timespec s; clock_gettime(CLOCK_MONOTONIC, &s); return (uint32_t)(s.tv_sec * 1000 + s.tv_nsec / 1000000); }
