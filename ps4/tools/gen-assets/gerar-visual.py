#!/usr/bin/env python3
"""Gera a letra (Hind) e as imagens da marca do Lume para o PS4 e o Bartop, a partir de docs/visual.

Uso (Linux ou WSL, de qualquer pasta; não instala nada do pip):
    python3 ps4/tools/gen-assets/gerar-visual.py            tudo
    python3 ps4/tools/gen-assets/gerar-visual.py fontes     só ps4/assets/fonts
    python3 ps4/tools/gen-assets/gerar-visual.py arte       só as imagens
Precisa de: libfreetype6 libharfbuzz0b libcairo2 librsvg2-2 (pacotes do Ubuntu/Debian).

Saídas:
    ps4/assets/fonts/<nome>.png + .fnt         desenho das letras e medidas (Bartop)
    ps4/assets/fonts-ps4/<nome>.png + .fnt     as mesmas, menores (PS4)
    ps4/assets/images/nome-lume.png            "Lume" em Hind Light 190, branco com transparência
    ps4/sce_sys/icon0.png                       ícone no menu do PS4 (24 bits, sem transparência)
    docs/visual/logo/fundo-ps4.png              fundo com a marca (fora do pacote: ver gerar_arte)
    linux/buildroot/overlay/usr/share/lume/logo.bgrx.gz   logo do Bartop ligando (ver usr/bin/lume-logo)

Formato do .fnt (lido por lume_add_font, em ps4/SDL2/lume_core.cpp; tudo inteiro):
    info <px> <subida> <descida> <altura da linha> <largura> <altura do png> <altura da maiúscula em 1/64 px>
    g <código> <x> <y> <w> <h> <ox> <oy> <avanço em 1/64 px>      ox/oy: do ponto da linha de base ao canto do desenho
    k <a> <b> <ajuste em 1/64 px>                                  só ASCII, e só ajustes a partir de 1/8 px
                                                                   (a Hind não traz ajuste para letras latinas: hoje sai nenhum)
A transparência guarda a cobertura exata de cada ponto. O navegador no Windows engrossa letra clara em fundo escuro;
essa correção depende da cor do texto e por isso fica no programa que desenha, não aqui.
"""
import ctypes as C
import gzip
import os
import re
import struct
import sys
import zlib

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(AQUI, '..', '..', '..'))
TTF = os.path.join(REPO, 'docs', 'visual', 'fontes')
LOGO = os.path.join(REPO, 'docs', 'visual', 'logo')
FONTES = os.path.join(REPO, 'ps4', 'assets', 'fonts')
# PS4 (2.6.4): a TV fica longe, mas a tela é Full HD e as letras do Bartop ocupavam espaço demais. Mesmos nomes,
# 20% menores, nunca abaixo de 17 px. O Bartop continua com ps4/assets/fonts (tela menor, 4:3).
FONTES_PS4, ESCALA_PS4, MENOR_PS4 = os.path.join(REPO, 'ps4', 'assets', 'fonts-ps4'), 0.8, 17
IMAGENS = os.path.join(REPO, 'ps4', 'assets', 'images')
SCE_SYS = os.path.join(REPO, 'ps4', 'sce_sys')
BARTOP = os.path.join(REPO, 'linux', 'buildroot', 'overlay', 'usr', 'share', 'lume')

# As mesmas medidas do modelo (ascent-override 96%, descent-override 26%)
SUBIDA, DESCIDA = 96, 26

