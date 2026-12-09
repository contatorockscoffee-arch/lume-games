#pragma once
#include <sys/stat.h>
static inline int sceKernelMkdir(const char* p, int m) { return mkdir(p, (mode_t)m); }
