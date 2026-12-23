# Servidor do test_tls.sh (127.0.0.1, portas livres). Grava cada pedido recebido em <pasta>/pedidos.txt.
import http.server, os, ssl, sys, threading, urllib.parse

pasta = sys.argv[1]
portas = {}

class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        with open(os.path.join(pasta, "pedidos.txt"), "a") as f:
            f.write("%s %s auth=%s cookie=%s\n" % (self.command, self.path, self.headers.get("Authorization", "-"), self.headers.get("Cookie", "-")))
        u = urllib.parse.urlsplit(self.path)
        if u.path == "/vai":
            destino = urllib.parse.parse_qs(u.query)["para"][0]
            for nome, porta in portas.items():
                destino = destino.replace("{%s}" % nome, str(porta))
            self.send_response(302)
            self.send_header("Location", destino)
        else:
            self.send_response(401 if u.path == "/privado" and "Authorization" not in self.headers else 200)
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")
    do_POST = do_GET
    def log_message(self, *a):
        pass

class S(http.server.ThreadingHTTPServer):
    def handle_error(self, *a):
        pass

for nome in ["boa", "ec", "solta", "rep", "http"]:
    s = S(("127.0.0.1", 0), H)
    if nome != "http":
        c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        c.load_cert_chain(os.path.join(pasta, nome + ".pem"), os.path.join(pasta, nome + ".key"))
        s.socket = c.wrap_socket(s.socket, server_side=True)
    portas[nome] = s.server_address[1]
    threading.Thread(target=s.serve_forever, daemon=True).start()
with open(os.path.join(pasta, "portas.tmp"), "w") as f:
    f.write("".join("P_%s=%d\n" % p for p in portas.items()))
os.rename(os.path.join(pasta, "portas.tmp"), os.path.join(pasta, "portas"))
threading.Event().wait()
