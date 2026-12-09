// 2.6.5: renovar o link "a partir do mesmo link" (lume_resolver.h), com páginas e JSON inventados (example.com, Jogo Teste).
// Confere, para MediaFire, Google Drive, Pixeldrain, Sendspace e archive.org: qual página pedir, o link direto tirado dela,
// captcha/removido/erro, e que site desconhecido devolve o mesmo link. A "rede" é uma tabela de respostas falsas.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>
#include <map>
#include "lume_resolver.h"
#include "lume_dlguard.h"
static int falhas = 0;
static void confere(bool ok, const char* o) { if (!ok) { printf("FALHA: %s\n", o); falhas++; } }

struct Resp { int status; std::string corpo; bool naoTexto; };
static std::map<std::string, Resp> rede;
static int pedidos = 0;
static std::string ultimoPedido;
static int busca(void*, const char* url, char** corpo, int* len, int* naoTexto, char* why, int whyN) {
    pedidos++; ultimoPedido = url; *corpo = nullptr; *len = 0; *naoTexto = 0;
    auto it = rede.find(url);
    if (it == rede.end()) { snprintf(why, whyN, "sem resposta"); return 0; }
    if (it->second.naoTexto) { *naoTexto = 1; return it->second.status; }
    if (it->second.status >= 200 && it->second.status < 300) { *corpo = (char*)malloc(it->second.corpo.size() + 1); memcpy(*corpo, it->second.corpo.c_str(), it->second.corpo.size() + 1); *len = (int)it->second.corpo.size(); }
    return it->second.status;
}
static std::string b64(const std::string& s) {
    static const char* t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string o; size_t i = 0;
    for (; i + 2 < s.size(); i += 3) { unsigned v = ((unsigned char)s[i] << 16) | ((unsigned char)s[i+1] << 8) | (unsigned char)s[i+2]; o += t[v >> 18]; o += t[(v >> 12) & 63]; o += t[(v >> 6) & 63]; o += t[v & 63]; }
    if (i + 1 == s.size()) { unsigned v = (unsigned char)s[i] << 16; o += t[v >> 18]; o += t[(v >> 12) & 63]; o += "=="; }
    else if (i + 2 == s.size()) { unsigned v = ((unsigned char)s[i] << 16) | ((unsigned char)s[i+1] << 8); o += t[v >> 18]; o += t[(v >> 12) & 63]; o += t[(v >> 6) & 63]; o += '='; }
    return o;
}
struct R { int rc; LumeRes r; char why[300]; };
static R resolve(const char* link) {
    R x; memset(&x, 0, sizeof x); pedidos = 0;
    x.rc = lume_resolve_link(link, busca, nullptr, &x.r, x.why, sizeof x.why);
    return x;
}
static bool direto(const char* link, const char* esperado) { R x = resolve(link); return x.rc == LUME_RES_OK && !strcmp(x.r.url, esperado); }
static void pagina(const char* url, int st, const std::string& corpo) { rede[url] = Resp{st, corpo, false}; }

