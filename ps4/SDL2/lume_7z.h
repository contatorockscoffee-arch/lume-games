// 2.5.0: extração de .7z no PS4 (só a Loja de compactados usa). Código próprio, sem biblioteca de fora:
// lê o formato 7z, LZMA, LZMA2, Copy e o filtro BCJ x86. Extrai em blocos, direto para o disco, sem pôr
// o arquivo na memória (jogo compactado tem dezenas de GB): a memória usada é a do dicionário do LZMA.
// Não abre: senha (AES), BCJ2, PPMd, BZip2, Deflate dentro de .7z. Nesses casos devolve -1 e why explica.
// Teste: ps4/tests/test_7z.c (o workflow cria .7z de verdade com o 7-Zip e confere byte a byte).
#pragma once
#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    // diz se o arquivo serve como "principal" (mainOut); NULL = qualquer um
    int (*accepts)(const char* name, void* user);
    // progresso: bytes já extraídos de total (soma dos arquivos), nome do arquivo atual
    void (*progress)(long long done, long long total, const char* name, void* user);
    void* user;
    volatile int* cancel;   // != 0: para (devolve -1, why = "Cancelado")
} LumeExtrair;

// Extrai todo o .7z para destDir (cria as pastas). mainOut recebe o caminho do arquivo principal
// (prioridade: .m3u, .cue, .ccd/.toc, outro aceito; empate = o maior). Devolve quantos arquivos extraiu, ou -1.
int lume_7z_all(const char* path, const char* destDir, const LumeExtrair* opt,
                char* mainOut, int mainLen, char* why, int whyLen);

// Só lê a lista (para teste e para saber o tamanho total antes): devolve o número de arquivos ou -1.
int lume_7z_list(const char* path, long long* totalOut, char* why, int whyLen);

#ifdef __cplusplus
}
#endif
