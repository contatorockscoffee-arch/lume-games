# Todo texto que o app pode mostrar usa só letras que existem nos atlas da Hind: sem isso aparece um quadradinho na tela.
# Lê os textos entre aspas do código (inclusive \xNN). O que vem de fora (catálogo, nomes) é conferido na tela pelo telas.cpp.
import os, re, sys
P = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
tem = None
for pasta, n in [(p, n) for p in ('fonts', 'fonts-ps4') for n in os.listdir(P + '/assets/' + p)]:   # Bartop e PS4
    if n.endswith('.fnt') and n != 'l120.fnt':      # l120 só tem A-Z e números (letra grande do salto)
        g = {int(l.split()[1]) for l in open(P + '/assets/' + pasta + '/' + n, encoding='utf-8') if l.startswith('g ')}
        tem = g if tem is None else tem & g
if not tem: sys.exit('nenhum atlas lido: o formato do .fnt mudou?')
ruim = 0
for pasta in (P + '/SDL2', P + '/../linux/app/compat'):
    for n in sorted(os.listdir(pasta)):
        if not n.endswith(('.cpp', '.h')) or n == 'retro_cores.gen.h': continue
        for i, l in enumerate(open(os.path.join(pasta, n), encoding='utf-8'), 1):
            if l.lstrip().startswith(('//', '#')) or 'printf("[' in l: continue
            for t in re.findall(r'"((?:[^"\\]|\\.)*)"', l.split(' // ')[0]):
                b = re.sub(rb'\\x([0-9A-Fa-f]{2})', lambda m: bytes([int(m.group(1), 16)]), t.encode())
                try: u = b.decode()
                except UnicodeDecodeError: continue        # pedaço de uma letra dividida, ou dado que não é texto
                f = sorted({c for c in u if ord(c) > 127 and ord(c) not in tem and ord(c) not in (0x200B, 0xFEFF)})
                if f: ruim += 1; print('%s:%d: sem desenho para %s em "%s"' % (n, i, ' '.join('U+%04X' % ord(c) for c in f), u[:70]))
print('letras: %d desenhos, %s' % (len(tem), 'ok' if not ruim else '%d textos com falta' % ruim)); sys.exit(1 if ruim else 0)
