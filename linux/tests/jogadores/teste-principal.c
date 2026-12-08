// Controle principal (lume_linux_principal.h), com controles de mentira: cada letra é um controle, "." é lugar livre.
#include <stdio.h>
#include <string.h>
#include "lume_linux_principal.h"
static void ve(const char* t) {
    static char c[256]; void* l[8]; char s[9] = ""; int n = (int)strlen(t);
    for (int i = 0; i < n; i++) l[i] = t[i] == '.' ? 0 : &c[(unsigned char)t[i]];
    int r = lume_linux_principal(l, n);
    for (int i = 0; i < n; i++) s[i] = l[i] ? (char)((char*)l[i] - c) : '.';
    printf("%s>%s:%d ", t, s, r);
}
int main(void) { ve("...."); ve("A..."); ve("AB.."); ve(".B.."); ve(".BC."); ve("...D"); ve("A.C."); puts(""); return 0; }
