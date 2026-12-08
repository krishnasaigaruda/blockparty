# Survival mobs, "polished" pass: layered boxes (snouts, hooves, horns, wool
# tufts), hand-painted patches/fur/feathers, glossy eyes with catchlights.
# Run: Blender -b --python tools/blender/survival.py -- [kind ...]
#
# Same part contract as creatures.py: head, jaw, tail, wingL/R,
# legFL/FR/BL/BR, armL/armR. Bipeds use legFL/legFR + armL/armR.
# The creature faces -z; armL sits at +x, armR at -x.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from blocky import Creature, rgb, mix, run  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'models')
PREV = os.environ.get('BP_PREV', '/tmp/bpt/mobs')


def sty(c, **k):
    d = {'c': c}
    if sum(rgb(c) * [0.3, 0.59, 0.11]) > 0.7:
        d['noise'] = 0.05      # light colours: keep them clean, not grainy
    d.update({a: b for a, b in k.items() if b is not None})
    return d


def on(*names):
    """Restrict a painter to some faces."""
    def wrap(fn):
        def p(f, base):
            if f.name in names:
                fn(f, base)
        return p
    return wrap


def chain(*fns):
    def p(f, base):
        for fn in fns:
            if fn:
                fn(f, base)
    return p


# ------------------------------------------------------------ paint helpers

def C(c):
    return rgb(c) if isinstance(c, str) else c


def blob(f, cx, cy, r, c, a=1.0, sq=0.85):
    """Irregular soft-edged patch."""
    c = C(c)
    p1, p2 = f.r.random() * 6.28, f.r.random() * 6.28
    for y in range(int(cy - r - 2), int(cy + r + 3)):
        for x in range(int(cx - r - 2), int(cx + r + 3)):
            dx, dy = (x - cx) / r, (y - cy) / (r * sq)
            ang = math.atan2(dy, dx)
            edge = 1 + 0.22 * math.sin(3 * ang + p1) + 0.14 * math.sin(5 * ang + p2)
            d = math.hypot(dx, dy)
            if d < edge:
                f.set(x, y, c, a if d < edge - 0.18 else a * 0.55)


def strokes(f, n, k=0.86, ln=2, vertical=True):
    """Short fur strokes that darken (k<1) or lighten (k>1) what is there."""
    for _ in range(n):
        x, y = f.r.randrange(f.W), f.r.randrange(f.H)
        for i in range(ln):
            f.mul(x if vertical else x + i, y + i if vertical else y, k)


def speckle(f, n, c, a=0.6):
    c = C(c)
    for _ in range(n):
        f.set(f.r.randrange(f.W), f.r.randrange(f.H), c, a)


def hline(f, x0, x1, y, c, a=1.0):
    for x in range(int(x0), int(x1)):
        f.set(x, int(y), C(c), a)