int main(int argc, char** argv) {
    // 1) site desconhecido ou que não é arquivo: o mesmo link, sem pedir nada
    const char* iguais[] = {
        "https://example.com/jogo-teste.pkg", "http://example.com/Jogo%20Teste.zip?t=1", "magnet:?xt=urn:btih:0000000000000000000000000000000000000000",
        "/data/lume/jogo-teste.torrent", "https://download9999.mediafire.com/abc/jogo-teste.zip", "https://www.mediafire.com/folder/abc123/Jogo_Teste",
        "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp", "https://docs.google.com/document/d/1AbCdEf/edit", "https://archive.org/download/jogo-teste/Jogo%20Teste.zip",
        "https://pixeldrain.com/", "https://www.sendspace.com/", "https://gs2.ww.prod.dl.playstation.net/gs2/ppkgo/prod/CUSA90001/jogo.pkg", "" };
    for (const char* l : iguais) { R x = resolve(l); confere(x.rc == LUME_RES_OK && !strcmp(x.r.url, l) && pedidos == 0 && !lume_resolve_conhece(l), l[0] ? l : "(vazio)"); }

    // 2) MediaFire
    std::string alvo = "https://download9999.mediafire.com/abc/jogo-teste.zip";
    const char* mf = "https://www.mediafire.com/file/abc123/jogo-teste.zip/file";
    confere(lume_resolve_conhece(mf), "mediafire é conhecido");
    pagina(mf, 200, "<html><div class=\"filename\">jogo-teste.zip</div><a class=\"input popsok\" aria-label=\"Download file\" href=\"#\" id=\"downloadButton\" data-scrambled-url=\"" + b64(alvo) + "\" rel=\"nofollow\">Download (1.2MB)</a></html>");
    { R x = resolve(mf); confere(x.rc == LUME_RES_OK && alvo == x.r.url && pedidos == 1 && ultimoPedido == mf, "mediafire: data-scrambled-url em base64"); }
    pagina(mf, 200, "<a id='downloadButton' href=\"https://download9999.mediafire.com/abc/jogo-teste.zip?a=1&amp;b=2\">Download</a>");
    confere(direto(mf, "https://download9999.mediafire.com/abc/jogo-teste.zip?a=1&b=2"), "mediafire: href do botão (com &amp;)");
    pagina(mf, 200, "<a href=\"#\" id=\"downloadButton\" data-scrambled-url=\"" + b64(alvo) + "\">x</a>");
    confere(direto(mf, alvo.c_str()), "mediafire: atributos em outra ordem");
    pagina(mf, 200, "<html><script src=\"https://challenges.example.com/cdn-cgi/challenge-platform/h/b\"></script>Just a moment...</html>");
    { R x = resolve(mf); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_BLOQUEADO && strstr(x.why, "captcha"), "mediafire: captcha para e avisa"); }
    pagina(mf, 200, "<html><h1>File Removed for Violation</h1></html>");
    { R x = resolve(mf); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU, "mediafire: arquivo removido"); }
    pagina(mf, 200, "<html>nada de botão aqui</html>");
    { R x = resolve(mf); confere(x.rc == LUME_RES_PARAR && x.why[0], "mediafire: sem botão para e avisa"); }
    rede[mf] = Resp{200, "", true};
    confere(direto(mf, mf), "mediafire: resposta que não é página = o próprio link é o arquivo");
    pagina(mf, 404, ""); { R x = resolve(mf); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU, "mediafire: 404 = sumiu"); }
    pagina(mf, 403, ""); { R x = resolve(mf); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_BLOQUEADO, "mediafire: 403 = pede verificação"); }
    pagina(mf, 503, ""); { R x = resolve(mf); confere(x.rc == LUME_RES_REDE && x.why[0], "mediafire: 503 = tentar de novo"); }
    rede.erase(mf);     { R x = resolve(mf); confere(x.rc == LUME_RES_REDE, "mediafire: sem rede = tentar de novo"); }

    // 3) Google Drive
    const char* dr = "https://drive.google.com/file/d/1AbCdEf_GhI-jKlMnOp/view?usp=sharing";
    const char* dr1 = "https://drive.usercontent.google.com/download?id=1AbCdEf_GhI-jKlMnOp&export=download&confirm=t";
    confere(lume_resolve_conhece(dr) && lume_resolve_conhece("https://drive.google.com/open?id=1AbCdEf") && lume_resolve_conhece("https://drive.google.com/uc?export=download&id=1AbCdEf"), "drive: formas do link");
    rede[dr1] = Resp{200, "", true};
    { R x = resolve(dr); confere(x.rc == LUME_RES_OK && !strcmp(x.r.url, dr1) && pedidos == 1 && ultimoPedido == dr1, "drive: arquivo pequeno vem direto do endereço confirm=t"); }
    pagina(dr1, 200, "<html><body><a href=\"/open?id=1AbCdEf_GhI-jKlMnOp\">Jogo Teste.zip</a> (2.3G)<form id=\"download-form\" action=\"https://drive.usercontent.google.com/download\" method=\"get\">"
        "<input type=\"hidden\" name=\"id\" value=\"1AbCdEf_GhI-jKlMnOp\"><input type=\"hidden\" name=\"export\" value=\"download\"><input type=\"hidden\" name=\"confirm\" value=\"t\">"
        "<input type=\"hidden\" name=\"uuid\" value=\"11111111-2222-3333-4444-555555555555\"><input type=\"submit\" value=\"Download anyway\"></form></body></html>");
    confere(direto(dr, "https://drive.usercontent.google.com/download?id=1AbCdEf_GhI-jKlMnOp&export=download&confirm=t&uuid=11111111-2222-3333-4444-555555555555"), "drive: formulário download-form do aviso de vírus");
    pagina(dr1, 200, "<form method=\"get\" action=\"https://drive.usercontent.google.com/download\" id=\"download-form\"><input name=\"id\" type=\"hidden\" value=\"1AbC\"><input value=\"a b&amp;c\" type=\"hidden\" name=\"at\"></form>");
    confere(direto(dr, "https://drive.usercontent.google.com/download?id=1AbC&at=a%20b%26c"), "drive: campos em outra ordem e valor com espaço");
    pagina(dr1, 200, "<form id=\"download-form\" action=\"https://example.com/roubo\"><input type=\"hidden\" name=\"id\" value=\"1\"></form>");
    confere(direto(dr, "https://drive.usercontent.google.com/download?id=1"), "drive: ação que não é do Google é ignorada");
    pagina(dr1, 200, "<html>Sorry, you can't view or download this file at this time. Too many users have viewed or downloaded this file recently.</html>");
    { R x = resolve(dr); confere(x.rc == LUME_RES_PARAR && strstr(x.why, "cota"), "drive: cota esgotada para e avisa"); }
    pagina(dr1, 200, "<html><title>Not Found</title>File not found</html>");
    { R x = resolve(dr); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU, "drive: arquivo não existe"); }
    pagina(dr1, 200, "<html><a href=\"https://accounts.google.com/ServiceLogin\">Entrar</a></html>");
    { R x = resolve(dr); confere(x.rc == LUME_RES_PARAR && strstr(x.why, "login"), "drive: pede login"); }

    // 4) Pixeldrain
    confere(direto("https://pixeldrain.com/u/AbCd1234", "https://pixeldrain.com/api/file/AbCd1234") && pedidos == 0, "pixeldrain: /u/<id> vira /api/file/<id> sem pedir nada");
    confere(direto("https://pixeldrain.com/api/file/AbCd1234?download", "https://pixeldrain.com/api/file/AbCd1234"), "pixeldrain: /api/file/<id>");
    const char* pl = "https://pixeldrain.com/l/ListaX9";
    pagina("https://pixeldrain.com/api/list/ListaX9", 200, "{\"success\":true,\"id\":\"ListaX9\",\"title\":\"Jogo Teste\",\"files\":[{\"detail_href\":\"/file/ArqUm01/info\",\"id\":\"ArqUm01\",\"name\":\"a.zip\",\"size\":10},{\"id\":\"ArqDois2\",\"name\":\"b.zip\"}]}");
    confere(direto(pl, "https://pixeldrain.com/api/file/ArqUm01") && pedidos == 1, "pixeldrain: lista usa o primeiro arquivo");
    pagina("https://pixeldrain.com/api/list/ListaX9", 200, "{\"success\":false,\"value\":\"list_not_found\"}");
    { R x = resolve(pl); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU, "pixeldrain: lista sumiu"); }

    // 5) Sendspace
    const char* sp = "https://www.sendspace.com/file/abc123";
    pagina(sp, 200, "<html><b>File Size:</b> 10.5MB <a id=\"download_button\" class=\"download_page_button button1\" href=\"https://fs99.sendspace.com/dl/0123456789/jogo-teste.zip\">Download</a></html>");
    { R x = resolve(sp); confere(x.rc == LUME_RES_OK && !strcmp(x.r.url, "https://fs99.sendspace.com/dl/0123456789/jogo-teste.zip") && !strcmp(x.r.referer, sp), "sendspace: href do botão e Referer da página"); }
    pagina(sp, 200, "<html>The file you requested is not available. It has been deleted.</html>");
    { R x = resolve(sp); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU, "sendspace: arquivo apagado"); }
    pagina(sp, 200, "<html><div class=\"g-recaptcha\"></div></html>");
    { R x = resolve(sp); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_BLOQUEADO && strstr(x.why, "captcha"), "sendspace: captcha"); }
    pagina(sp, 200, "<html>sem botão</html>");
    { R x = resolve(sp); confere(x.rc == LUME_RES_PARAR, "sendspace: sem botão"); }

    // 6) archive.org
    const char* ar = "https://archive.org/details/jogo-teste_01";
    const char* meta = "https://archive.org/metadata/jogo-teste_01";
    pagina(meta, 200, "{\"created\":1,\"files_count\":4,\"files\":["
        "{\"name\":\"jogo-teste_01_meta.xml\",\"source\":\"original\",\"size\":\"99999999\"},"
        "{\"name\":\"Jogo Teste (USA).zip\",\"source\":\"original\",\"size\":\"500\"},"
        "{\"name\":\"disco\\/Jogo Teste \\u00e9.7z\",\"source\":\"original\",\"size\":\"9000\",\"x\":{\"name\":\"falso\",\"y\":[1,2]}},"
        "{\"name\":\"Jogo Teste.jpg\",\"source\":\"derivative\",\"size\":\"90000000\"},"
        "{\"name\":\"__ia_thumb.jpg\",\"source\":\"original\",\"size\":\"8000000\"}],\"metadata\":{\"title\":\"Jogo Teste\"}}");
    confere(direto(ar, "https://archive.org/download/jogo-teste_01/disco/Jogo%20Teste%20%C3%A9.7z") && pedidos == 1 && ultimoPedido == meta, "archive: /details vira /metadata e escolhe o maior original");
    pagina(meta, 200, "{\"metadata\":{},\"files\":[{\"name\":\"a.zip\",\"source\":\"original\",\"size\":\"10\"},{\"name\":\"b.zip\",\"source\":\"original\",\"size\":\"20\"},{\"name\":\"c.zip\",\"sou");
    confere(direto(ar, "https://archive.org/download/jogo-teste_01/b.zip"), "archive: texto cortado no fim usa o que já leu");
    pagina(meta, 200, "{\"is_dark\":true,\"metadata\":{\"title\":\"x\"},\"files\":[{\"name\":\"a.zip\",\"source\":\"original\",\"size\":\"10\"}]}");
    { R x = resolve(ar); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU, "archive: item retirado do ar"); }
    pagina(meta, 200, "{}");
    { R x = resolve(ar); confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU, "archive: item não existe"); }
    pagina(meta, 200, "{\"metadata\":{\"title\":\"x\"},\"files\":[{\"name\":\"a_meta.xml\",\"source\":\"original\",\"size\":\"10\"},{\"name\":\"b.jpg\",\"source\":\"derivative\"}]}");
    { R x = resolve(ar); confere(x.rc == LUME_RES_PARAR, "archive: sem arquivos originais"); }

    // 7) o link da lista continua sendo o que fica gravado no .part.src; o direto nunca é gravado
    char part[460]; snprintf(part, sizeof part, "%s/jogo-teste.pkg.part", argc > 1 ? argv[1] : ".");
    pagina(mf, 200, "<a id=\"downloadButton\" href=\"#\" data-scrambled-url=\"" + b64(alvo) + "\">x</a>");
    {
        char fixo[1100]; lume_src_choose(part, 0, mf, fixo, sizeof fixo);
        R x = resolve(mf); confere(x.rc == LUME_RES_OK && alvo == x.r.url, "resolve de novo no mesmo link (retomada)");
        char lido[1100]; lume_src_read(part, lido, sizeof lido);
        char fonte[1100]; lume_src_choose(part, 1, mf, fonte, sizeof fonte);
        confere(!strcmp(lido, mf) && !strcmp(fonte, mf), ".part.src continua sendo o link da lista");
        lume_src_forget(part);
    }

    // 8) códigos HTTP da página
    { LumeRes a, b; memset(&a, 0, sizeof a); memset(&b, 0, sizeof b);
      confere(lume_resolve_http(410, &a) == 1 && a.acao == LUME_RES_SUMIU && lume_resolve_http(429, &b) == 0, "códigos HTTP da página"); }
    {   // BlueRoms: link assinado vencido -> página do jogo -> /download/<código> -> link assinado novo do MESMO arquivo
        const char* velho = "https://files.blueroms.ws/ps1/Jogo%20Teste%20%28USA%29/Jogo%20Teste%20%28USA%29.7z?expires=1000&sig=00aa";
        const char* novo = "https://files.blueroms.ws/ps1/Jogo%20Teste%20%28USA%29/Jogo%20Teste%20%28USA%29.7z?expires=2000000000&sig=11bb";
        confere(lume_resolve_conhece(velho), "BlueRoms é conhecido");
        pagina("https://www.blueroms.ws/game/ps1/jogo_teste", 200, "<html><a href=\"/download/gAAAA-teste_1\" class=\"btn\">Download Now</a></html>");
        pagina("https://www.blueroms.ws/download/gAAAA-teste_1", 200, std::string("<a href=\"https://files.blueroms.ws/ps1/Outro%20Jogo/Outro.7z?expires=2000000000&amp;sig=99\">x</a>")
               + "<a href=\"https://files.blueroms.ws/ps1/Jogo%20Teste%20%28USA%29/Jogo%20Teste%20%28USA%29.7z?expires=2000000000&amp;sig=11bb\">Baixar</a>");
        R x = resolve(velho);
        confere(x.rc == LUME_RES_OK && !strcmp(x.r.url, novo) && !strcmp(x.r.referer, "https://www.blueroms.ws/download/gAAAA-teste_1") && pedidos == 2, "BlueRoms: link vencido renovado pelo botão de download");
        // link que ainda vale: usa como está, sem abrir página
        const char* valendo = "https://files.blueroms.ws/ps1/Jogo%20Teste%20%28USA%29/Jogo%20Teste%20%28USA%29.7z?expires=4000000000&sig=22cc";
        x = resolve(valendo); confere(x.rc == LUME_RES_OK && !strcmp(x.r.url, valendo) && pedidos == 0, "BlueRoms: link que ainda vale não abre página");
        // endereço com exceção: o primeiro dá 404, o segundo ("__") é o certo
        pagina("https://www.blueroms.ws/game/ps1/outro_teste", 404, "");
        pagina("https://www.blueroms.ws/game/ps1/outro_teste__", 200, "<a href=\"/download/zz9\">Download Now</a>");
        pagina("https://www.blueroms.ws/download/zz9", 200, "<a href='https://files.blueroms.ws/ps1/Outro%20Teste%20%28USA%29/Outro%20Teste%20%28USA%29.7z?expires=2000000000&amp;sig=33'>x</a>");
        x = resolve("https://files.blueroms.ws/ps1/Outro%20Teste%20%28USA%29/Outro%20Teste%20%28USA%29.7z?expires=1000&sig=1");
        confere(x.rc == LUME_RES_OK && strstr(x.r.url, "sig=33") && pedidos == 3, "BlueRoms: tenta o próximo endereço quando a página não existe");
        // página de outra versão do jogo: nunca baixa outro arquivo; acabaram os endereços -> aviso claro
        pagina("https://www.blueroms.ws/game/ps1/versao_teste", 200, "<a href=\"/download/vv\">Download Now</a>");
        pagina("https://www.blueroms.ws/download/vv", 200, "<a href=\"https://files.blueroms.ws/ps1/Versao%20Teste%20%28Europe%29/Versao%20Teste%20%28Europe%29.7z?expires=2000000000&amp;sig=44\">x</a>");
        for (const char* s : {"versao_teste__", "versao_teste_usa", "versao_teste_usa"}) pagina((std::string("https://www.blueroms.ws/game/ps1/") + s).c_str(), 404, "");
        x = resolve("https://files.blueroms.ws/ps1/Versao%20Teste%20%28USA%29/Versao%20Teste%20%28USA%29.7z?expires=1000&sig=1");
        confere(x.rc == LUME_RES_PARAR && x.r.acao == LUME_RES_SUMIU && !strstr(x.r.url, "Europe"), "BlueRoms: outra versão não é baixada no lugar");
        // regras do endereço da página
        char sl[200];
        confere(lume_res_blue_slug("Tony Teste's Pro (USA)", 0, sl, sizeof sl) && !strcmp(sl, "tony_teste_s_pro"), "endereço: apóstrofo vira _");
        confere(lume_res_blue_slug("Samurai Teste IV - Amakusa's (USA)", 0, sl, sizeof sl) && !strcmp(sl, "samurai_teste_iv_amakusa_s"), "endereço: ' - ' vira um _ só");
        confere(lume_res_blue_slug("Jogo Teste (USA) (Disc 1)", 2, sl, sizeof sl) && !strcmp(sl, "jogo_teste_usa_disc_1"), "endereço com região");
    }
    if (falhas) { printf("%d falha(s)\n", falhas); return 1; }
    puts("resolver ok"); return 0;
}
