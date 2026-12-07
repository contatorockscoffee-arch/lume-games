// Core inventado que guarda restos do jogo anterior: conta quantos jogos abriu desde que entrou na memória.
static int jogos = 0;
int retro_api_version(void) { return ++jogos; }
