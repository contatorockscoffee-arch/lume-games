/* Abre um core como o Lume abre (dlopen + retro_*) e mostra nome, versão e extensões.
 * Uso: testar-core arquivo.so   (sai com erro se faltar alguma função que o Lume usa) */
#include <dlfcn.h>
#include <stdio.h>
#include <string.h>
struct info { const char *nome, *versao, *ext; int need_fullpath, block_extract; };
static const char *FUNCS[] = { "retro_set_environment", "retro_set_video_refresh", "retro_set_audio_sample",
    "retro_set_audio_sample_batch", "retro_set_input_poll", "retro_set_input_state", "retro_init", "retro_deinit",
    "retro_get_system_info", "retro_get_system_av_info", "retro_set_controller_port_device", "retro_reset", "retro_run",
    "retro_serialize_size", "retro_serialize", "retro_unserialize", "retro_load_game", "retro_unload_game",
    "retro_get_memory_data", "retro_get_memory_size", 0 };
int main(int argc, char **argv) {
    if (argc < 2) { fprintf(stderr, "uso: testar-core arquivo.so\n"); return 2; }
    void *h = dlopen(argv[1], RTLD_NOW | RTLD_LOCAL);
    if (!h) { fprintf(stderr, "dlopen: %s\n", dlerror()); return 1; }
    for (int i = 0; FUNCS[i]; i++) if (!dlsym(h, FUNCS[i])) { fprintf(stderr, "falta %s\n", FUNCS[i]); return 1; }
    unsigned (*api)(void) = (unsigned (*)(void))dlsym(h, "retro_api_version");
    void (*gi)(struct info *) = (void (*)(struct info *))dlsym(h, "retro_get_system_info");
    struct info in; memset(&in, 0, sizeof in); gi(&in);
    printf("%s %s | api %u | ext: %s\n", in.nome ? in.nome : "?", in.versao ? in.versao : "?", api ? api() : 0, in.ext ? in.ext : "");
    return 0;
}
