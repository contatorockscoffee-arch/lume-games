// O Lume cai de propósito (endereço inválido): o registro mostra onde e o código de saída continua o da queda.
#include "lume_linux_queda.h"
__attribute__((noinline)) void funcao_que_cai(volatile int* p) { *p = 1; }
int main(void) { lume_queda_instalar(); funcao_que_cai((volatile int*)16); return 0; }
