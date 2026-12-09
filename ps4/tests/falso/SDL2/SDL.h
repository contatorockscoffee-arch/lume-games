// SDL de mentira: só threads, mutex e relógio, para compilar a parte sem tela do app nos testes (sem instalar nada).
#pragma once
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
typedef pthread_mutex_t SDL_mutex; typedef pthread_t SDL_Thread; typedef uint32_t Uint32;
static inline SDL_mutex* SDL_CreateMutex() { SDL_mutex* m = (SDL_mutex*)malloc(sizeof *m); pthread_mutexattr_t a; pthread_mutexattr_init(&a); pthread_mutexattr_settype(&a, PTHREAD_MUTEX_RECURSIVE); pthread_mutex_init(m, &a); return m; }
static inline int SDL_LockMutex(SDL_mutex* m) { return m ? pthread_mutex_lock(m) : -1; }
static inline int SDL_UnlockMutex(SDL_mutex* m) { return m ? pthread_mutex_unlock(m) : -1; }
static inline void SDL_Delay(Uint32 ms) { usleep(ms * 1000); }
static inline Uint32 SDL_GetTicks() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (Uint32)(t.tv_sec * 1000ll + t.tv_nsec / 1000000); }
struct FalsoThread { int (*f)(void*); void* u; };
static inline void* falsoRoda(void* p) { FalsoThread t = *(FalsoThread*)p; free(p); t.f(t.u); return nullptr; }
static inline SDL_Thread* SDL_CreateThread(int (*f)(void*), const char*, void* u) { FalsoThread* t = (FalsoThread*)malloc(sizeof *t); t->f = f; t->u = u; SDL_Thread* h = (SDL_Thread*)malloc(sizeof *h); if (pthread_create(h, nullptr, falsoRoda, t)) { free(h); free(t); return nullptr; } return h; }
static inline void SDL_DetachThread(SDL_Thread* t) { pthread_detach(*t); free(t); }
static inline const char* SDL_GetError() { return ""; }