EXTRAS = '•–—…‘’“”‹›™€×·−→←↑↓◀▶★✓♪'
TEXTO = sorted({*range(32, 127), *range(160, 384), *map(ord, EXTRAS)})
LETRAS = sorted(map(ord, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789# '))

ATLAS = [  # nome, peso, tamanho (px do CSS), caracteres
    ('s20', 'SemiBold', 20, TEXTO), ('s24', 'SemiBold', 24, TEXTO),
    ('r24', 'Regular', 24, TEXTO), ('m24', 'Medium', 24, TEXTO),
    ('r28', 'Regular', 28, TEXTO), ('m28', 'Medium', 28, TEXTO), ('m36', 'Medium', 36, TEXTO),
    ('l40', 'Light', 40, TEXTO), ('l58', 'Light', 58, TEXTO), ('l64', 'Light', 64, TEXTO),
    ('l120', 'Light', 120, LETRAS),
]

# Paleta de docs/visual/README.md
CARVAO, BRASA = (0x0F, 0x0D, 0x0B), (0xFF, 0x7A, 0x1F)
TEXTO_COR = '#F6F0E8'


# ---------------------------------------------------------------- PNG
def png(caminho, w, h, canais, dados):
    """Grava PNG de 8 bits: 2 canais = cinza+transparência, 3 = RGB (24 bits), 4 = RGBA."""
    tipo = {2: 4, 3: 2, 4: 6}[canais]
    passo = w * canais
    assert len(dados) == passo * h
    linhas, antes = bytearray(), bytes(passo)
    for y in range(h):
        linha = bytes(dados[y * passo:(y + 1) * passo])
        esq = bytes(canais) + linha[:-canais]
        opcoes = [linha, bytes((a - b) & 255 for a, b in zip(linha, esq)), bytes((a - b) & 255 for a, b in zip(linha, antes))]
        custo = [sum(min(v, 256 - v) for v in o) for o in opcoes]
        f = custo.index(min(custo))
        linhas.append(f)
        linhas += opcoes[f]
        antes = linha

    def bloco(nome, corpo):
        return struct.pack('>I', len(corpo)) + nome + corpo + struct.pack('>I', zlib.crc32(nome + corpo))
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    with open(caminho, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + bloco(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, tipo, 0, 0, 0))
                + bloco(b'IDAT', zlib.compress(bytes(linhas), 9)) + bloco(b'IEND', b''))
    print(f'{os.path.relpath(caminho, REPO)}: {w}x{h}, {os.path.getsize(caminho)} bytes')


# ---------------------------------------------------------------- FreeType e HarfBuzz (por ctypes)
L, P, I, U, S, US = C.c_long, C.c_void_p, C.c_int, C.c_uint, C.c_short, C.c_ushort


class Vetor(C.Structure):
    _fields_ = [('x', L), ('y', L)]


class Contorno(C.Structure):
    _fields_ = [('n_contours', S), ('n_points', S), ('points', P), ('tags', P), ('contours', P), ('flags', I)]


class Bitmap(C.Structure):
    _fields_ = [('rows', U), ('width', U), ('pitch', I), ('buffer', C.POINTER(C.c_ubyte)), ('num_grays', US),
                ('pixel_mode', C.c_ubyte), ('palette_mode', C.c_ubyte), ('palette', P)]


class Medidas(C.Structure):
    _fields_ = [(n, L) for n in ('width', 'height', 'horiBearingX', 'horiBearingY', 'horiAdvance', 'vertBearingX', 'vertBearingY', 'vertAdvance')]


class Desenho(C.Structure):
    _fields_ = [('library', P), ('face', P), ('next', P), ('glyph_index', U), ('generic', P * 2), ('metrics', Medidas),
                ('linearHoriAdvance', L), ('linearVertAdvance', L), ('advance', Vetor), ('format', I), ('bitmap', Bitmap),
                ('bitmap_left', I), ('bitmap_top', I), ('outline', Contorno)]


class Face(C.Structure):
    _fields_ = [('num_faces', L), ('face_index', L), ('face_flags', L), ('style_flags', L), ('num_glyphs', L),
                ('family_name', C.c_char_p), ('style_name', C.c_char_p), ('num_fixed_sizes', I), ('available_sizes', P),
                ('num_charmaps', I), ('charmaps', P), ('generic', P * 2), ('bbox', L * 4), ('units_per_EM', US),
                ('ascender', S), ('descender', S), ('height', S), ('max_advance_width', S), ('max_advance_height', S),
                ('underline_position', S), ('underline_thickness', S), ('glyph', C.POINTER(Desenho))]


PONTO = C.POINTER(Vetor)
F1 = C.CFUNCTYPE(I, PONTO, P)
F2 = C.CFUNCTYPE(I, PONTO, PONTO, P)
F3 = C.CFUNCTYPE(I, PONTO, PONTO, PONTO, P)


class Funcoes(C.Structure):
    _fields_ = [('move', F1), ('line', F1), ('conic', F2), ('cubic', F3), ('shift', I), ('delta', L)]


class HbTrecho(C.Structure):
    _fields_ = [('x_advance', C.c_int32), ('y_advance', C.c_int32), ('x_offset', C.c_int32), ('y_offset', C.c_int32), ('var', C.c_uint32)]


class HbOpcao(C.Structure):
    _fields_ = [('tag', C.c_uint32), ('value', C.c_uint32), ('start', U), ('end', U)]


SEM_ESCALA, SEM_AJUSTE, DESENHAR = 1, 2, 4   # FT_LOAD_NO_SCALE, FT_LOAD_NO_HINTING, FT_LOAD_RENDER


def lib(nome, **funcoes):
    b = C.CDLL(nome)
    for f, (volta, *args) in funcoes.items():
        getattr(b, f).restype, getattr(b, f).argtypes = volta, args
    return b


def div(a, b):
    """Divisão arredondada, só com inteiros (o resultado não depende da máquina)."""
    return (2 * a + b) // (2 * b)


class Fonte:
    ft = hb = biblioteca = None

    def __init__(self, peso):
        if not Fonte.ft:
            Fonte.ft = lib('libfreetype.so.6', FT_Init_FreeType=(I, P), FT_New_Face=(I, P, C.c_char_p, L, P),
                           FT_Set_Pixel_Sizes=(I, P, U, U), FT_Get_Char_Index=(U, P, C.c_ulong), FT_Load_Glyph=(I, P, U, C.c_int32),
                           FT_Set_Transform=(None, P, P, P), FT_Outline_Decompose=(I, P, P, P))
            Fonte.hb = lib('libharfbuzz.so.0', hb_blob_create_from_file=(P, C.c_char_p), hb_face_create=(P, P, U), hb_font_create=(P, P),
                           hb_font_set_scale=(None, P, I, I), hb_buffer_create=(P,), hb_buffer_clear_contents=(None, P),
                           hb_buffer_add_codepoints=(None, P, P, I, U, I), hb_buffer_guess_segment_properties=(None, P),
                           hb_shape=(None, P, P, P, U), hb_buffer_get_glyph_positions=(C.POINTER(HbTrecho), P, P))
            Fonte.biblioteca = P()
            assert not Fonte.ft.FT_Init_FreeType(C.byref(Fonte.biblioteca))
        arq = os.path.join(TTF, f'Hind-{peso}.ttf').encode()
        self.face = C.POINTER(Face)()
        assert not self.ft.FT_New_Face(self.biblioteca, arq, 0, C.byref(self.face)), arq
        self.em = self.face.contents.units_per_EM
        self.hbf = self.hb.hb_font_create(self.hb.hb_face_create(self.hb.hb_blob_create_from_file(arq), 0))
        self.hb.hb_font_set_scale(self.hbf, self.em, self.em)
        self.buf = self.hb.hb_buffer_create()
        self._pares = None

    def indice(self, cp):
        return self.ft.FT_Get_Char_Index(self.face, cp)

    def _abre(self, cp, modo):
        assert not self.ft.FT_Load_Glyph(self.face, self.indice(cp), modo), hex(cp)
        return self.face.contents.glyph.contents

    def avanco(self, cp):
        return self._abre(cp, SEM_ESCALA).metrics.horiAdvance          # em unidades da fonte

    def maiuscula(self):
        return self._abre(ord('H'), SEM_ESCALA).metrics.horiBearingY   # topo do contorno do H

    def desenho(self, cp, px, dx64=0):
        """Cobertura exata de cada ponto em 256 tons, sem ajuste à grade: (w, h, esquerda, topo, linhas)."""
        self.ft.FT_Set_Pixel_Sizes(self.face, 0, px)
        self.ft.FT_Set_Transform(self.face, None, C.byref(Vetor(dx64, 0)))
        g = self._abre(cp, SEM_AJUSTE | DESENHAR)
        b = g.bitmap
        linhas = [bytes(b.buffer[y * b.pitch:y * b.pitch + b.width]) for y in range(b.rows)]
        r = (b.width, b.rows, g.bitmap_left, g.bitmap_top, linhas)
        self.ft.FT_Set_Transform(self.face, None, None)
        return r

    def largura(self, cps):
        hb = self.hb
        hb.hb_buffer_clear_contents(self.buf)
        hb.hb_buffer_add_codepoints(self.buf, (C.c_uint32 * len(cps))(*cps), len(cps), 0, len(cps))
        hb.hb_buffer_guess_segment_properties(self.buf)
        # sem juntar letras (fi, fl): o Lume desenha letra por letra
        sem = [HbOpcao(int.from_bytes(t, 'big'), 0, 0, 0xFFFFFFFF) for t in (b'liga', b'clig', b'calt', b'dlig')]
        hb.hb_shape(self.hbf, self.buf, (HbOpcao * len(sem))(*sem), len(sem))
        n = U()
        pos = hb.hb_buffer_get_glyph_positions(self.buf, C.byref(n))
        return sum(pos[i].x_advance for i in range(n.value))

    def pares(self):
        """Ajuste entre letras vizinhas (ASCII), em unidades da fonte."""
        if self._pares is None:
            so = {c: self.largura([c]) for c in range(33, 127)}
            self._pares = {(a, b): v for a in so for b in so if (v := self.largura([a, b]) - so[a] - so[b])}
        return self._pares

    def caminho(self, texto):
        """Contorno do texto como caminho de SVG, em unidades da fonte, y para baixo, linha de base em 0."""
        p, x = [], 0
        for i, ch in enumerate(texto):
            if i:
                x += self.pares().get((ord(texto[i - 1]), ord(ch)), 0)

            def t(*vs):
                return ' '.join(f'{x + v.contents.x} {-v.contents.y}' for v in vs)

            def poe(letra):
                def f(*a):
                    p.append(letra + t(*a[:-1]))
                    return 0
                return f
            g = self._abre(ord(ch), SEM_ESCALA)
            fs = Funcoes(F1(poe('M')), F1(poe('L')), F2(poe('Q')), F3(poe('C')), 0, 0)
            assert not self.ft.FT_Outline_Decompose(C.byref(g.outline), C.byref(fs), None)
            x += g.metrics.horiAdvance
        return ''.join(p)


# ---------------------------------------------------------------- letras
def arruma(itens, largura):
    """Coloca os desenhos em fileiras, do mais alto para o mais baixo, com 1 ponto livre entre eles."""
    pos, x, y, alt = {}, 0, 0, 0
    for cp, (w, h, *_) in sorted(itens.items(), key=lambda i: (-i[1][1], -i[1][0], i[0])):
        if x + w > largura:
            x, y, alt = 0, y + alt + 1, 0
        pos[cp] = (x, y)
        x, alt = x + w + 1, max(alt, h)
    return pos, y + alt


def gerar_fontes(destino=FONTES, escala=1.0, menor=0):
    fontes, total = {}, 0
    os.makedirs(destino, exist_ok=True)
    for nome, peso, px, cps in ATLAS:
        px = max(menor, round(px * escala)) if escala != 1.0 else px
        f = fontes.setdefault(peso, None) or Fonte(peso)
        fontes[peso] = f
        itens = {}
        for cp in cps:
            if not f.indice(cp):
                continue
            d = f.desenho(cp, px)
            itens[cp] = d if d[0] and d[1] else (1, 1, 0, 1, [b'\0'])     # espaço: um ponto vazio
        lg, (pos, alt) = min(((lg, arruma(itens, lg)) for lg in (512, 1024)), key=lambda r: r[0] * r[1][1])
        tela = bytearray(b'\xff\0' * (lg * alt))                           # branco; o desenho fica na transparência
        for cp, (w, h, _, _, linhas) in itens.items():
            x, y = pos[cp]
            for i, linha in enumerate(linhas):
                ini = ((y + i) * lg + x) * 2 + 1
                tela[ini:ini + w * 2:2] = linha
        png(os.path.join(destino, nome + '.png'), lg, alt, 2, tela)

        sobe, desce = div(px * SUBIDA, 100), div(px * DESCIDA, 100)
        txt = [f'info {px} {sobe} {desce} {sobe + desce} {lg} {alt} {div(f.maiuscula() * px * 64, f.em)}']
        for cp, (w, h, esq, topo, _) in sorted(itens.items()):
            txt.append(f'g {cp} {pos[cp][0]} {pos[cp][1]} {w} {h} {esq} {-topo} {div(f.avanco(cp) * px * 64, f.em)}')
        for (a, b), v in sorted(f.pares().items()):
            v = div(v * px * 64, f.em)
            if abs(v) >= 8 and a in itens and b in itens:
                txt.append(f'k {a} {b} {v}')
        with open(os.path.join(destino, nome + '.fnt'), 'w', newline='\n', encoding='ascii') as s:
            s.write('\n'.join(txt) + '\n')
        faltam = [c for c in cps if c not in itens]
        total += lg * alt
        print(f'  {txt[0]} | {len(itens)} caracteres, {sum(c > 255 for c in itens)} acima de 255'
              + (' | a Hind não tem: ' + ' '.join(f'{chr(c)} U+{c:04X}' for c in faltam) if faltam else ''))
    print(f'memória dos desenhos no Lume (1 byte por ponto): {total} bytes')


# ---------------------------------------------------------------- imagens
def desenha_svg(svg, w, h):
    """SVG -> pontos BGRA (cor já multiplicada pela transparência), com librsvg e cairo."""
    cairo = lib('libcairo.so.2', cairo_image_surface_create=(P, I, I, I), cairo_create=(P, P), cairo_surface_flush=(None, P),
                cairo_image_surface_get_data=(P, P), cairo_image_surface_get_stride=(I, P), cairo_destroy=(None, P), cairo_surface_destroy=(None, P))
    rsvg = lib('librsvg-2.so.2', rsvg_handle_new_from_data=(P, C.c_char_p, C.c_size_t, P), rsvg_handle_render_document=(I, P, P, P, P))
    sup = cairo.cairo_image_surface_create(0, w, h)
    cr = cairo.cairo_create(sup)
    svg = svg.encode()
    doc = rsvg.rsvg_handle_new_from_data(svg, len(svg), None)
    assert doc, 'SVG inválido'
    assert rsvg.rsvg_handle_render_document(doc, cr, (C.c_double * 4)(0, 0, w, h), None), 'o SVG não foi desenhado'
    cairo.cairo_surface_flush(sup)
    assert cairo.cairo_image_surface_get_stride(sup) == w * 4
    dados = C.string_at(cairo.cairo_image_surface_get_data(sup), w * h * 4)
    cairo.cairo_destroy(cr)
    cairo.cairo_surface_destroy(sup)
    return dados


def miolo(arquivo):
    """Conteúdo do SVG da marca, sem a etiqueta <svg>."""
    with open(os.path.join(LOGO, arquivo), encoding='utf-8') as f:
        return re.search(r'<svg[^>]*>(.*)</svg>', f.read(), re.S).group(1)


def svg(w, h, corpo):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{corpo}</svg>'


def marca_e_nome(light, x, y, alt):
    """Marca com o nome ao lado, nas proporções da abertura do modelo (marca de 220, letra de 190, nome a 250)."""
    k = alt / 220
    m, letra = 220 / 83, 190 / light.em
    return (f'<g transform="translate({x} {y}) scale({k})"><g transform="scale({m}) translate(-16 -6)">{miolo("lume-marca.svg")}</g>'
            f'<path transform="translate(250 220) scale({letra})" fill="{TEXTO_COR}" d="{light.caminho("Lume")}"/></g>')


def largura_nome(light):
    """Largura da marca com o nome (na altura 220), até o fim do desenho do "e"."""
    xs = [float(v) for v in re.findall(r'(-?\d+) -?\d+', light.caminho('Lume'))]
    return 250 + max(xs) * 190 / light.em


def gerar_arte():
    light = Fonte('Light')

    # "Lume" para a abertura: o programa pinta com a cor do tema
    px, pena, partes = 190, 0, []
    for i, ch in enumerate('Lume'):
        if i:
            pena += light.pares().get((ord('Lume'[i - 1]), ord(ch)), 0)
        p64 = div(pena * px * 64, light.em)
        w, h, esq, topo, linhas = light.desenho(ord(ch), px, p64 % 64)
        partes.append((p64 // 64 + esq, -topo, w, h, linhas))
        pena += light.avanco(ord(ch))
    x0, y0 = min(p[0] for p in partes), min(p[1] for p in partes)
    x1, y1 = max(p[0] + p[2] for p in partes), max(p[1] + p[3] for p in partes)
    lg, alt = x1 - x0, y1 - y0
    tela = bytearray(b'\xff\xff\xff\0' * (lg * alt))
    for x, y, w, h, linhas in partes:
        for i, linha in enumerate(linhas):
            for j, v in enumerate(linha):
                o = ((y + i - y0) * lg + x + j - x0) * 4 + 3
                tela[o] = max(tela[o], v)
    png(os.path.join(IMAGENS, 'nome-lume.png'), lg, alt, 4, tela)
    print(f'  da linha de base (pena em 0,0) ao canto da imagem: x {x0:+d}, y {y0:+d}; linha de base na linha {-y0} da imagem; '
          f'avanço {div(pena * px * 64, light.em)}/64 px')

    # Ícone do PS4: o desenho do ícone com o laranja até a borda (o PS4 não aceita transparência nos cantos)
    icone = miolo('lume-icone.svg')
    cheio = icone.replace('rx="112"', 'rx="0"')
    assert cheio != icone, 'lume-icone.svg mudou: confira os cantos'
    d = desenha_svg(svg(512, 512, cheio), 512, 512)
    assert min(d[3::4]) == 255
    png(os.path.join(SCE_SYS, 'icon0.png'), 512, 512, 3, bytes(v for i in range(0, len(d), 4) for v in (d[i + 2], d[i + 1], d[i])))

    # Fundo do PS4: carvão com a luz saindo da marca. O pontilhado (Bayer) evita faixas no degradê escuro.
    w, h, alt_m = 1920, 1080, 200
    larg_m = largura_nome(light) * alt_m / 220
    mx, my = 960 - larg_m / 2, 540 - alt_m / 2          # 2.6.1: no centro (é a tela que o PS4 mostra enquanto o app abre)
    d = desenha_svg(svg(w, h, marca_e_nome(light, mx, my, alt_m)), w, h)
    bayer = [0]
    for n in (1, 2, 4):
        bayer = [4 * bayer[(y % n) * n + x % n] + (0, 2, 3, 1)[(y // n) * 2 + x // n] for y in range(2 * n) for x in range(2 * n)]
    lx, ly = mx + (80 - 16) * alt_m / 83, my + (78 - 6) * alt_m / 83       # o ponto de luz da marca
    saida = bytearray(w * h * 3)
    for y in range(h):
        for x in range(w):
            r2 = ((x - lx) / 1000) ** 2 + ((y - ly) / 720) ** 2
            luz = 0.17 * (1 - r2) ** 3 if r2 < 1 else 0.0
            lim = (bayer[(y % 8) * 8 + x % 8] + 0.5) / 64
            o = (y * w + x) * 4
            a = 255 - d[o + 3]
            s = (y * w + x) * 3
            for c in range(3):
                fundo = int(CARVAO[c] + (BRASA[c] - CARVAO[c]) * luz + lim)
                saida[s + c] = min(255, d[o + 2 - c] + (fundo * a + 127) // 255)
    # 2.6.2: o pic1.png NÃO vai para o pacote: o PS4 deixa essa imagem por cima do app até ele pedir para tirar (e o Lume não pede).
    png(os.path.join(LOGO, 'fundo-ps4.png'), w, h, 3, saida)

    # Bartop ligando: a logo em fundo preto (o da tela de texto), pronta para copiar para a tela (azul, verde, vermelho, 0)
    alt_m = 128
    w, h = 2 * round(largura_nome(light) * alt_m / 220 / 2), alt_m
    d = desenha_svg(svg(w, h, '<rect width="100%" height="100%"/>' + marca_e_nome(light, 0, 0, alt_m)), w, h)
    os.makedirs(BARTOP, exist_ok=True)
    arq = os.path.join(BARTOP, 'logo.bgrx.gz')
    with open(arq, 'wb') as f:
        f.write(gzip.compress(d, 9, mtime=0))
    print(f'{os.path.relpath(arq, REPO)}: {w}x{h} (os mesmos números ficam em usr/bin/lume-logo), {os.path.getsize(arq)} bytes')


if __name__ == '__main__':
    o_que = sys.argv[1] if len(sys.argv) > 1 else 'tudo'
    if o_que not in ('tudo', 'fontes', 'arte'):
        sys.exit(__doc__)
    if o_que != 'arte':
        gerar_fontes()
        gerar_fontes(FONTES_PS4, ESCALA_PS4, MENOR_PS4)
    if o_que != 'fontes':
        gerar_arte()
