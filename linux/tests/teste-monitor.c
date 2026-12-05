/* Teste do vigia de monitor (linux/app/compat/lume_linux_monitor.h) com uma /sys/class/drm inventada.
 * Uso: teste-monitor <pasta>   — o script de teste monta a pasta e muda os arquivos entre as chamadas. */
#include "lume_linux_monitor.h"
int main(int argc, char** argv) {
    (void)argc; setenv("LUME_DRM_DIR", argv[1], 1);
    char a[1024]; lume_linux_monitor_assinatura(a, sizeof a); printf("%s\n", a);
    return 0;
}
