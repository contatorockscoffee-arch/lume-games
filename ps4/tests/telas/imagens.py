# Só a biblioteca padrão: abre os PNG do app para o teste e grava as fotos das telas em PNG.
# python3 imagens.py abre PASTA_ASSETS SAIDA     -> SAIDA/<pasta>-<nome>.bin: largura, altura (int32) e RGBA
# python3 imagens.py grava PASTA                 -> cada .ppm da pasta vira .png
import os, struct, sys, zlib


def abre(arq):
    d = open(arq, 'rb').read()
    assert d[:8] == b'\x89PNG\r\n\x1a\n', arq
    p, idat, plte, trns = 8, b'', b'', b''
    while p < len(d):
        n, t = struct.unpack('>I4s', d[p:p + 8])
        c = d[p + 8:p + 8 + n]
        p += n + 12
        if t == b'IHDR': w, h, bits, cor, _, _, ent = struct.unpack('>IIBBBBB', c)
        elif t == b'IDAT': idat += c
        elif t == b'PLTE': plte = c
        elif t == b'tRNS': trns = c
    assert bits == 8 and not ent, arq + ': PNG fora do padrão do app (8 bits, sem entrelaçar)'
    ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[cor]
    raw, l = zlib.decompress(idat), w * ch
    ant, linhas = bytearray(l), []
    for y in range(h):
        f = raw[y * (l + 1)]
        a = bytearray(raw[y * (l + 1) + 1:(y + 1) * (l + 1)])
        if f == 1:
            for i in range(ch, l): a[i] = (a[i] + a[i - ch]) & 255
        elif f == 2:
            a = bytearray((x + b) & 255 for x, b in zip(a, ant))
        elif f == 3:
            for i in range(l): a[i] = (a[i] + (((a[i - ch] if i >= ch else 0) + ant[i]) >> 1)) & 255
        elif f == 4:
            for i in range(l):
                e, c, d2 = (a[i - ch] if i >= ch else 0), ant[i], (ant[i - ch] if i >= ch else 0)
                q = e + c - d2
                pe, pc, pd = abs(q - e), abs(q - c), abs(q - d2)
                a[i] = (a[i] + (e if pe <= pc and pe <= pd else c if pc <= pd else d2)) & 255
        linhas.append(a)
        ant = a
    px, o = b''.join(linhas), bytearray(w * h * 4)
    if cor == 6: o[:] = px
    elif cor == 2:
        for k in range(3): o[k::4] = px[k::3]
        o[3::4] = b'\xff' * (w * h)
    elif cor == 4: o[0::4] = o[1::4] = o[2::4] = px[0::2]; o[3::4] = px[1::2]
    elif cor == 0: o[0::4] = o[1::4] = o[2::4] = px; o[3::4] = b'\xff' * (w * h)
    else:
        for k in range(3): o[k::4] = px.translate(bytes(plte[i * 3 + k] if i * 3 + k < len(plte) else 0 for i in range(256)))
        o[3::4] = px.translate(bytes(trns[i] if i < len(trns) else 255 for i in range(256)))
    return w, h, bytes(o)


def grava(arq, w, h, rgb):
    raw = b''.join(b'\0' + rgb[y * w * 3:(y + 1) * w * 3] for y in range(h))
    p = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(arq, 'wb').write(b'\x89PNG\r\n\x1a\n' + p(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + p(b'IDAT', zlib.compress(raw, 6)) + p(b'IEND', b''))


if __name__ == '__main__':
    if sys.argv[1] == 'abre':
        os.makedirs(sys.argv[3], exist_ok=True)
        for pasta in ('fonts', 'fonts-ps4', 'images', 'consoles'):
            for n in sorted(os.listdir(os.path.join(sys.argv[2], pasta))):
                a = os.path.join(sys.argv[2], pasta, n)
                if n.endswith('.png'):
                    w, h, d = abre(a)
                    open(os.path.join(sys.argv[3], pasta + '-' + n[:-4] + '.bin'), 'wb').write(struct.pack('<ii', w, h) + d)
                elif n.endswith('.fnt'):
                    open(os.path.join(sys.argv[3], pasta + '-' + n), 'wb').write(open(a, 'rb').read())
    else:
        for n in sorted(os.listdir(sys.argv[2])):
            if not n.endswith('.ppm'): continue
            a = os.path.join(sys.argv[2], n)
            _, wh, _, px = open(a, 'rb').read().split(b'\n', 3)
            w, h = map(int, wh.split())
            grava(a[:-4] + '.png', w, h, px)
            os.remove(a)
