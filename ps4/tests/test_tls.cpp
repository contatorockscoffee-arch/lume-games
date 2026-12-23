// Cliente do test_tls.sh: o lume_https.cpp de verdade contra o servidor local (certificados inventados).
// Uso: test_tls URL [-X METODO] [-H "Nome: valor"] [-pin IMPRESSAO] [-anos N]. Todo nome de host vai para 127.0.0.1.
#include <arpa/inet.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>
#include "lume_https.h"
extern "C" void* lume_alloc(size_t n) { return malloc(n); }
extern "C" void  lume_free(void* p) { free(p); }
static int anos = 0;
static int cConnect(void*, const char*, int port, char*, int) {
    int fd = socket(AF_INET, SOCK_STREAM, 0); sockaddr_in a; memset(&a, 0, sizeof a); a.sin_family = AF_INET; a.sin_port = htons((uint16_t)port); inet_pton(AF_INET, "127.0.0.1", &a.sin_addr);
    struct timeval tv = {10, 0}; setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
    return connect(fd, (sockaddr*)&a, sizeof a) ? -1 : fd;
}
static int cRead(void*, int h, unsigned char* b, size_t n) { return (int)recv(h, b, n, 0); }
static int cWrite(void*, int h, const unsigned char* b, size_t n) { return (int)send(h, b, n, MSG_NOSIGNAL); }
static void cClose(void*, int h) { close(h); }
static void cEntropy(void*, unsigned char* o, size_t n) { FILE* f = fopen("/dev/urandom", "rb"); if (fread(o, 1, n, f) != n) abort(); fclose(f); }
static void cNow(void*, uint32_t* d, uint32_t* s) { long long t = (long long)time(nullptr) + anos * 31536000LL; *d = (uint32_t)(t / 86400 + 719528); *s = (uint32_t)(t % 86400); }
static int cData(void*, const unsigned char*, size_t) { return 0; }
int main(int argc, char** argv) {
    LumeNet n; memset(&n, 0, sizeof n); n.connect = cConnect; n.read = cRead; n.write = cWrite; n.close = cClose; n.entropy = cEntropy; n.now = cNow; n.onData = cData;
    const char* metodo = "GET"; static char hdr[1024] = "";
    for (int i = 2; i + 1 < argc; i += 2) {
        if (!strcmp(argv[i], "-X")) metodo = argv[i + 1];
        else if (!strcmp(argv[i], "-H")) { strcat(hdr, argv[i + 1]); strcat(hdr, "\r\n"); }
        else if (!strcmp(argv[i], "-anos")) anos = atoi(argv[i + 1]);
#ifdef LUME_HTTPS_TEM_PIN
        else if (!strcmp(argv[i], "-pin")) n.pin = argv[i + 1];
#endif
    }
    n.extraHeaders = hdr[0] ? hdr : nullptr;
    char why[400] = "";
    int r = strcmp(metodo, "GET") ? lume_https_request(metodo, argv[1], &n, "x=1", 3, "text/plain", why, sizeof why) : lume_https_get(argv[1], &n, why, sizeof why);
    printf("%d %s\n", r, why);
    return 0;
}
