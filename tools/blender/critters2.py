# Creative critters, second batch: models for the seven creatures that only
# had box models (stag, duck, grizzly, crab, alpaca, scarab, boar). Same
# painted-block style as survival.py / dimmobs.py, our own designs.
# Run: Blender -b --python tools/blender/critters2.py -- [kind ...]
#
# Parts: the usual contract (head, tail, wingL/R, legFL/FR/BL/BR) plus two
# of our own that pets.js animates: pinchL / pinchR, the crab's moving claw
# fingers (they open and close). The duck's wings flap because its creature
# entry has model.flap. The creature faces -z; the "L" side is at +x.
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from blocky import run  # noqa: E402
from survival import sty, on, chain, C, eye, seg, hline, strokes, curls, feathers, nostril, OUT  # noqa: E402
from dimmobs import GlowCreature  # noqa: E402

PREV = os.environ.get('BP_PREV', '/tmp/bpt/critters2/blender')


# ------------------------------------------------------------ paint helpers

def fur(n=7, k=0.88):
    return lambda f, b: strokes(f, max(4, (f.W * f.H) // n), k, 2)


def side_eye(fromfront, y, w, h, iris, **k):
    """Eye on the left/right face of a head, `fromfront` texels behind its front edge."""
    def p(f, base):
        if f.name == 'left':
            eye(f, fromfront, y, w, h, iris, **k)
        elif f.name == 'right':
            eye(f, f.W - fromfront - w, y, w, h, iris, **k)
    return p


def legs4(m, xs, zf, zb, top, build):
    """Four legs: build(part, x, z) adds the boxes; pivots at the hip top."""
    for part, sx, z in (('legFL', 1, zf), ('legFR', -1, zf), ('legBL', 1, zb), ('legBR', -1, zb)):
        build(part, sx * xs, z)
        m.pivot(part, sx * xs, top, z)


# ------------------------------------------------------------ stag

def stag():
    m = GlowCreature('stag', res=3, atlas=1024, seed=1101)
    COAT, BELLY, DARK, WHITE, ANT = '#a86c3a', '#ecdcbc', '#6a4426', '#f6f2ea', '#eadcbc'
    coat = sty(COAT, belly=BELLY, bellyFace='bottom', mottle=True, paint=fur(8, 0.9), outline=0.72)

    def leg(part, x, z):
        m.box(part, 2.2, 7, 2.4, x, 13.5, z, sty(COAT, mottle=True, paint=fur(8, 0.9)))
        m.box(part, 1.7, 8.6, 1.8, x, 5.9, z, sty('#8a5a32', mottle=True))     # shin overlaps thigh and hoof
        m.box(part, 2.0, 1.8, 2.2, x, 0.9, z - 0.1, sty('#2a2020', paint=on('front')(lambda f, b: f.rect(f.W // 2, 0, 1, f.H, b * 0.5))), bevel=0.15)
    legs4(m, 2.5, -5.2, 5.4, 17, leg)
    # Body with a dark back stripe and a white rump patch.
    m.box('body', 7.4, 7, 15, 0, 19.5, 0, sty(COAT, belly=BELLY, bellyFace='bottom', mottle=True, outline=0.72,
                                              paint=chain(fur(8, 0.9), on('top')(lambda f, b: f.rect(f.W // 2 - 1, 0, 3, f.H, C(DARK), 0.6)))))
    m.box('body', 7, 6, 0.8, 0, 19.6, 7.7, sty(WHITE, paint=lambda f, b: f.rect(0, 0, f.W, 1, C(DARK), 0.8)), bevel=0.15)
    m.box('body', 7.8, 3, 5, 0, 22.4, -4.4, sty(COAT, mottle=True, paint=fur(6, 0.86)))             # withers
    # Neck, head and antlers all turn together.
    m.box('head', 3.8, 9, 4, 0, 25, -7.6, sty(COAT, mottle=True, paint=chain(fur(7, 0.88), on('front')(lambda f, b: f.rect(1, f.H // 2, f.W - 2, 3, C(WHITE), 0.9)))), rot=(-28, 0, 0))
    m.box('head', 4.6, 3, 2.6, 0, 22.6, -8.2, sty(DARK, mottle=True, paint=fur(5, 0.82)), rot=(-28, 0, 0))   # throat ruff

    def face(f, base):
        if f.name == 'top':
            f.rect(f.W // 2 - 1, 2, 2, f.H - 4, C(DARK), 0.5)
    m.box('head', 4.6, 4.4, 5.4, 0, 30, -10.4, sty(COAT, mottle=True, outline=0.72, paint=chain(face, side_eye(2, 2, 3, 3, '#3a2010', look=0))))

    def muzzle(f, base):
        if f.name == 'front':
            f.rect(1, 0, f.W - 2, 3, C('#1e1618'))
            f.set(2, 1, C('#5a4a4a'))
            f.rect(1, f.H - 2, f.W - 2, 1, C(WHITE))
    m.box('head', 3.2, 3, 3.6, 0, 29, -14.4, sty('#8a5a32', mottle=True, paint=muzzle), bevel=0.2)
    for s in (-1, 1):
        m.box('head', 3, 1.4, 1.2, s * 3.4, 31.6, -9.6, sty(COAT, paint=on('front')(lambda f, b: f.rect(1, 0, f.W - 2, f.H - 1, C('#e8c8b0')))), rot=(0, s * 10, s * 22))
    # Branching antlers: main beam, brow tine, two forward tines, a top fork.
    ant = sty(ANT, noise=0.06, outline=0.75, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#fffaf0')))
    base = sty('#8a6a48', noise=0.08)
    for s in (-1, 1):
        x = s
        m.box('head', 1.6, 1.2, 1.6, x * 1.5, 32.6, -10.2, base, bevel=0.2)
        p0, p1, p2, p3 = (x * 1.6, 33, -10.2), (x * 4, 36.6, -9.4), (x * 6, 40.4, -8.2), (x * 7, 44, -7.4)
        seg(m, 'head', p0, p1, 1.1, ant, bevel=0, over=0.8)
        seg(m, 'head', p1, p2, 1.0, ant, bevel=0, over=0.8)
        seg(m, 'head', p2, p3, 0.9, ant, bevel=0, over=0.6)
        seg(m, 'head', (x * 2.4, 34, -10), (x * 2.8, 35.2, -13.4), 0.8, ant, bevel=0, over=0.5)      # brow tine
        seg(m, 'head', p1, (x * 4.2, 39.6, -12), 0.8, ant, bevel=0, over=0.5)
        seg(m, 'head', p2, (x * 6.2, 43, -10.4), 0.75, ant, bevel=0, over=0.5)
        seg(m, 'head', p3, (x * 9.2, 46, -6.6), 0.7, ant, bevel=0, over=0.4)                       # top fork
        seg(m, 'head', p3, (x * 6.6, 47, -8.6), 0.7, ant, bevel=0, over=0.4)
    m.pivot('head', 0, 22, -6)
    # Short tail: white underneath, flicks up.
    m.box('tail', 2.4, 3, 1.4, 0, 21.4, 8.4, sty(COAT, paint=on('back', 'bottom')(lambda f, b: f.rect(0, 0, f.W, f.H, C(WHITE)))), rot=(-20, 0, 0))
    m.pivot('tail', 0, 22.6, 8)
    return m


# ------------------------------------------------------------ duck

def duck():
    m = GlowCreature('duck', res=4, atlas=512, seed=1111)
    GREY, CHEST, GREEN, BILL, WING = '#c6c2b8', '#8a4a2e', '#1f7a44', '#f2a22a', '#8a7a68'

    def foot(part, x):
        m.box(part, 0.9, 2.6, 0.9, x, 1.6, 0.6, sty(BILL), bevel=0)
        m.box(part, 2.4, 0.5, 2.6, x, 0.25, -0.2, sty(BILL, paint=on('top')(lambda f, b: [f.rect(xx, 0, 1, f.H - 1, b * 0.8) for xx in (2, f.W - 3)])), bevel=0)
        m.pivot(part, x, 3, 0.6)
    foot('legFL', 1.4)
    foot('legFR', -1.4)
    m.box('body', 6, 5, 9, 0, 5.6, 0.6, sty(GREY, belly='#e8e4dc', bellyFace='bottom', paint=feathers, outline=0.72))
    m.box('body', 5.6, 4.2, 2.2, 0, 6, -3.8, sty(CHEST, mottle=True, paint=lambda f, b: feathers(f, b, 2, 0.88)))
    m.box('body', 4.4, 2.6, 2.4, 0, 6.6, 5.8, sty('#2a2a2e', paint=lambda f, b: f.rect(0, f.H - 1, f.W, 1, C('#f0f0ea'))), rot=(-25, 0, 0))   # dark rump
    # Wings fold along the sides: brown-grey with a blue stripe edged in white.

    def wing(f, base):
        if f.name in ('left', 'right'):
            y = f.H - 5
            f.rect(0, y - 1, f.W, 1, C('#f4f4ee'))
            f.rect(0, y, f.W, 2, C('#3456d0'))
            f.rect(0, y + 2, f.W, 1, C('#f4f4ee'))
            for x in range(1, f.W, 4):
                f.rect(x, 1, 1, y - 3, base * 0.85)
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 1, 3.8, 6.6, s * 3.4, 6.4, 1.2, sty(WING, mottle=True, paint=wing), bevel=0.2)
        m.pivot(part, s * 2.9, 8.2, 1.2)
    # Green head on a white neck ring, orange bill.
    m.box('head', 3.2, 2.2, 3.2, 0, 8.4, -3.8, sty(GREEN, paint=on('front', 'back', 'left', 'right')(lambda f, b: f.rect(0, f.H - 3, f.W, 2, C('#ffffff')))))

    def gloss(f, base):
        for _ in range((f.W * f.H) // 10):
            x, y = f.r.randrange(f.W), f.r.randrange(f.H)
            f.set(x, y, C('#3aa868') if f.r.random() < 0.6 else C('#2a5a8a'), 0.6)
    m.box('head', 4, 4.4, 4.4, 0, 11.4, -4, sty(GREEN, noise=0.06, outline=0.7, paint=chain(gloss, side_eye(1, 3, 2, 2, '#3a2010', out='#0e1a12'))))

    def bill(f, base):
        if f.name == 'top':
            f.rect(1, 1, 1, 1, C('#7a4a1a'))
            f.rect(f.W - 2, 1, 1, 1, C('#7a4a1a'))
        if f.name == 'front':
            f.rect(f.W // 2 - 1, 0, 2, f.H, C('#3a2a1a'), 0.6)
    m.box('head', 3, 1.2, 3.2, 0, 10.3, -7.6, sty(BILL, paint=bill), bevel=0.2)
    m.pivot('head', 0, 7.6, -3)
    # Curly black tail feathers.
    m.box('tail', 2.6, 1.2, 2.4, 0, 7.4, 6.6, sty('#2a2a2e'), rot=(-30, 0, 0))
    m.box('tail', 1, 1.6, 1, 0, 8.6, 7.4, sty('#1e2a3a'), bevel=0)
    m.pivot('tail', 0, 7, 5.6)
    return m


# ------------------------------------------------------------ grizzly

def grizzly():
    m = GlowCreature('grizzly', res=2.6, atlas=1024, seed=1121)
    COAT, TIP, DARK, MUZ, CLAW = '#6e4a2e', '#b89068', '#4a3020', '#b8926a', '#ece0c4'

    def grizzled(n=5):
        def p(f, b):
            strokes(f, (f.W * f.H) // n, 0.84, 2)
            if f.name != 'bottom':
                for _ in range((f.W * f.H) // 9):
                    f.set(f.r.randrange(f.W), f.r.randrange(max(1, f.H * 2 // 3)), C(TIP), 0.55)
        return p
    coat = sty(COAT, mottle=True, outline=0.7, paint=grizzled())

    def leg(part, x, z):
        front = z < 0
        w = 5 if front else 4.6
        m.box(part, w, 9, w + 0.4, x, 6, z, sty(COAT, mottle=True, paint=grizzled(6)))
        m.box(part, w + 0.6, 2, w + 1.4, x, 1, z - 0.4, sty(DARK, mottle=True))
        for i in (-1, 0, 1):
            m.box(part, 0.8, 0.8, 1.8, x + i * w * 0.3, 0.5, z - w / 2 - 1.4, sty(CLAW, paint=lambda f, b: f.rect(0, f.H - 1, f.W, 1, C('#8a7a60'))), bevel=0)
    legs4(m, 4, -6.4, 6.4, 10, leg)
    m.box('body', 12, 10.5, 18, 0, 14.5, 1, coat)
    # Big muscular shoulder hump, frosted at the top.
    m.box('body', 10.6, 5, 7.6, 0, 20.5, -4.4, sty(COAT, mottle=True, outline=0.7, paint=chain(grizzled(4), on('top', 'front')(lambda f, b: [f.set(f.r.randrange(f.W), f.r.randrange(f.H), C('#d8c0a0'), 0.6) for _ in range(f.W * f.H // 5)]))))
    m.box('body', 7.4, 1.6, 5, 0, 23.4, -4.8, sty('#86603e', mottle=True, outline=0.75, paint=grizzled(4)))
    m.box('body', 9, 3, 12, 0, 9, 1, sty(DARK, mottle=True, paint=fur(5, 0.85)))                    # shaggy belly

    def face(f, base):
        if f.name == 'front':
            eye(f, 2, 4, 2, 2, '#2a1810', out='#120c0a', hl=True)
            eye(f, f.W - 4, 4, 2, 2, '#2a1810', out='#120c0a', hl=True)
            f.rect(1, 2, 4, 1, C(DARK))
            f.rect(f.W - 5, 2, 4, 1, C(DARK))
    m.box('head', 8, 7, 6.6, 0, 16, -10.8, sty(COAT, mottle=True, outline=0.7, paint=chain(grizzled(6), face)))

    def muz(f, base):
        if f.name == 'front':
            f.rect(f.W // 2 - 2, 0, 4, 3, C('#141012'))
            f.set(f.W // 2 - 1, 0, C('#5a4a4a'))
            hline(f, f.W // 2, f.W // 2 + 1, 3, '#141012')
            hline(f, 2, f.W - 2, f.H - 2, '#3a2418')
    m.box('head', 4.8, 3.6, 4, 0, 14.2, -15.4, sty(MUZ, paint=muz), bevel=0.2)
    for s in (-1, 1):
        m.box('head', 2.2, 2.2, 1.4, s * 3.2, 20.2, -9.8, sty(COAT, paint=on('front')(lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C(DARK)))))
    m.pivot('head', 0, 15, -8)
    m.box('tail', 2.4, 2.2, 1.6, 0, 18, 10.6, coat)
    m.pivot('tail', 0, 18, 10)
    return m


# ------------------------------------------------------------ crab

def crab():
    m = GlowCreature('crab', res=3, atlas=512, seed=1131)
    RED, LIGHT, DARK, PALE = '#d8442a', '#f07050', '#9a2a1a', '#f4d8b8'

    def spots(f, base):
        if f.name == 'top':
            for _ in range(max(2, (f.W * f.H) // 30)):
                x, y = f.r.randrange(f.W), f.r.randrange(f.H)
                f.rect(x, y, 2, 1, C(LIGHT), 0.8)
    shell = sty(RED, mottle=True, outline=0.66, paint=spots)

    def front(f, base):
        if f.name == 'front':
            f.rect(f.W // 2 - 3, f.H - 4, 6, 2, C('#5a1a12'))
            for x in range(f.W // 2 - 3, f.W // 2 + 3, 2):
                f.set(x, f.H - 4, C(PALE))
    m.box('body', 10, 3.4, 7, 0, 4.6, 0, sty(RED, belly=PALE, bellyFace='bottom', mottle=True, outline=0.66, paint=chain(spots, front)))
    m.box('body', 8.6, 1.4, 5.8, 0, 6.9, 0.2, shell)
    m.box('body', 11, 0.8, 1.2, 0, 6.2, -3.2, sty(LIGHT, paint=lambda f, b: [f.set(x, 0, C('#ffffff'), 0.5) for x in range(0, f.W, 3)]), bevel=0)   # front rim
    # Eye stalks with glossy black eyes (the "head" part: they look around).
    for s in (-1, 1):
        m.box('head', 0.8, 2.8, 0.8, s * 1.6, 8.4, -2.4, sty(LIGHT), bevel=0)
        m.box('head', 1.6, 1.6, 1.6, s * 1.6, 10.4, -2.4, sty('#141016', noise=0.02, paint=lambda f, b: f.rect(0, 0, 1, 1, C('#ffffff'))), bevel=0.25)
    m.pivot('head', 0, 7, -2.4)
    # Two big pincers: arm, palm and fixed finger on the body; the upper
    # finger (pinchL/R) hinges at its back end and opens upwards.
    for s, part in ((1, 'pinchL'), (-1, 'pinchR')):
        seg(m, 'body', (s * 4.4, 4.6, -2.4), (s * 6.4, 5.6, -5.4), 1.8, sty(RED, mottle=True))
        m.box('body', 3.8, 3.4, 4.4, s * 6.8, 6, -7.4, sty(RED, mottle=True, outline=0.66, paint=on('top', 'left', 'right')(lambda f, b: f.rect(1, 1, f.W - 2, 1, C(LIGHT)))))
        m.box('body', 1.6, 1.4, 3.4, s * 6.4, 4.9, -11, sty(LIGHT, paint=lambda f, b: f.rect(0, 0, f.W, 1, C(PALE))), bevel=0.15)
        m.box(part, 1.8, 1.4, 3.8, s * 7, 7.2, -11.2, sty(RED, paint=lambda f, b: [f.rect(0, f.H - 1, f.W, 1, C(PALE)), f.rect(0, 0, 1, 1, C('#2a1010'))]), bevel=0.15)
        m.pivot(part, s * 7, 7.2, -9.4)
    # Three sideways walking legs per side: out and up, then down to a point.
    leg = sty(DARK, mottle=True, paint=lambda f, b: f.rect(0, 0, f.W, 1, C(LIGHT)))
    for s in (-1, 1):
        for i, z in enumerate((-1.8, 0.6, 2.8)):
            part = ('legFL' if s > 0 else 'legFR') if i == 0 else ('legBL' if s > 0 else 'legBR')
            seg(m, part, (s * 4.6, 4.2, z), (s * 8, 5.6, z + i * 0.5), 1.1, leg, bevel=0, over=0.6)
            seg(m, part, (s * 8, 5.6, z + i * 0.5), (s * 9.4, 0.3, z + i * 0.9), 0.9, leg, bevel=0, over=0.4)
    for part, s, z in (('legFL', 1, -1.8), ('legFR', -1, -1.8), ('legBL', 1, 1.7), ('legBR', -1, 1.7)):
        m.pivot(part, s * 4.6, 4.6, z)
    return m


# ------------------------------------------------------------ alpaca

def alpaca():
    m = GlowCreature('alpaca', res=2.6, atlas=1024, seed=1141)
    WOOL, SHADE, SKIN, DARK = '#f2e4c6', '#d8c49e', '#e2cca4', '#3a2a22'
    wool = sty(WOOL, noise=0.05, outline=0.78, paint=lambda f, b: curls(f, b, 0.88))

    def leg(part, x, z):
        m.box(part, 3.4, 4, 3.4, x, 11.6, z, wool, bevel=0.25)
        m.box(part, 2.2, 9, 2.2, x, 5.6, z, sty(SKIN, mottle=True, paint=fur(9, 0.92)))
        m.box(part, 2.6, 1.4, 2.8, x, 0.7, z - 0.2, sty(DARK, paint=on('front')(lambda f, b: f.rect(f.W // 2, 0, 1, f.H, b * 0.5))), bevel=0.15)
    legs4(m, 2.5, -4.4, 4.4, 13, leg)
    # Fluffy body: a wool core with puffs bulging out of it.
    m.box('body', 8.4, 8, 13, 0, 16, 0, wool, bevel=0.22)
    for (x, y, z, w, h, d) in ((0, 20.4, -2.6, 6.6, 2, 5.4), (0, 20.2, 2.8, 6.8, 2, 5.6), (4.4, 15.6, 2.4, 1.6, 5.6, 6), (-4.4, 15.6, -2.4, 1.6, 5.6, 6), (0, 13, 6.8, 6, 5, 1.6)):
        m.box('body', w, h, d, x, y, z, sty(WOOL if (x + z) % 2 else SHADE, noise=0.05, outline=0.8, paint=lambda f, b: curls(f, b, 0.86)), bevel=0.3)
    # Long woolly neck, a small face and a big tuft on top.
    m.box('head', 4.4, 12, 4.4, 0, 24, -5.4, wool, bevel=0.2)
    m.box('head', 3.6, 3.4, 1.2, 0, 23, -7.9, sty(SHADE, noise=0.05, paint=lambda f, b: curls(f, b, 0.86)))   # chest bib

    def face(f, base):
        if f.name == 'front':
            eye(f, 0, 3, 3, 3, '#2a1a14', out='#1a1210', look=1)
            eye(f, f.W - 3, 3, 3, 3, '#2a1a14', out='#1a1210', look=-1)
            f.rect(0, 2, 1, 1, C(DARK))
            f.rect(f.W - 1, 2, 1, 1, C(DARK))
    m.box('head', 4, 4.2, 5, 0, 31.2, -6.6, sty(SKIN, mottle=True, outline=0.75, paint=face))

    def muzzle(f, base):
        if f.name == 'front':
            nostril(f, 1, 1, DARK, 1, 1)
            nostril(f, f.W - 2, 1, DARK, 1, 1)
            f.rect(f.W // 2, 2, 1, f.H - 3, C(DARK))
            hline(f, 2, f.W - 2, f.H - 2, DARK)
    m.box('head', 2.8, 2.4, 2.4, 0, 30.2, -10.2, sty('#ecdcbc', paint=muzzle), bevel=0.2)
    m.box('head', 5, 2.8, 4.8, 0, 34.4, -6.2, sty(WOOL, noise=0.05, outline=0.8, paint=lambda f, b: curls(f, b, 0.84)), bevel=0.3)
    m.box('head', 3.4, 1.8, 1.6, 0, 33.2, -8.8, sty(WOOL, noise=0.05, paint=lambda f, b: curls(f, b, 0.84)), bevel=0.3)   # fringe
    for s in (-1, 1):
        m.box('head', 1.1, 3.4, 1.2, s * 1.9, 36.6, -5.2, sty(SKIN, paint=on('front')(lambda f, b: f.rect(0, 1, 1, f.H - 2, C('#c8a090')))), rot=(0, 0, s * -14), bevel=0.2)
    m.pivot('head', 0, 18, -5)
    m.box('tail', 2.6, 3.6, 2.2, 0, 17, 7.4, wool, rot=(-20, 0, 0), bevel=0.3)
    m.pivot('tail', 0, 18.6, 6.6)
    return m


# ------------------------------------------------------------ scarab

def scarab():
    m = GlowCreature('scarab', res=3.2, atlas=512, seed=1151)
    BLUE, DEEP, NIGHT, BLACK = '#2f54d8', '#1c2f8a', '#141c48', '#0e1024'

    def shine(f, base):
        """Glossy shell: a bright streak and a few speculars."""
        if f.name == 'top':
            for y in range(f.H):
                x = int(f.W * 0.25 + y * 0.15)
                f.set(x, y, C('#a8c0ff'), 0.85)
                f.set(x + 1, y, C('#6a8cff'), 0.6)
        elif f.name in ('left', 'right'):
            hline(f, 1, f.W - 1, 1, '#8aa8ff', 0.8)
            f.rect(f.W // 3, 2, 2, 1, C('#ffffff'), 0.7)
        for _ in range((f.W * f.H) // 40):
            f.set(f.r.randrange(f.W), f.r.randrange(f.H), C('#4a6af0'), 0.7)
    shell = sty(BLUE, noise=0.05, outline=0.6, grad=1.4, paint=shine)
    # Underside, then the two wing cases with a dark seam down the middle.
    m.box('body', 7.6, 2, 9.4, 0, 3.6, 0.6, sty(BLACK, noise=0.06))
    for s in (-1, 1):
        m.box('body', 4.1, 3.6, 9.6, s * 2.15, 6, 1, shell, bevel=0.22)
    m.box('body', 0.5, 0.6, 9.4, 0, 7.85, 1, sty(BLACK), bevel=0)
    m.box('body', 7.6, 3, 4, 0, 5.8, -4.6, sty(DEEP, noise=0.05, outline=0.6, paint=chain(shine, on('top')(lambda f, b: f.rect(f.W // 2, 0, 1, f.H, C(BLACK), 0.6)))), bevel=0.22)
    # Head with a curved horn and glowing red eyes.

    def face(f, base):
        if f.name == 'front':
            hline(f, 1, f.W - 1, f.H - 2, BLACK)
            for x in range(2, f.W - 2, 2):
                f.set(x, f.H - 1, C('#4a5ac8'))
    m.box('head', 5, 2.6, 2.8, 0, 5, -7.6, sty(NIGHT, noise=0.06, paint=face))
    seg(m, 'head', (0, 5.8, -8.4), (0, 9.4, -10.2), 1.3, sty(DEEP, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#8aa8ff'))), over=0.6, bevel=0.15)
    seg(m, 'head', (0, 9.4, -10.2), (0, 10.4, -8.8), 1, sty('#4a6af0'), over=0.4, bevel=0)
    for s in (-1, 1):
        m.box('head', 1.2, 1, 0.6, s * 1.7, 5.6, -9.1, sty('#ff3a2a', noise=0.02, paint=lambda f, b: f.set(0, 0, C('#ffd0c0'))), glow=True, bevel=0)
        seg(m, 'head', (s * 1.6, 4.2, -9), (s * 3, 3.6, -10.6), 0.6, sty(BLACK), bevel=0)               # mandibles
    m.pivot('head', 0, 5, -6.2)
    # Six legs, three a side, splayed out.
    leg = sty(BLACK, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#3a4a8a')))
    for s in (-1, 1):
        for i, (z, dz) in enumerate(((-3.6, -2.4), (0.4, 0.4), (3.8, 2.6))):
            part = ('legFL' if s > 0 else 'legFR') if i == 0 else ('legBL' if s > 0 else 'legBR')
            seg(m, part, (s * 3.4, 3.8, z), (s * 6.4, 5, z + dz), 0.9, leg, bevel=0, over=0.5)
            seg(m, part, (s * 6.4, 5, z + dz), (s * 7.6, 0.3, z + dz * 1.4), 0.8, leg, bevel=0, over=0.4)
    for part, s, z in (('legFL', 1, -3.6), ('legFR', -1, -3.6), ('legBL', 1, 2.1), ('legBR', -1, 2.1)):
        m.pivot(part, s * 3.4, 4, z)
    return m


# ------------------------------------------------------------ boar

def boar():
    m = GlowCreature('boar', res=3, atlas=1024, seed=1161)
    COAT, DARK, SNOUT, TUSK = '#5e4030', '#2e2018', '#b08878', '#f4ecd4'
    coat = sty(COAT, mottle=True, outline=0.7, paint=fur(5, 0.82))

    def leg(part, x, z):
        m.box(part, 2.6, 5.5, 2.8, x, 3.8, z, sty(DARK, mottle=True, paint=fur(6, 0.85)))
        m.box(part, 2.8, 1.4, 3, x, 0.7, z - 0.1, sty('#1a1412', paint=on('front')(lambda f, b: f.rect(f.W // 2, 0, 1, f.H, C('#4a3a34')))), bevel=0.15)
    legs4(m, 2.5, -4, 4.4, 6.5, leg)
    # Body: deep shoulders sloping to narrow hips.
    m.box('body', 8.6, 8.4, 6, 0, 10.4, -3, coat)
    m.box('body', 7.6, 7, 8, 0, 9.8, 3.4, coat)
    # Bristly back ridge: a dark mane strip with spikes along it.
    m.box('body', 2.6, 1.4, 12, 0, 14.6, -0.4, sty(DARK, paint=fur(3, 0.7)), bevel=0.2)
    for i, z in enumerate((-5.4, -3.4, -1.4, 0.6, 2.6, 4.6)):
        h = 3 - abs(z + 1.6) * 0.25
        m.box('body', 1.4, h, 1.2, 0, 15 + h / 2 - 0.2, z, sty(DARK, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#7a6050'))), rot=(-25, 0, 0), bevel=0)
        m.box('body', 1, h * 0.7, 1, (i % 2 - 0.5) * 1.6, 14.8 + h * 0.3, z + 1, sty(DARK), rot=(-30, 0, (i % 2 - 0.5) * 40), bevel=0)

    def face(f, base):
        if f.name == 'front':
            eye(f, 1, 2, 2, 2, '#5a1a10', out='#120c0a', hl=True)
            eye(f, f.W - 3, 2, 2, 2, '#5a1a10', out='#120c0a', hl=True)
            f.rect(0, 1, 3, 1, C(DARK))
            f.rect(f.W - 3, 1, 3, 1, C(DARK))
    m.box('head', 6, 5.6, 5.6, 0, 10, -8.4, sty(COAT, mottle=True, outline=0.7, paint=chain(fur(6, 0.84), face)))

    def snout(f, base):
        if f.name == 'front':
            nostril(f, 1, 1, '#3a1e1a', 2, 2)
            nostril(f, f.W - 3, 1, '#3a1e1a', 2, 2)
    m.box('head', 4, 3.2, 3, 0, 8.4, -12.4, sty(COAT, mottle=True))
    m.box('head', 3.6, 2.8, 0.8, 0, 8.4, -14.2, sty(SNOUT, paint=snout), bevel=0.15)
    for s in (-1, 1):
        # Tusks curving up out of the jaw.
        seg(m, 'head', (s * 1.9, 7.4, -12.6), (s * 2.5, 9.4, -13.4), 0.8, sty(TUSK, paint=lambda f, b: f.rect(0, 0, 1, f.H, C('#c8b890'))), bevel=0, over=0.4)
        seg(m, 'head', (s * 2.5, 9.4, -13.4), (s * 2.6, 10.6, -12.6), 0.65, sty(TUSK), bevel=0, over=0.3)
        m.box('head', 1.8, 2.2, 0.8, s * 2.4, 13.6, -7.4, sty(DARK, paint=on('front')(lambda f, b: f.rect(0, 1, f.W - 1, f.H - 1, C('#5a3a30')))), rot=(-10, 0, s * -20))
    m.box('head', 2, 2, 4, 0, 13.2, -7.6, sty(DARK, paint=fur(3, 0.7)), bevel=0.2)                   # forelock
    m.pivot('head', 0, 9.6, -5.6)
    m.box('tail', 0.8, 3.4, 0.8, 0, 11.2, 7.8, sty(DARK), rot=(15, 0, 0), bevel=0)
    m.box('tail', 1.4, 1.4, 1.4, 0, 9.6, 8.2, sty('#1a1412'), bevel=0)
    m.pivot('tail', 0, 12.8, 7.4)
    return m


MODELS = {'stag': stag, 'duck': duck, 'grizzly': grizzly, 'crab': crab, 'alpaca': alpaca, 'scarab': scarab, 'boar': boar}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