def eye(f, x, y, w, h, iris, pupil='#120a10', out='#1a1218', sclera='#fbfbf4', look=0, lid=None, glow=False, hl=True):
    """Glossy cartoon eye: outline, sclera, iris (lighter at the bottom), pupil, catchlight."""
    x, y = int(x), int(y)
    if out:
        f.rect(x - 1, y - 1, w + 2, h + 2, C(out))
    f.rect(x, y, w, h, C(sclera) if not glow else C(iris))
    if not glow:
        iw = max(2, w - 2) if w > 3 else w
        ix = x + (w - iw) // 2 + look
        ic = C(iris)
        f.rect(ix, y, iw, h, ic * 0.85)
        f.rect(ix, y + h // 2, iw, h - h // 2, ic)
        f.rect(ix, y + h - 1, iw, 1, mix(ic, C('#ffffff'), 0.35))
        pw = max(1, iw // 2)
        f.rect(ix + (iw - pw) // 2, y + max(1, h // 3), pw, max(1, h - h // 3 - 1), C(pupil))
        if hl:
            f.rect(ix, y, 1 if w < 5 else 2, 1 if h < 5 else 2, C('#ffffff'))
            if w >= 5:
                f.set(ix + iw - 1, y + h - 2, C('#ffffff'), 0.8)
    else:
        f.rect(x, y + h - 1, w, 1, C(iris) * 0.7)
        if hl:
            f.set(x, y, C('#ffffff'))
    if lid:
        f.rect(x - 1, y - 1, w + 2, max(1, h // 3) + 1, C(lid))


def nostril(f, x, y, c='#5a2a2a', w=2, h=2):
    f.rect(x, y, w, h, C(c))
    f.set(x, y, C(c) * 1.6, 0.5)


def feathers(f, base, step=3, k=0.84):
    """Scalloped feather rows."""
    for y in range(1, f.H, step):
        off = (y // step) % 2 * 2
        for x in range(off, f.W, 4):
            f.mul(x, y, k)
            f.mul(x + 1, y + 1, k)
            f.mul(x + 2, y + 1, k)
            f.mul(x + 3, y, k)
            f.mul(x + 1, y, 1.08)


def curls(f, base, k=0.85):
    """Wool curls: small dark crescents with a light dot."""
    n = (f.W * f.H) // 9
    for _ in range(n):
        x, y = f.r.randrange(-1, f.W), f.r.randrange(-1, f.H)
        f.mul(x, y + 1, k)
        f.mul(x + 1, y + 2, k)
        f.mul(x + 2, y + 1, k)
        f.mul(x + 1, y, 1.06)


# ------------------------------------------------------------ geometry helpers

def seg(m, part, p0, p1, t, style, td=None, bevel=0.15, over=0.0):
    """Box from p0 to p1 (three coords, units) with cross-section t x td."""
    dx, dy, dz = (p1[i] - p0[i] for i in range(3))
    ln = math.sqrt(dx * dx + dy * dy + dz * dz)
    rz = math.degrees(math.asin(max(-1, min(1, dy / ln))))
    ry = math.degrees(math.atan2(-dz, dx))
    c = [(p0[i] + p1[i]) / 2 for i in range(3)]
    return m.box(part, ln + over, t, td or t, c[0], c[1], c[2], style, rot=(0, ry, rz), bevel=bevel)


# ------------------------------------------------------------ cow

def cow():
    m = Creature('cow', res=3, atlas=1024, seed=601)
    W, BR, PINK, HORN = '#f3eee4', '#3b2b26', '#eab3a6', '#efe2c4'

    def spots(f, base):
        if f.name == 'bottom':
            return
        n = max(1, (f.W * f.H) // 300)
        for _ in range(n):
            blob(f, f.r.randrange(f.W), f.r.randrange(f.H), f.r.uniform(3, 6.5), BR, 0.97)
        strokes(f, (f.W * f.H) // 16, 0.93)
    fur = sty(W, belly='#fbf6ec', bellyFace='bottom', mottle=True, paint=spots, outline=0.75)
    # Legs + split hooves.
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * 3.6, sz * 5.6
        m.box(part, 3.6, 7.5, 3.6, x, 5.5, z, sty(W, mottle=True, paint=chain(spots if sx * sz > 0 else None)))
        m.box(part, 4.0, 2.2, 4.0, x, 1.1, z, sty('#3a2c28', paint=on('front', 'back')(lambda f, b: f.rect(f.W // 2, 1, 1, f.H, b * 0.5))))
        m.box(part, 4.1, 0.8, 4.1, x, 2.4, z, sty('#f6f0e2'))
        m.pivot(part, x, 8.5, z)
    # Body: barrel with a slight shoulder hump.
    m.box('body', 11, 9.5, 17, 0, 12.75, 0, fur)
    m.box('body', 10, 1.6, 7, 0, 17.6, -4, sty(W, mottle=True, paint=spots))
    m.box('body', 4.4, 2.2, 4.4, 0, 7.6, 4.5, sty(PINK, paint=on('bottom', 'front')(lambda f, b: [f.rect(1, f.H // 2, 1, 1, b * 0.7), f.rect(f.W - 2, f.H // 2, 1, 1, b * 0.7)])))
    for tx in (-1, 1):
        for tz in (-1, 1):
            m.box('body', 0.9, 1.4, 0.9, tx * 1.1, 6.2, 4.5 + tz * 1.1, sty('#e29a8e'), bevel=0.2)

    # Head.
    def face(f, base):
        if f.name != 'front':
            return
        blob(f, f.W * 0.72, f.H * 0.32, 4.5, BR, 0.97)
        eye(f, 3, 7, 4, 5, '#5a3418', look=1)
        eye(f, f.W - 7, 7, 4, 5, '#5a3418', look=-1)
        f.rect(1, 14, 2, 1, C('#ff9aa8'), 0.7)
        f.rect(f.W - 3, 14, 2, 1, C('#ff9aa8'), 0.7)
    m.box('head', 8, 8, 7, 0, 17, -10.5, sty(W, mottle=True, paint=chain(face, on('left', 'right', 'top')(spots))))
    m.box('head', 4, 1.6, 2, 0, 20.6, -12.5, sty('#c8b8a0', mottle=True, paint=lambda f, b: strokes(f, 20, 0.8)))

    def muzzle(f, base):
        if f.name == 'front':
            nostril(f, 5, 3, '#6a3030', 3, 3)
            nostril(f, f.W - 8, 3, '#6a3030', 3, 3)
            hline(f, 6, f.W - 6, f.H - 3, '#8a4a44')
            f.rect(2, 1, f.W - 4, 1, C('#ffffff'), 0.25)
    m.box('head', 8.4, 4.6, 3.2, 0, 14.5, -14.2, sty(PINK, noise=0.06, paint=muzzle, outline=0.8), bevel=0.2)
    for s in (-1, 1):
        m.box('head', 2.6, 1.8, 1.8, s * 5, 19.9, -10, sty(HORN))
        m.box('head', 1.6, 2.4, 1.6, s * 6.0, 21.6, -10, sty(HORN))
        m.box('head', 1.1, 1.4, 1.1, s * 6.1, 23.3, -10, sty('#7a6a58'))
        m.box('head', 3.4, 1.4, 2.4, s * 5.4, 18.3, -9.2, sty(BR if s > 0 else W, mottle=True, paint=on('front')(lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#e8a0a8')))), rot=(0, 0, s * -18))
    m.pivot('head', 0, 15, -8)
    # Tail with a tuft.
    m.box('tail', 1.2, 8, 1.2, 0, 13.2, 8.8, sty(W, mottle=True))
    m.box('tail', 2.2, 2.8, 2.2, 0, 8.6, 8.8, sty(BR, mottle=True, paint=lambda f, b: strokes(f, 12, 1.25)))
    m.pivot('tail', 0, 17, 8.6)
    return m


# ------------------------------------------------------------ sheep

def sheep():
    m = Creature('sheep', res=3, atlas=1024, seed=611)
    WOOL, FACE, LEG = '#f2ede1', '#4a3d38', '#3e3430'
    wool = sty(WOOL, mottle=True, paint=curls, outline=0.82, hl=1.06)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * 3.6, sz * 5.2
        m.box(part, 3.0, 8, 3.0, x, 4.6, z, sty(LEG, mottle=True))
        m.box(part, 3.4, 1.6, 3.4, x, 0.8, z, sty('#241c1a', paint=on('front')(lambda f, b: f.rect(f.W // 2, 0, 1, f.H, b * 0.5))))
        m.box(part, 4.4, 3, 4.4, x, 8.4, z, wool)
        m.pivot(part, x, 9, z)
    m.box('body', 13, 10, 16, 0, 13.5, 0, wool, bevel=0.15)
    # Lumpy fleece silhouette.
    for (w, h, d, x, y, z) in ((6, 2, 6, -2.5, 19, -3), (6, 2.2, 6, 2.6, 19, 3), (5, 1.8, 5, 2, 18.9, -4.5), (5, 2, 5, -2.8, 18.8, 4.5),
                               (1.6, 6, 7, 6.8, 14, -2), (1.6, 6, 7, -6.8, 14.5, 2.5), (1.6, 5, 6, 6.8, 13.5, 4.5), (1.6, 5, 6, -6.8, 13, -4),
                               (9, 7, 1.6, 0, 14, 8.6), (10, 7, 2, 0, 14.5, -8.4)):
        m.box('body', w, h, d, x, y, z, wool, bevel=0.3)

    def face(f, base):
        if f.name != 'front':
            return
        eye(f, 2, 8, 5, 4, '#d8a03a', look=0)
        eye(f, f.W - 7, 8, 5, 4, '#d8a03a', look=0)
        # horizontal goat pupils
        f.rect(3, 10, 3, 1, C('#120a10'))
        f.rect(f.W - 6, 10, 3, 1, C('#120a10'))
        f.rect(1, 13, 2, 1, C('#c87a80'), 0.6)
        f.rect(f.W - 3, 13, 2, 1, C('#c87a80'), 0.6)
    m.box('head', 6.6, 7, 6.4, 0, 17.5, -10.2, sty(FACE, mottle=True, paint=face))

    def muz(f, base):
        if f.name == 'front':
            f.rect(f.W // 2 - 2, 1, 4, 2, C('#2a1e1c'))
            f.rect(f.W // 2 - 1, 3, 2, 1, C('#2a1e1c'))
            hline(f, f.W // 2 - 3, f.W // 2 + 3, f.H - 2, '#2a1e1c')
    m.box('head', 5, 3.4, 2.4, 0, 15.2, -13.6, sty('#5c4d46', paint=muz), bevel=0.2)
    m.box('head', 7.6, 3, 5.4, 0, 21.2, -9.6, wool, bevel=0.3)
    m.box('head', 4, 1.6, 2, 0, 20, -12.4, wool, bevel=0.3)
    for s in (-1, 1):
        m.box('head', 3.4, 1.3, 2.2, s * 4.6, 18.6, -9.6, sty(FACE, paint=on('bottom', 'front')(lambda f, b: f.rect(1, 0, f.W - 2, f.H - 1, C('#c88a88')))), rot=(0, 0, s * -22))
    m.pivot('head', 0, 15, -8)
    m.box('tail', 3.4, 3.6, 2.4, 0, 15.5, 9.6, wool, bevel=0.3)
    m.pivot('tail', 0, 16.5, 8.5)
    return m


# ------------------------------------------------------------ hog

def hog():
    m = Creature('hog', res=3, atlas=1024, seed=621)
    PK, DK, SN, MUD = '#f4a7b0', '#d88290', '#ff97a6', '#8a6448'

    def skin(f, base):
        strokes(f, (f.W * f.H) // 10, 0.92, 2)
        strokes(f, (f.W * f.H) // 30, 1.07, 1)
        if f.name in ('left', 'right', 'front', 'back'):
            for _ in range(2):
                blob(f, f.r.randrange(f.W), f.H - f.r.uniform(1, 4), f.r.uniform(2, 4), MUD, 0.55)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * 3.4, sz * 5
        m.box(part, 3.6, 5, 3.6, x, 3.6, z, sty(PK, mottle=True, paint=lambda f, b: blob(f, f.W / 2, f.H, 3, MUD, 0.5) if f.name != 'top' else None))
        m.box(part, 3.9, 1.5, 3.9, x, 0.75, z, sty('#6a4040', paint=on('front')(lambda f, b: f.rect(f.W // 2, 0, 1, f.H, b * 0.5))))
        m.pivot(part, x, 6, z)
    m.box('body', 11, 9, 15, 0, 9.5, 0, sty(PK, belly='#ffc4cc', bellyFace='bottom', mottle=True, paint=skin, outline=0.75))
    m.box('body', 10, 1.5, 6, 0, 14.4, -3.5, sty(PK, mottle=True, paint=lambda f, b: strokes(f, 30, 0.85, 1)))

    def face(f, base):
        if f.name != 'front':
            return
        eye(f, 3, 6, 4, 4, '#3a2a40', look=1)
        eye(f, f.W - 7, 6, 4, 4, '#3a2a40', look=-1)
        f.rect(2, 4, 5, 1, C(DK) * 0.8)
        f.rect(f.W - 7, 4, 5, 1, C(DK) * 0.8)
        f.rect(1, 12, 3, 2, C('#ff7a96'), 0.55)
        f.rect(f.W - 4, 12, 3, 2, C('#ff7a96'), 0.55)
        hline(f, 8, f.W - 8, f.H - 3, '#a04a5a')
    m.box('head', 9, 8, 6.5, 0, 12, -9, sty(PK, mottle=True, paint=chain(face, lambda f, b: strokes(f, 25, 0.9))))

    def snout(f, base):
        if f.name == 'front':
            f.rect(1, 1, f.W - 2, f.H - 2, C(SN) * 1.04)
            nostril(f, 4, 4, '#7a2a3a', 2, 4)
            nostril(f, f.W - 6, 4, '#7a2a3a', 2, 4)
            f.rect(2, 1, f.W - 4, 1, C('#ffffff'), 0.3)
    m.box('head', 5.6, 4.2, 2.6, 0, 10.6, -13.2, sty(DK, paint=snout, outline=0.7), bevel=0.25)
    for s in (-1, 1):
        m.box('head', 3.2, 3.2, 1, s * 3, 16.6, -10.6, sty(DK, paint=on('front')(lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#ff9fb0')))), rot=(-38, 0, s * -12))
    m.pivot('head', 0, 10, -7)
    # Curly tail.
    m.box('tail', 1.2, 1.2, 2, 0, 12.5, 8.2, sty(DK))
    m.box('tail', 1.2, 2, 1.2, 0.6, 13.6, 9, sty(DK))
    m.box('tail', 1.8, 1.2, 1.2, -0.1, 14.6, 9, sty(DK))
    m.pivot('tail', 0, 12.5, 7.5)
    return m


# ------------------------------------------------------------ chicken

def chicken():
    m = Creature('chicken', res=4, atlas=1024, seed=631)
    WH, SH, RED, OR = '#fbf7ee', '#e6dfcf', '#e2343a', '#f3a32a'
    feath = sty(WH, mottle=True, paint=feathers, outline=0.8, hl=1.05)
    for part, s in (('legFL', 1), ('legFR', -1)):
        m.box(part, 1.1, 4.5, 1.1, s * 1.6, 2.6, 0.6, sty(OR, paint=lambda f, b: [hline(f, 0, f.W, y, C(OR) * 0.8) for y in range(1, f.H, 3)]))
        m.box(part, 1.1, 0.8, 3.6, s * 1.6, 0.4, -0.4, sty(OR, claws=True, clawC='#9a5a10'))
        m.box(part, 3.2, 0.8, 1.1, s * 1.6, 0.4, -1.6, sty(OR))
        m.box(part, 2.2, 1.6, 2.2, s * 1.6, 4.8, 0.6, feath)
        m.pivot(part, s * 1.6, 5, 0.6)
    m.box('body', 7, 6.5, 9, 0, 7.8, 0.5, sty(WH, belly='#ffffff', bellyFace='bottom', mottle=True, paint=feathers, outline=0.8))
    m.box('body', 6, 5, 2, 0, 8.2, -4.2, sty('#ffffff', mottle=True, paint=feathers), bevel=0.3)
    # Tail fan.
    m.box('body', 5, 5.5, 2, 0, 11.4, 5.2, sty(WH, paint=chain(feathers, lambda f, b: f.rect(0, 0, f.W, 2, C(SH)))), rot=(-28, 0, 0))
    m.box('body', 3.4, 4, 1.6, 0, 13, 6, sty(SH, paint=feathers), rot=(-36, 0, 0))

    def face(f, base):
        if f.name == 'front':
            eye(f, 0, 5, 3, 3, '#2a1a10', out='#2a1a10')
            eye(f, f.W - 3, 5, 3, 3, '#2a1a10', out='#2a1a10')
        if f.name in ('left', 'right'):
            ex = 1 if f.name == 'left' else f.W - 5
            eye(f, ex, 5, 4, 4, '#e8a020', out='#2a1a10')
    m.box('head', 4.6, 6, 4.4, 0, 13.4, -3.6, sty(WH, mottle=True, paint=face))
    for z, h in ((-5.2, 2.0), (-4.0, 2.8), (-2.8, 2.2), (-1.8, 1.6)):
        m.box('head', 1.2, h, 1.3, 0, 16.4 + h / 2 - 0.3, z, sty(RED, paint=lambda f, b: f.rect(0, 0, f.W, 1, b * 1.25)), bevel=0.25)
    m.box('head', 2.4, 1.3, 2.4, 0, 13.6, -6.6, sty(OR, paint=on('front', 'left', 'right')(lambda f, b: f.rect(0, f.H - 1, f.W, 1, b * 0.7))))
    m.box('head', 1.8, 0.8, 1.6, 0, 12.6, -6.2, sty('#d8801a'))
    m.box('head', 1.6, 2.2, 1, 0, 11.4, -6.1, sty(RED), bevel=0.25)
    m.pivot('head', 0, 11, -3)
    for part, s in (('wingL', 1), ('wingR', -1)):
        def wing(f, base):
            feathers(f, base, 3, 0.86)
            if f.name in ('left', 'right'):
                for x in range(0, f.W, 3):
                    f.rect(x, f.H - 4, 2, 4, C('#d8d0bc'))
        m.box(part, 1.3, 5, 7, s * 4.0, 8.4, 0.8, sty(SH, mottle=True, paint=wing))
        m.pivot(part, s * 3.5, 10.5, 0.5)
    return m


# ------------------------------------------------------------ spider

def spider():
    m = Creature('spider', res=3, atlas=1024, seed=641)
    BD, HAIR, MARK = '#33282f', '#5a4652', '#d8352e'

    def hairy(f, base):
        strokes(f, (f.W * f.H) // 5, 1.3, 2)
        strokes(f, (f.W * f.H) // 8, 0.75, 2)
    def abdomen(f, base):
        hairy(f, base)
        if f.name == 'top':
            cx = f.W // 2
            for i, y in enumerate(range(4, f.H - 4, 7)):
                w = 9 - i * 2
                for k in range(w):
                    f.rect(cx - k - 1, y + k // 2, 1, 2, C(MARK))
                    f.rect(cx + k, y + k // 2, 1, 2, C(MARK))
            f.rect(cx - 1, 2, 2, f.H - 6, C(MARK) * 0.75)
        if f.name == 'back':
            f.rect(f.W // 2 - 3, f.H // 2 - 3, 6, 3, C(MARK))
            f.rect(f.W // 2 - 1, f.H // 2, 2, 3, C(MARK))
    m.box('body', 12, 9, 13, 0, 8.5, 6.5, sty(BD, mottle=True, paint=abdomen, outline=0.7), rot=(12, 0, 0), bevel=0.2)
    m.box('body', 8.5, 6, 8, 0, 7, -2.5, sty(BD, mottle=True, paint=hairy))

    def face(f, base):
        if f.name != 'front':
            return
        cx = f.W // 2
        eye(f, cx - 6, 5, 4, 4, '#ff3a2a', glow=True, out='#120a0e')
        eye(f, cx + 2, 5, 4, 4, '#ff3a2a', glow=True, out='#120a0e')
        for x in (cx - 3, cx + 1):
            eye(f, x, 1, 2, 2, '#ff6a3a', glow=True, out='#120a0e', hl=False)
        for x in (1, f.W - 3):
            eye(f, x, 3, 2, 2, '#ff6a3a', glow=True, out='#120a0e', hl=False)
        for x in (cx - 8, cx + 6):
            f.set(x, 10, C('#ff4a2a'))
        hline(f, 3, f.W - 3, f.H - 3, '#120a0e')
    m.box('head', 7.4, 5.4, 5.2, 0, 7.4, -8.4, sty('#2a2028', mottle=True, paint=chain(face, on('top', 'left', 'right')(hairy))))
    m.pivot('head', 0, 7, -6)
    for s in (-1, 1):
        seg(m, 'jaw', (s * 1.7, 6.2, -10.6), (s * 1.3, 3.4, -11.6), 1.5, sty('#d8c4a0', paint=lambda f, b: f.rect(0, 0, 2, f.H, C('#1a1214'))))
    m.pivot('jaw', 0, 6, -10)
    leg = sty(BD, mottle=True, paint=lambda f, b: [strokes(f, f.W, 1.3, 1), f.rect(0, 0, 2, f.H, C(HAIR))])
    tip = sty('#241a20', paint=lambda f, b: f.rect(0, 0, 2, f.H, C('#c8b090')))
    for s in (-1, 1):
        for i, (z, yaw) in enumerate(((-4.8, -38), (-2.6, -12), (-0.6, 12), (1.4, 36))):
            part = ('legFL' if s > 0 else 'legFR') if i < 2 else ('legBL' if s > 0 else 'legBR')
            a = math.radians(yaw)
            def at(r, y):
                return (s * (3.6 + r * math.cos(a)), y, z + r * math.sin(a))
            root, knee, foot = at(0, 7.2), at(7, 12.6), at(12, 0.6)
            ank = at(11.2, 3.2)
            seg(m, part, root, knee, 1.9, leg, over=0.8)
            m.box(part, 2.4, 2.4, 2.4, knee[0], knee[1], knee[2], sty(HAIR), bevel=0.2)
            seg(m, part, knee, ank, 1.6, leg, over=0.6)
            seg(m, part, ank, foot, 1.3, tip, over=0.4)
    for part, s, z in (('legFL', 1, -3.7), ('legFR', -1, -3.7), ('legBL', 1, 0.4), ('legBR', -1, 0.4)):
        m.pivot(part, s * 3.6, 7.2, z)
    return m


# ------------------------------------------------------------ boomer (walking blast keg)

def boomer():
    m = Creature('boomer', res=3, atlas=1024, seed=651)
    RED, IRON, CAP = '#c83c2a', '#3a3438', '#e05a3a'

    def staves(f, base):
        if f.name in ('top', 'bottom'):
            return
        for x in range(0, f.W, 5):
            f.rect(x, 0, 1, f.H, base * 0.62)
            f.rect(x + 1, 0, 1, f.H, base * 1.12)
        strokes(f, (f.W * f.H) // 9, 0.85, 3)
        if f.name == 'front':
            cx, cy = f.W // 2, f.H // 2
            for k in range(8):
                f.rect(cx - k, cy - 7 + k, 2 * k + 1, 1, C('#f2d23a'))
                f.rect(cx - k, cy + 7 - k, 2 * k + 1, 1, C('#f2d23a'))
            f.rect(cx - 7, cy, 15, 1, C('#f2d23a'))
            for (dx, dy) in ((0, -4), (0, 4), (-4, 0), (4, 0), (-2, -2), (2, 2), (-2, 2), (2, -2)):
                f.rect(cx + dx // 2 - 1, cy + dy // 2 - 1, 2, 2, C('#2a1a14'))
            f.rect(cx - 2, cy - 2, 5, 5, C('#2a1a14'))
            f.set(cx, cy, C('#f2d23a'))
    m.box('body', 11, 15, 11, 0, 12.5, 0, sty(RED, mottle=True, paint=staves, outline=0.7))

    def hoop(f, base):
        for x in range(2, f.W, 6):
            f.rect(x, f.H // 2 - 1, 2, 2, C('#9a9aa2'))
            f.set(x, f.H // 2 - 1, C('#e0e0e8'))
        f.rect(0, 0, f.W, 1, base * 1.6)
    for y in (6.8, 18.2):
        m.box('body', 11.8, 1.8, 11.8, 0, y, 0, sty(IRON, noise=0.06, paint=hoop))
    m.box('body', 12, 1.2, 12, 0, 20, 0, sty(IRON, noise=0.06))

    def face(f, base):
        if f.name != 'front':
            return
        cx = f.W // 2
        eye(f, 4, 6, 6, 5, '#ffe23a', glow=True, out='#2a0e0a')
        eye(f, f.W - 10, 6, 6, 5, '#ffe23a', glow=True, out='#2a0e0a')
        f.rect(4, 7, 6, 2, C('#fff6a0'))
        f.rect(f.W - 10, 7, 6, 2, C('#fff6a0'))
        for i in range(8):
            f.set(2 + i, 3 + i // 3, C('#2a0e0a'))
            f.set(2 + i, 4 + i // 3, C('#2a0e0a'))
            f.set(f.W - 3 - i, 3 + i // 3, C('#2a0e0a'))
            f.set(f.W - 3 - i, 4 + i // 3, C('#2a0e0a'))
        # Jagged glowing grin.
        f.rect(4, 15, f.W - 8, 6, C('#2a0e0a'))
        f.rect(6, 17, f.W - 12, 2, C('#ff8a1a'))
        for x in range(5, f.W - 5, 3):
            f.rect(x, 15, 2, 2, C('#fff4dc'))
            f.rect(x + 1, 19, 2, 2, C('#fff4dc'))
    m.box('head', 11.6, 8, 11.6, 0, 24, 0, sty(CAP, mottle=True, paint=chain(face, lambda f, b: strokes(f, 40, 0.85, 2)), outline=0.7))
    m.box('head', 12, 1.4, 12, 0, 20.6, 0, sty(IRON, noise=0.06, paint=hoop))
    m.box('head', 4, 1.6, 4, 0, 28.6, 0, sty(IRON))
    m.box('head', 1.4, 4, 1.4, 0.4, 31, 0.4, sty('#6a5236', paint=lambda f, b: [f.set(x, y, b * 0.7) for y in range(f.H) for x in range(f.W) if (x + y) % 3 == 0]), rot=(0, 0, -12))
    m.box('head', 2.4, 2.4, 2.4, 0.9, 33.4, 0.4, sty('#ffcf3a', noise=0.02, paint=lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#fff8c0'))), bevel=0.3)
    for (dx, dy, dz, w, h, d) in ((0, 1.8, 0, 0.8, 1.6, 0.8), (1.6, 0, 0, 1.4, 0.7, 0.7), (-1.6, 0, 0, 1.4, 0.7, 0.7), (0, 0, 1.6, 0.7, 0.7, 1.4)):
        m.box('head', w, h, d, 0.9 + dx, 33.4 + dy, 0.4 + dz, sty('#ff8a1a', noise=0.02))
    m.pivot('head', 0, 20, 0)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * 3.2, sz * 3.2
        m.box(part, 3.6, 5, 3.6, x, 3.6, z, sty('#3a2a2a', mottle=True))
        m.box(part, 4.4, 2.2, 4.8, x, 1.1, z - 0.3, sty(IRON, noise=0.06, paint=hoop))
        m.pivot(part, x, 5.5, z)
    return m


# ------------------------------------------------------------ big slime

def bigslime():
    m = Creature('bigslime', res=2.5, atlas=1024, seed=661)
    G = '#62d03a'

    def goo(f, base):
        for _ in range(max(2, (f.W * f.H) // 120)):
            x, y, r = f.r.randrange(2, f.W - 2), f.r.randrange(2, f.H - 2), f.r.choice([1, 1, 2])
            f.rect(x, y, r + 1, r + 1, base * 1.18, 0.7)
            f.set(x, y, C('#ffffff'), 0.6)
        if f.name in ('front', 'left', 'right', 'back'):
            for y in range(f.H):
                for x in range(f.W):
                    f.mul(x, y, 1.0 - 0.25 * max(0, (y / f.H) - 0.55) / 0.45)
            f.rect(2, 2, 2, f.H // 3, C('#e8ffd0'), 0.75)
            f.rect(2, 2, f.W // 4, 2, C('#e8ffd0'), 0.75)
        if f.name == 'top':
            f.rect(2, 2, f.W // 3, 3, C('#e8ffd0'), 0.6)
        if f.name == 'front':
            W, H = f.W, f.H
            eye(f, 7, 9, 7, 8, '#2a6a1a', look=1, out='#163a0c')
            eye(f, W - 14, 9, 7, 8, '#2a6a1a', look=-1, out='#163a0c')
            f.rect(W // 2 - 5, 25, 10, 5, C('#1a3a10'))
            f.rect(W // 2 - 3, 28, 6, 2, C('#ff7a8a'))
            f.rect(W // 2 - 5, 25, 10, 1, C('#0e2408'))
            f.rect(4, 21, 4, 2, C('#ff9ab0'), 0.5)
            f.rect(W - 8, 21, 4, 2, C('#ff9ab0'), 0.5)
    m.box('body', 16, 15, 16, 0, 7.5, 0, sty(G, noise=0.08, paint=goo, outline=0.82), bevel=0.22)
    for (x, z, h) in ((-5, -8.1, 3), (5.5, -8.1, 1.8), (8.1, 3, 2.4), (-8.1, -3, 1.8)):
        m.box('body', 1.6 if abs(z) > 8 else 0.8, h, 0.8 if abs(z) > 8 else 1.6, x, h / 2 + 0.3, z, sty('#7ae04a', noise=0.05), bevel=0.4)
    return m


# ------------------------------------------------------------ bipeds

def biped_legs(m, pants, shoe, hipY=12, x=2.2, w=4, torn=None):
    for part, s in (('legFL', 1), ('legFR', -1)):
        m.box(part, w, hipY - 1.5, w, s * x, hipY / 2 + 0.75, 0, pants if not (torn and s < 0) else torn)
        m.box(part, w + 0.5, 2.4, w + 1.2, s * x, 1.2, -0.5, shoe)
        m.pivot(part, s * x, hipY, 0)


def zombie():
    m = Creature('zombie', res=3, atlas=1024, seed=701)
    SK, SKD, SH, PA = '#78a862', '#5a8a48', '#3c8890', '#3f3f6c'

    def rot(f, base):
        for _ in range(max(1, (f.W * f.H) // 140)):
            blob(f, f.r.randrange(f.W), f.r.randrange(f.H), f.r.uniform(1.5, 3), SKD, 0.7)
        strokes(f, (f.W * f.H) // 12, 0.9, 1)

    def shirt(f, base):
        strokes(f, (f.W * f.H) // 8, 0.88, 2)
        if f.name in ('front', 'back'):
            for _ in range(2):
                x, y = f.r.randrange(2, f.W - 5), f.r.randrange(3, f.H - 8)
                blob(f, x, y, 2.2, SK, 1.0)
            for x in range(0, f.W, 2):          # ragged hem
                f.rect(x, f.H - 1 - (x * 7 % 3), 2, 3, C(SK))
        if f.name == 'front':
            f.rect(f.W // 2, 0, 1, f.H - 4, base * 0.7)
            for y in range(3, f.H - 6, 5):
                f.rect(f.W // 2 + 1, y, 1, 1, C('#d8d0b0'))
    def torn_pants(f, base):
        strokes(f, (f.W * f.H) // 8, 0.88, 2)
        if f.name in ('front', 'left', 'right', 'back'):
            f.rect(0, f.H - 9, f.W, 9, C(SK))
            for x in range(f.W):
                f.rect(x, f.H - 10 - (x * 5 % 3), 1, 2, base)
    pants = sty(PA, mottle=True, paint=lambda f, b: strokes(f, (f.W * f.H) // 8, 0.88, 2))
    biped_legs(m, pants, sty('#3a2a24', mottle=True), torn=sty(PA, mottle=True, paint=torn_pants))
    m.box('body', 8.6, 12, 4.6, 0, 18, 0, sty(SH, mottle=True, paint=shirt, outline=0.75))
    m.box('body', 8.9, 1.4, 4.9, 0, 12.8, 0, sty('#5a3a22', paint=on('front')(lambda f, b: f.rect(f.W // 2 - 1, 0, 3, f.H, C('#c8a040')))))

    def face(f, base):
        if f.name != 'front':
            return
        W = f.W
        f.rect(2, 7, 7, 6, C('#2a3420'))           # sunken sockets
        f.rect(W - 9, 8, 7, 5, C('#2a3420'))
        eye(f, 4, 8, 3, 3, '#e4ff4a', glow=True, out=None)
        eye(f, W - 7, 9, 3, 3, '#e4ff4a', glow=True, out=None)
        f.rect(1, 6, 8, 1, C(SKD) * 0.6)
        f.rect(W - 9, 7, 8, 1, C(SKD) * 0.6)
        f.rect(W // 2 - 1, 13, 1, 2, C('#1e2a18'))
        f.rect(W // 2 + 1, 13, 1, 2, C('#1e2a18'))
        f.rect(5, 17, W - 9, 4, C('#2a0e12'))
        for x in (6, 8, 12, 15):
            f.rect(x, 17, 1, 2 if x % 2 else 1, C('#ece4c0'))
        f.rect(7, 20, 2, 1, C('#ece4c0'))
        for i in range(6):                           # stitched scar
            f.set(14 + i, 3 + i // 2, C('#3a2a24'))
            if i % 2 == 0:
                f.set(14 + i, 2 + i // 2, C('#3a2a24'))
                f.set(14 + i, 4 + i // 2, C('#3a2a24'))
    m.box('head', 8, 8, 8, 0, 28, 0, sty(SK, mottle=True, paint=chain(rot, face), outline=0.72))
    for (x, z, w, d, r) in ((-2.4, -1.5, 1.2, 3.4, 20), (-0.6, -0.4, 1, 3, -15), (1.4, 0.8, 1.2, 3.6, 25), (2.6, 2.2, 1, 2.6, -20), (-1.8, 2, 1, 2.8, 10)):
        m.box('head', w, 0.8, d, x, 32.1, z, sty('#33301f'), rot=(0, r, 0), bevel=0.2)
    m.box('head', 1, 2, 1.6, 4.3, 28, 0.4, sty(SKD))
    m.pivot('head', 0, 24, 0)
    for part, s in (('armL', 1), ('armR', -1)):
        x = s * 6.3
        m.box(part, 4.2, 4.6, 4.2, x, 21.4, 0, sty(SH, mottle=True, paint=on('left', 'right', 'front', 'back')(lambda f, b: [f.rect(xx, f.H - 1 - (xx % 3), 1, 3, C(SK)) for xx in range(f.W)])))
        m.box(part, 3.6, 8, 3.6, x, 15.8, 0, sty(SK, mottle=True, paint=rot))
        m.box(part, 4, 3, 4, x, 10.8, 0, sty(SK, mottle=True, claws=True, clawC='#2a3a1a'))
        m.pivot(part, x, 23, 0)
    return m


def skeleton():
    m = Creature('skeleton', res=3, atlas=1024, seed=711)
    BN, BD, DK = '#e9e3cf', '#c4bb9e', '#16121a'
    bone = sty(BN, mottle=True, noise=0.08, outline=0.72, paint=lambda f, b: [f.mul(x, f.r.randrange(f.H), 0.9) for x in range(f.W) if f.r.random() < 0.3])
    knob = sty(BD, noise=0.08)
    # Legs: femur, knee, shin, foot.
    for part, s in (('legFL', 1), ('legFR', -1)):
        x = s * 2.1
        m.box(part, 2.6, 2.4, 2.6, x, 11.6, 0, knob)
        seg(m, part, (x, 11.5, 0), (x, 6.6, 0), 2, bone, over=0.6)
        m.box(part, 2.6, 2, 2.6, x, 6.4, 0, knob)
        seg(m, part, (x, 6.4, 0), (x, 1.6, 0), 1.8, bone, over=0.6)
        m.box(part, 2.8, 1.4, 4.2, x, 0.7, -0.6, sty(BN, mottle=True, paint=on('front')(lambda f, b: [f.rect(xx, 0, 1, f.H, b * 0.6) for xx in range(2, f.W - 1, 3)])))
        m.pivot(part, x, 12, 0)
    # Pelvis, spine, ribcage, shoulders.
    m.box('body', 7, 2.6, 3.6, 0, 12.8, 0.2, sty(BN, mottle=True, paint=on('front')(lambda f, b: [f.rect(2, 1, 2, 1, C(DK)), f.rect(f.W - 4, 1, 2, 1, C(DK))])))
    m.box('body', 1.8, 11, 1.8, 0, 18.4, 1.2, sty(BN, mottle=True, paint=lambda f, b: [hline(f, 0, f.W, y, C(BD) * 0.9) for y in range(1, f.H, 3)]))
    for i, y in enumerate((15.6, 17.6, 19.6, 21.4)):
        w = 6 + i * 0.6
        rib = sty(BN, noise=0.06, outline=0.7)
        m.box('body', w / 2 - 0.6, 1.1, 1.1, -w / 4 - 0.6, y, -1.9, rib)
        m.box('body', w / 2 - 0.6, 1.1, 1.1, w / 4 + 0.6, y, -1.9, rib)
        for s in (-1, 1):
            m.box('body', 1.1, 1.1, 4, s * w / 2, y, 0, rib)
        m.box('body', w, 1.1, 1.1, 0, y, 1.9, rib)
    m.box('body', 1.4, 7, 1.3, 0, 18.7, -2.0, sty(BD, noise=0.06))
    m.box('body', 10.4, 1.6, 2.4, 0, 23, 0.3, sty(BN, mottle=True))
    m.box('body', 1.6, 2.2, 1.6, 0, 24.4, 0.4, knob)
    # Quiver on the back.
    m.box('body', 3, 9, 2.6, 1, 19.5, 3.5, sty('#6a4024', mottle=True, paint=lambda f, b: [f.rect(0, 1, f.W, 1, C('#c8a048')), f.rect(0, f.H - 2, f.W, 1, C('#c8a048'))]), rot=(0, 0, -22))
    for dx in (-0.6, 0.6, 0):
        m.box('body', 0.5, 3, 0.5, 2.6 + dx, 25, 3.5 + dx * 0.5, sty('#8a6a3a'), rot=(0, 0, -22), bevel=0)
        m.box('body', 0.4, 1.8, 1.4, 3.1 + dx, 26.6, 3.5 + dx * 0.5, sty('#e8e0d0', paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#d8352e'))), rot=(0, 0, -22), bevel=0)

    # Skull with the jaw (in the head part so it always follows the head).
    def skull(f, base):
        if f.name == 'front':
            W, H = f.W, f.H
            f.rect(2, 7, 8, 7, C(BD) * 0.75)
            f.rect(W - 10, 7, 8, 7, C(BD) * 0.75)
            f.rect(3, 8, 6, 5, C(DK))
            f.rect(W - 9, 8, 6, 5, C(DK))
            f.rect(5, 10, 2, 2, C('#6af0ff'))
            f.rect(W - 7, 10, 2, 2, C('#6af0ff'))
            f.set(5, 10, C('#ffffff'))
            f.set(W - 7, 10, C('#ffffff'))
            f.rect(W // 2 - 1, 15, 2, 2, C(DK))
            f.set(W // 2 - 2, 15, C(DK))
            f.set(W // 2 + 1, 15, C(DK))
            for x in range(4, W - 4, 2):
                f.rect(x, H - 3, 1, 3, C(DK) * 2.2)
            for i in range(5):
                f.set(W - 6 + i // 2, 1 + i, C(BD) * 0.6)
        if f.name in ('left', 'right'):
            f.rect(f.W // 2 - 1, f.H // 2, 3, 3, C(BD) * 0.7)
    m.box('head', 8, 7.4, 8, 0, 28.6, 0, sty(BN, mottle=True, noise=0.08, paint=skull, outline=0.72))

    def jaw(f, base):
        if f.name == 'front':
            for x in range(3, f.W - 3, 2):
                f.rect(x, 0, 1, 2, C(BD) * 0.55)
    m.box('head', 6.8, 2.2, 6.6, 0, 24.4, -0.6, sty(BN, mottle=True, paint=jaw))
    m.pivot('head', 0, 24.5, 0)
    # Arms: humerus, elbow, forearm, hand.
    for part, s in (('armL', 1), ('armR', -1)):
        x = s * 5.4
        m.box(part, 2.6, 2.4, 2.6, x, 22.6, 0.3, knob)
        seg(m, part, (x, 22.6, 0.3), (x, 17, 0.3), 1.9, bone, over=0.6)
        m.box(part, 2.4, 2, 2.4, x, 16.9, 0.3, knob)
        seg(m, part, (x, 16.8, 0.3), (x, 11.8, 0.3), 1.7, bone, over=0.6)
        m.box(part, 2.6, 2.6, 2.6, x, 10.6, 0.3, sty(BN, mottle=True, paint=on('front', 'left', 'right')(lambda f, b: [f.rect(xx, f.H - 3, 1, 3, b * 0.6) for xx in range(1, f.W, 2)])))
        m.pivot(part, x, 22.6, 0.3)
    # Bow in the right hand. Lies along z at rest so it stands upright when
    # the arm aims forward (aimArms in the animator); belly bulges down-arm.
    x = -5.4
    wood = sty('#7a4626', mottle=True, paint=lambda f, b: [hline(f, 0, f.W, 0, b * 1.3)])
    pts = [(x, 13.6, -9.4), (x, 11.2, -6.4), (x, 9.9, -2.6), (x, 9.6, 0.3), (x, 9.9, 3.2), (x, 11.2, 7), (x, 13.6, 10)]
    for i in range(len(pts) - 1):
        seg(m, 'armR', pts[i], pts[i + 1], 1.2, wood, td=1.0, over=0.5)
    m.box('armR', 1.6, 1.6, 2.8, x, 9.7, 0.3, sty('#d8c088', paint=lambda f, b: [f.rect(xx, 0, 1, f.H, b * 0.7) for xx in range(0, f.W, 2)]))
    for p in (pts[0], pts[-1]):
        m.box('armR', 1.4, 1.4, 1.4, p[0], p[1], p[2], sty('#e8e0c8'))
    seg(m, 'armR', (x, 13.6, -9.4), (x, 13.6, 10), 0.35, sty('#f4f0e4', noise=0.02, outline=1.0), bevel=0)
    return m


def mummy():
    m = Creature('mummy', res=3, atlas=1024, seed=721)
    BA, BS, GAP = '#e6dcc0', '#c4b48c', '#4a3a2a'

    def wraps(f, base):
        off = f.r.randrange(3)
        for y in range(off, f.H, 4):
            tilt = f.r.choice([-1, 0, 1])
            for x in range(f.W):
                yy = y + (x * tilt) // 9
                f.set(x, yy, C(BS))
                f.set(x, yy + 1, base * 1.06)
            if f.r.random() < 0.35:
                f.rect(f.r.randrange(f.W), y + 1, f.r.randrange(2, 4), 1, C(GAP), 0.7)
        for _ in range(max(1, (f.W * f.H) // 300)):
            blob(f, f.r.randrange(f.W), f.r.randrange(f.H), f.r.uniform(1.5, 3), '#b8a47a', 0.35)
    wrap = sty(BA, mottle=True, paint=wraps, outline=0.75)
    biped_legs(m, wrap, sty(BA, mottle=True, paint=wraps), w=3.8)
    m.box('body', 8.2, 12, 4.4, 0, 18, 0, wrap)
    # Loose diagonal bandage straps over the torso.
    m.box('body', 11, 1.4, 4.9, 0, 18.5, 0, sty(BS, paint=wraps), rot=(0, 0, 32))
    m.box('body', 9.6, 1.2, 4.8, 0, 14.6, 0, sty(BA, paint=wraps), rot=(0, 0, -12))

    def face(f, base):
        if f.name != 'front':
            return
        W = f.W
        f.rect(0, 8, W, 6, C('#2a1e16'))
        eye(f, 3, 9, 4, 3, '#ff5a2a', glow=True, out=None)
        eye(f, W - 7, 9, 4, 3, '#ff5a2a', glow=True, out=None)
        f.rect(3, 10, 4, 1, C('#ffd07a'))
        f.rect(W - 7, 10, 4, 1, C('#ffd07a'))
        hline(f, 0, W, 7, BS)
        hline(f, 0, W, 14, BS)
        f.rect(8, 18, 6, 2, C(GAP))
    m.box('head', 7.8, 8, 7.8, 0, 28, 0, sty(BA, mottle=True, paint=chain(wraps, face), outline=0.75))
    m.box('head', 8.4, 1.6, 8.4, 0, 30.6, 0, sty(BS, paint=wraps), rot=(0, 0, 8))
    m.box('head', 2.4, 5, 0.6, 3, 27, 4.2, sty(BA, paint=wraps), rot=(0, 0, 10), bevel=0)
    m.pivot('head', 0, 24, 0)
    for part, s in (('armL', 1), ('armR', -1)):
        x = s * 6.1
        m.box(part, 3.8, 12, 3.8, x, 17.4, 0, wrap)
        m.box(part, 4.2, 1.4, 4.2, x, 19, 0, sty(BS, paint=wraps), rot=(0, 0, s * 10))
        m.box(part, 2, 6, 0.6, x + s * 0.4, 9, 1.9, sty(BA, paint=wraps), rot=(0, 0, s * 8), bevel=0)   # dangling strip
        m.pivot(part, x, 23, 0)
    return m


MODELS = {
    'cow': cow, 'sheep': sheep, 'hog': hog, 'chicken': chicken, 'spider': spider, 'boomer': boomer, 'bigslime': bigslime,
    'zombie': zombie, 'skeleton': skeleton, 'mummy': mummy,
}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
