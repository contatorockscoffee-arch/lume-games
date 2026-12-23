#!/usr/bin/env python3
# Gera ps4/SDL2/lume_cas.gen.h: as autoridades raiz (CAs públicas) que o cliente HTTPS do Lume (lume_https.cpp) aceita.
# Fonte: as CAs da Mozilla instaladas no sistema (pacote ca-certificates). Só certificados públicos, nenhuma chave privada.
# Uso: python3 -I ps4/tools/gerar-cas.py [--saida ARQUIVO] [certificados.pem ou pasta ...]
# Sem argumentos: /usr/share/ca-certificates/mozilla. Rode de novo de tempos em tempos (CAs entram e saem) e confira o diff.
import base64, datetime, glob, hashlib, os, re, sys

def tlv(b, i):
    """(tag, início do valor, fim) do elemento DER em b[i:]"""
    tag, n, i = b[i], b[i + 1], i + 2
    if n & 0x80:
        k = n & 0x7F
        n, i = int.from_bytes(b[i:i + k], "big"), i + k
    return tag, i, i + n

def filhos(b, ini, fim):
    while ini < fim:
        tag, v, f = tlv(b, ini)
        yield tag, ini, v, f
        ini = f

def hora(b, tag, v, f):
    s = b[v:f].decode()
    if tag == 0x17:
        s = ("19" if int(s[:2]) >= 50 else "20") + s
    return datetime.datetime.strptime(s[:14], "%Y%m%d%H%M%S")

RSA = bytes.fromhex("2a864886f70d010101")
EC = bytes.fromhex("2a8648ce3d0201")
CURVAS = {bytes.fromhex("2a8648ce3d030107"): 23, bytes.fromhex("2b81040022"): 24, bytes.fromhex("2b81040023"): 25}

def ancora(der):
    _, v, f = tlv(der, 0)
    _, _, tv, tf = next(filhos(der, v, f))
    campos = list(filhos(der, tv, tf))
    if campos[0][0] == 0xA0:
        campos = campos[1:]
    # serial, algoritmo, emissor, validade, assunto, chave
    validade, assunto, spki = campos[3], campos[4], campos[5]
    ate = list(filhos(der, validade[2], validade[3]))[1]
    dn = der[assunto[1]:assunto[3]]
    alg, chave = list(filhos(der, spki[2], spki[3]))[:2]
    oids = list(filhos(der, alg[2], alg[3]))
    oid = der[oids[0][2]:oids[0][3]]
    bits = der[chave[2] + 1:chave[3]]
    nome = ""
    for m in re.finditer(rb"\x06\x03\x55\x04[\x03\x0a\x0b]", dn):
        _, a, z = tlv(dn, m.end())
        nome = dn[a:z].decode("utf-8", "replace")
    r = {"dn": dn, "ate": hora(der, ate[0], ate[2], ate[3]), "nome": nome, "sha": hashlib.sha256(der).hexdigest()}
    if oid == RSA:
        _, v, f = tlv(bits, 0)
        n, e = [bits[x[2]:x[3]].lstrip(b"\0") for x in filhos(bits, v, f)]
        r.update(tipo="RSA", a=n, b=e)
    elif oid == EC and der[oids[1][2]:oids[1][3]] in CURVAS:
        r.update(tipo="EC", curva=CURVAS[der[oids[1][2]:oids[1][3]]], a=bits)
    else:
        return None
    return r

def ler(caminhos):
    for c in caminhos:
        for arq in sorted(glob.glob(os.path.join(c, "*.crt"))) if os.path.isdir(c) else [c]:
            for m in re.finditer(r"-----BEGIN CERTIFICATE-----(.*?)-----END CERTIFICATE-----", open(arq, errors="replace").read(), re.S):
                yield base64.b64decode("".join(m.group(1).split()))

def vetor(nome, d):
    linhas = [",".join("0x%02x" % x for x in d[i:i + 20]) for i in range(0, len(d), 20)]
    return "static unsigned char %s[] = {\n%s\n};\n" % (nome, ",\n".join(linhas))

def main():
    args = sys.argv[1:]
    saida = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "SDL2", "lume_cas.gen.h")
    if args[:1] == ["--saida"]:
        saida, args = args[1], args[2:]
    agora = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    cas, vistos = [], set()
    for der in ler(args or ["/usr/share/ca-certificates/mozilla"]):
        r = ancora(der)
        if r and r["sha"] not in vistos and r["ate"] > agora:
            vistos.add(r["sha"])
            cas.append(r)
    if not cas:
        sys.exit("nenhuma CA encontrada")
    out = ["// GERADO por ps4/tools/gerar-cas.py (%s, %d autoridades). Não edite à mão." % (agora.date(), len(cas)),
           "// Autoridades raiz públicas aceitas pelo lume_https.cpp.\n#pragma once\n#include \"bearssl.h\"\n"]
    itens = []
    for i, c in enumerate(cas):
        out.append("// %s (vale até %s)" % (re.sub(r"[^ -~À-ÿ]", "?", c["nome"]).replace("\\", "/"), c["ate"].date()))
        out.append(vetor("lume_ca%d_dn" % i, c["dn"]) + vetor("lume_ca%d_a" % i, c["a"]))
        if c["tipo"] == "RSA":
            out.append(vetor("lume_ca%d_b" % i, c["b"]))
            k = "{ BR_KEYTYPE_RSA, { .rsa = { lume_ca%d_a, %d, lume_ca%d_b, %d } } }" % (i, len(c["a"]), i, len(c["b"]))
        else:
            k = "{ BR_KEYTYPE_EC, { .ec = { %d, lume_ca%d_a, %d } } }" % (c["curva"], i, len(c["a"]))
        itens.append("    { { lume_ca%d_dn, %d }, BR_X509_TA_CA, %s }," % (i, len(c["dn"]), k))
    out.append("static const br_x509_trust_anchor LUME_CAS[] = {\n%s\n};" % "\n".join(itens))
    out.append("#define LUME_CAS_N (sizeof LUME_CAS / sizeof LUME_CAS[0])")
    open(saida, "w", encoding="utf-8", newline="\n").write("\n".join(out) + "\n")
    print("%s: %d autoridades" % (os.path.normpath(saida), len(cas)))

main()
