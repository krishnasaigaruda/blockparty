# All BlockParty creatures in the painted-block style.
# Run: Blender -b --python tools/blender/creatures.py -- [kind ...]
#
# Every part overlaps its parent so nothing floats when it animates.
# Parts: body, head, jaw, tail, wingL/R, legFL/FR/BL/BR, armL/armR.
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from blocky import Creature, run  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'models')
PREV = '/tmp/bpt/models'


def sty(c, **k):
    d = {'c': c}
    d.update({a: b for a, b in k.items() if b is not None})
    return d


def eyes(iris='#2a1a3a', y=0.3, sep=0.25, w=3, h=3, **k):
    d = {'y': y, 'sep': sep, 'w': w, 'h': h, 'iris': iris, 'brow': False}
    d.update(k)
    return d


# ------------------------------------------------------------ body plans

def quadruped(name, *, c, belly=None, pat=None, patC=None, body=(8, 7, 12), leg=(3, 5), head=(8, 7, 7), headY=None,
              face=None, snout=None, ears=None, tail=None, horn=None, mane=None, seed=1, res=2, extra=None, claws=True, hoofC=None):
    m = Creature(name, res=res, seed=seed)
    bw, bh, bd = body
    lw, lh = leg
    by = lh + bh / 2 - 0.5
    m.box('body', bw, bh, bd, 0, by, 0, sty(c, belly=belly, bellyFace='bottom', pattern=pat, patC=patC, mottle=True))
    feet = sty(c, claws=claws, clawC=hoofC or '#2a2230', mottle=True, pattern=pat if pat == 'spots' else None, patC=patC)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * (bw / 2 - lw / 2 - 0.3), sz * (bd / 2 - lw / 2 - 0.6)
        m.box(part, lw, lh + 1.5, lw, x, (lh + 1.5) / 2, z, feet)
        m.pivot(part, x, lh + 1, z)
    hw, hh, hd = head
    hy = headY if headY is not None else by + bh / 2 + hh / 2 - 1.5
    hz = -bd / 2 - hd / 2 + 2.2
    m.box('head', hw, hh, hd, 0, hy, hz, sty(c, pattern=pat if pat in ('spots', 'fur') else None, patC=patC, mottle=True, face=face or eyes()))
    m.pivot('head', 0, hy - hh / 2 + 1, hz + hd / 2 - 1)
    if snout:
        sw, sh, sd, sc = snout
        m.box('head', sw, sh, sd, 0, hy - hh / 2 + sh / 2 + 0.6, hz - hd / 2 - sd / 2 + 0.8,
              sty(sc, face={'style': 'none', 'nostrils': True, 'nostY': 0.25, 'mouth': 'smile', 'mouthY': 0.75}))
    if ears:
        ew, eh, ed, ec, kind = ears
        for s in (-1, 1):
            if kind == 'up':
                m.box('head', ew, eh, ed, s * (hw / 2 - ew / 2), hy + hh / 2 + eh / 2 - 0.5, hz + 0.5, sty(ec, decals=[('front', 1, 1, max(1, int(ew * 2) - 2), max(1, int(eh * 2) - 2), '#ff9ab8')]))
            else:
                m.box('head', ed, eh, ew, s * (hw / 2 + ed / 2 - 0.4), hy + hh / 2 - eh / 2, hz + 0.5, sty(ec, mottle=True))
    if horn:
        hc, hl = horn
        m.box('head', 1.6, hl, 1.6, 0, hy + hh / 2 + hl / 2 - 0.5, hz - hd / 2 + 1.8, sty(hc, pattern='bands', patC='#ffffff', patStep=3), rot=(-15, 0, 0))
    if mane:
        m.box('head', 2.2, hh + 2, hd * 0.8, 0, hy + 1.2, hz + 1.5, sty(mane, mottle=True))
        m.box('body', 2.2, 3, bd * 0.4, 0, by + bh / 2 + 1, -bd / 2 + 3, sty(mane, mottle=True))
    if tail:
        tw, th, td, tc, up = tail
        m.box('tail', tw, th, td, 0, by + bh / 2 - th / 2 + (1.5 if up else -0.5), bd / 2 + td / 2 - 1.2, sty(tc, mottle=True), rot=(-25 if up else 15, 0, 0))
        m.pivot('tail', 0, by + bh / 2 - 1, bd / 2 - 1)
    if extra:
        extra(m, by, bh, bd, hy, hz, hw, hh, hd)
    return m


def bird(name, *, c, belly, beak='#ffb02e', size=1.0, wings=None, crest=None, seed=1, face=None, feet='#ffb02e'):
    m = Creature(name, res=2.4, seed=seed)
    k = size
    bw, bh, bd = 7 * k, 7 * k, 7 * k
    by = 3 * k + bh / 2
    m.box('body', bw, bh, bd, 0, by, 0, sty(c, belly=belly, bellyFace='front', bellyFrom=0.35, mottle=True))
    hz = -bd / 2 + 2.5 * k
    hy = by + bh / 2 + 2.6 * k
    m.box('head', 6 * k, 5.5 * k, 5.5 * k, 0, hy, hz, sty(c, mottle=True, face=face or eyes('#1a1424', y=0.25, sep=0.24, w=2, h=2)))
    m.box('head', 3 * k, 1.8 * k, 2.5 * k, 0, hy - 0.6 * k, hz - 3.6 * k, sty(beak, decals=[('front', 0, -1, 99, 1, '#c8780a')]))
    m.pivot('head', 0, hy - 2.5 * k, hz + 1)
    if crest:
        m.box('head', 1.6 * k, 2.5 * k, 3 * k, 0, hy + 3.4 * k, hz, sty(crest))
    wc = wings or c
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 1.6 * k, 5 * k, 6 * k, s * (bw / 2 + 0.4 * k), by + 0.5 * k, 0.5 * k, sty(wc, mottle=True))
        m.pivot(part, s * (bw / 2 - 0.2), by + 2 * k, 0)
    for part, s in (('legFL', 1), ('legFR', -1)):
        m.box(part, 1.4 * k, 3.6 * k, 1.4 * k, s * 1.6 * k, 1.8 * k, 0.5 * k, sty(feet))
        m.box(part, 2.4 * k, 0.9 * k, 3 * k, s * 1.6 * k, 0.45 * k, -0.4 * k, sty(feet, claws=True, clawC='#8a4a0a'))
        m.pivot(part, s * 1.6 * k, 3.4 * k, 0.5 * k)
    m.box('tail', 4 * k, 2.5 * k, 3 * k, 0, by + 1.5 * k, bd / 2 + 0.6 * k, sty(wc, mottle=True), rot=(-30, 0, 0))
    m.pivot('tail', 0, by, bd / 2 - 1)
    return m


def humanoid(name, *, skin, shirt, pants, face, seed=1, pat=None, patC=None, hair=None, bulky=1.0, decals=None, armPat=None):
    """Mob humanoid (2 blocks): chunky shoulders and fists."""
    m = Creature(name, res=2, seed=seed)
    b = bulky
    for part, s in (('legFL', 1), ('legFR', -1)):
        m.box(part, 4.4, 12, 4.4, s * 2.3, 6, 0, sty(pants, pattern=pat, patC=patC, mottle=True, decals=[('front', 0, -3, 99, 3, '#2a2230'), ('left', 0, -3, 99, 3, '#2a2230'), ('right', 0, -3, 99, 3, '#2a2230')]))
        m.pivot(part, s * 2.3, 12, 0)
    m.box('body', 9 * b, 12, 5 * b, 0, 18, 0, sty(shirt, pattern=pat, patC=patC, mottle=True, decals=decals or []))
    m.box('head', 8.5, 8.5, 8.5, 0, 28.3, 0, sty(skin, pattern=pat if pat == 'wrap' else None, patC=patC, mottle=True, face=face))
    if hair:
        m.box('head', 9, 3, 9, 0, 32, 0.2, sty(hair, mottle=True))
    m.pivot('head', 0, 24, 0)
    for part, s in (('armL', 1), ('armR', -1)):
        x = s * (4.5 * b + 2.2)
        m.box(part, 4.2 * b, 11, 4.2 * b, x, 18.2, 0, sty(shirt if not armPat else skin, pattern=armPat or pat, patC=patC, mottle=True))
        m.box(part, 4.8 * b, 3.6, 4.8 * b, x, 12.2, 0, sty(skin, mottle=True, claws=True, clawC='#2a3a1a'))
        m.pivot(part, x, 23, 0)
    return m


def raptor_like(name, c, belly, band, iris, k, seed=1):
    m = Creature(name, res=2 / k * 0.75, seed=seed)
    skin = sty(c, belly=belly, bellyFace='bottom', pattern='bands', patC=band, patStep=6, mottle=True)
    plain = sty(c, mottle=True)
    m.box('body', 10 * k, 10 * k, 14 * k, 0, 14 * k, 1 * k, skin, rot=(-8, 0, 0))
    m.box('head', 6 * k, 9 * k, 6 * k, 0, 20.5 * k, -7.5 * k, plain, rot=(-18, 0, 0))
    m.box('head', 9 * k, 8 * k, 9 * k, 0, 26 * k, -10 * k, sty(c, mottle=True, sideEye={'w': 4, 'h': 4, 'x': 1, 'y': 0.2, 'iris': iris}))
    m.box('head', 8 * k, 4.5 * k, 7 * k, 0, 24.5 * k, -16 * k, sty(belly, face={'mouth': 'teeth', 'mouthY': 0.6, 'style': 'none'}))
    m.pivot('head', 0, 18 * k, -6 * k)
    for s, part in ((-1, 'legFR'), (1, 'legFL')):
        m.box(part, 5.5 * k, 9 * k, 8 * k, s * 4.2 * k, 9.5 * k, 2.5 * k, skin)
        m.box(part, 4 * k, 6 * k, 4 * k, s * 4.2 * k, 4.5 * k, 4 * k, plain)
        m.box(part, 5 * k, 3 * k, 8 * k, s * 4.2 * k, 1.5 * k, 0.5 * k, sty(c, claws=True))
        m.pivot(part, s * 4.2 * k, 13 * k, 2.5 * k)
    m.box('tail', 6 * k, 6 * k, 12 * k, 0, 15 * k, 13 * k, skin, rot=(8, 0, 0))
    m.box('tail', 3.5 * k, 3.5 * k, 9 * k, 0, 16 * k, 23 * k, plain)
    m.pivot('tail', 0, 15 * k, 7 * k)
    return m


# ------------------------------------------------------------ dinosaurs

def raptor():
    m = Creature('raptor', res=2, seed=3)
    skin = sty('#ec6a2c', belly='#f7cfb0', bellyFace='bottom', pattern='bands', patC='#3b2948', patStep=7, mottle=True)
    plain = sty('#ec6a2c', mottle=True)
    claw = sty('#ec6a2c', claws=True, clawC='#2a2230')
    m.box('body', 10, 10, 14, 0, 14, 1, skin, rot=(-8, 0, 0))
    m.box('body', 8.5, 7, 4, 0, 13.5, -7, sty('#f7cfb0', pattern='spots', patC='#f2b893'))
    m.box('head', 6, 9, 6, 0, 20.5, -7.5, plain, rot=(-18, 0, 0))
    m.box('head', 9, 8, 9, 0, 26, -10, sty('#ec6a2c', pattern='bands', patC='#3b2948', patStep=8, bandDepth=0.3, mottle=True,
                                          sideEye={'w': 6, 'h': 5, 'x': 1, 'y': 0.18, 'iris': '#b4f23a'}))
    m.box('head', 8, 4.5, 7, 0, 25, -17, sty('#ec6a2c', face={'style': 'dot', 'y': 0.25, 'sep': 0.22}, decals=[('front', 0, -1, 99, 1, '#f7cfb0')]))
    m.box('jaw', 7, 2.5, 7, 0, 21.8, -16, sty('#f7cfb0', face={'mouth': 'teeth', 'mouthY': 0.0, 'style': 'none'}, decals=[('top', 0, 0, 99, 1, '#fff8ea')]))
    m.pivot('head', 0, 18, -6)
    m.pivot('jaw', 0, 22.5, -12)
    for s, part in ((-1, 'armR'), (1, 'armL')):
        m.box(part, 3, 6, 3.5, s * 4.6, 12.5, -6.5, claw, rot=(25, 0, 0))
        m.pivot(part, s * 4.6, 15, -6)
    for s, part in ((-1, 'legFR'), (1, 'legFL')):
        m.box(part, 5.5, 9, 8, s * 4.2, 9.5, 2.5, skin)
        m.box(part, 4, 5, 4, s * 4.2, 4.5, 4.5, plain)
        m.box(part, 5, 3, 8, s * 4.2, 1.5, 0.5, claw)
        m.pivot(part, s * 4.2, 13, 2.5)
    m.box('tail', 7, 7, 10, 0, 15, 12, skin, rot=(8, 0, 0))
    m.box('tail', 4.5, 4.5, 10, 0, 16, 21, skin, rot=(6, 0, 0))
    m.box('tail', 2.5, 2.5, 5, 0, 16.6, 27.5, plain)
    m.pivot('tail', 0, 15, 7)
    return m


def trex():
    m = Creature('trex', res=1.4, seed=11, atlas=1024)
    g = '#5f8a3a'
    skin = sty(g, belly='#e8d49a', bellyFace='bottom', pattern='bands', patC='#2f4a1e', patStep=6, mottle=True)
    plain = sty(g, mottle=True, pattern='scales', patC='#3e6224')
    claw = sty(g, claws=True, clawC='#2a2230', mottle=True)
    m.box('body', 18, 18, 24, 0, 30, 0, skin, rot=(-12, 0, 0))
    m.box('body', 14, 12, 6, 0, 28, -12, sty('#e8d49a', mottle=True))
    m.box('head', 11, 14, 11, 0, 40, -13, plain, rot=(-20, 0, 0))
    m.box('head', 17, 13, 17, 0, 50, -18, sty(g, pattern='bands', patC='#2f4a1e', patStep=7, bandDepth=0.35, mottle=True,
                                            sideEye={'w': 6, 'h': 5, 'x': 2, 'y': 0.16, 'iris': '#ffb21a'}))
    m.box('head', 15, 8, 12, 0, 48, -31, sty(g, mottle=True, face={'style': 'dot', 'y': 0.2, 'sep': 0.25}, decals=[('front', 0, -1, 99, 1, '#e8d49a')]))
    m.box('jaw', 14, 5, 18, 0, 41.5, -27, sty('#e8d49a', face={'mouth': 'teeth', 'mouthY': 0.0, 'style': 'none'}, decals=[('top', 0, 0, 99, 2, '#fff8ea')]))
    m.pivot('head', 0, 36, -11)
    m.pivot('jaw', 0, 44, -19)
    for s, part in ((-1, 'armR'), (1, 'armL')):
        m.box(part, 3.5, 7, 4, s * 7.5, 27, -13, claw, rot=(35, 0, 0))
        m.pivot(part, s * 7.5, 30, -12)
    for s, part in ((-1, 'legFR'), (1, 'legFL')):
        m.box(part, 9, 17, 14, s * 8, 20, 3, skin)
        m.box(part, 6.5, 9, 6.5, s * 8, 8, 6, plain)
        m.box(part, 8.5, 4.5, 13, s * 8, 2.25, 2, claw)
        m.pivot(part, s * 8, 27, 3)
    m.box('tail', 13, 13, 18, 0, 31, 20, skin, rot=(10, 0, 0))
    m.box('tail', 8, 8, 16, 0, 33.5, 35, skin, rot=(8, 0, 0))
    m.box('tail', 4.5, 4.5, 9, 0, 35, 46, plain)
    m.pivot('tail', 0, 31, 11)
    return m


def trike():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        m.box('head', hw + 8, hh + 6, 2.5, 0, hy + 3, hz + hd / 2 - 0.5, sty('#e89a3a', pattern='spots', patC='#b8641a', decals=[('front', 2, 2, 3, 3, '#f6d27a'), ('front', -5, 2, 3, 3, '#f6d27a')]))
        for s in (-1, 1):
            m.box('head', 1.8, 1.8, 8, s * 3, hy + 3, hz - hd / 2 - 3, sty('#fff3d8'), rot=(-12, 0, 0))
        m.box('head', 2, 3.5, 2, 0, hy - 1, hz - hd / 2 - 3, sty('#fff3d8'))
    return quadruped('trike', c='#5a7ab8', belly='#c8d4ea', pat='spots', patC='#3a5288', body=(16, 13, 20), leg=(5, 7), head=(12, 10, 11),
                     face=eyes('#ffcf3a', y=0.3, sep=0.3, w=3, h=3, slit=True, brow=True, angry=True),
                     snout=(9, 6, 5, '#4a68a0'), tail=(6, 6, 10, '#5a7ab8', False), extra=extra, seed=21, hoofC='#e8e0d0', res=1.6)


def stego():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        for z, sz in [(-6, 5), (-1, 7), (4, 7), (9, 5)]:
            m.box('body', 1.6, sz, sz, 0, by + bh / 2 + sz / 2 - 1, z, sty('#e86a3a', belly='#ffcf7a', bellyFace='front', bellyFrom=0.7))
        for s in (-1, 1):
            m.box('tail', 1.2, 1.2, 5, s * 2, by + 2, bd / 2 + 10, sty('#fff3d8'), rot=(0, s * 30, 0))
    return quadruped('stego', c='#8aa848', belly='#e0e8b0', pat='scales', patC='#5a7a2a', body=(13, 11, 20), leg=(4.5, 6), head=(7, 6, 8),
                     headY=9, face=eyes('#1a1424', y=0.3, sep=0.3, w=2, h=2), tail=(6, 5, 12, '#8aa848', False), extra=extra, seed=31, res=1.6)


def ptero():
    m = Creature('ptero', res=2, seed=41)
    c = '#c27a4a'
    m.box('body', 6, 6, 10, 0, 8, 0, sty(c, belly='#f2d0a8', bellyFace='bottom', mottle=True))
    m.box('head', 6, 6, 7, 0, 11, -7, sty(c, mottle=True, sideEye={'w': 3, 'h': 3, 'x': 1, 'y': 0.25, 'iris': '#ffcf3a'}))
    m.box('head', 3, 3, 9, 0, 10, -14, sty('#ffcf5a', decals=[('top', 0, 0, 99, 1, '#ffe8a0')]))
    m.box('head', 1.5, 4, 7, 0, 14.5, -5, sty('#e84a2a'), rot=(30, 0, 0))
    m.pivot('head', 0, 9, -4)
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 16, 1.2, 9, s * 10.5, 9, 0, sty('#9a5a3a', belly='#e8b080', bellyFace='bottom', pattern='bands', patC='#7a4028', patStep=5))
        m.box(part, 7, 1.2, 5, s * 21, 9, 2, sty('#9a5a3a', mottle=True))
        m.pivot(part, s * 2.5, 9, 0)
    for part, s in (('legFL', 1), ('legFR', -1)):
        m.box(part, 1.5, 4, 1.5, s * 1.5, 4, 3, sty('#ffcf5a', claws=True))
        m.pivot(part, s * 1.5, 6, 3)
    m.box('tail', 1.5, 1.5, 8, 0, 8, 8, sty(c))
    m.pivot('tail', 0, 8, 4)
    return m


def compy():
    return raptor_like('compy', '#6fae4a', '#e0f0b0', '#2e5a1e', '#ffde3a', 0.55, seed=51)


# ------------------------------------------------------------ survival mobs

def cow():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        for s in (-1, 1):
            m.box('head', 1.6, 3, 1.6, s * (hw / 2 - 0.2), hy + hh / 2 + 1, hz + 1, sty('#efe6d0'), rot=(0, 0, s * -20))
        m.box('body', 3, 2, 3, 0, by - bh / 2 - 0.5, 3, sty('#ffb0c0'))
    return quadruped('cow', c='#f4f0e8', pat='spots', patC='#3a2a2a', body=(10, 9, 16), leg=(3.5, 7), head=(8, 7, 6),
                     face=eyes('#2a1a14', y=0.25, sep=0.28, w=2, h=2, blush=True), snout=(7, 3.5, 2, '#f0b8b0'),
                     ears=(1.2, 2, 3, '#3a2a2a', 'flop'), tail=(1.4, 6, 1.4, '#3a2a2a', False), extra=extra, seed=61, hoofC='#3a2a2a')


def sheep():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        m.box('body', 12.5, 10.5, 15, 0, by + 0.5, 0, sty('#f6f2ea', pattern='fur', patC='#d8d0c4', mottle=True))
        m.box('head', hw + 1.5, 2.5, hd - 1, 0, hy + hh / 2, hz + 0.5, sty('#f6f2ea', pattern='fur'))
    return quadruped('sheep', c='#d8c8b8', body=(10, 8, 13), leg=(3, 7), head=(6, 6, 6), face=eyes('#2a1a14', y=0.35, sep=0.26, w=2, h=2),
                     snout=(5, 2.5, 1.5, '#c8a898'), ears=(1.2, 1.5, 3, '#d8c8b8', 'flop'), extra=extra, seed=71, hoofC='#3a2a2a')


def hog():
    return quadruped('hog', c='#f2a0b0', pat='spots', patC='#e88aa0', body=(10, 8, 14), leg=(3.5, 4), head=(8, 7, 7),
                     face=eyes('#1a1424', y=0.25, sep=0.3, w=2, h=2, blush=True), snout=(5, 3.5, 2, '#ff8aa0'),
                     ears=(2.5, 2, 1, '#e88aa0', 'up'), tail=(1.2, 2, 1.2, '#e88aa0', True), seed=81, hoofC='#b85a6a')


def chicken():
    return bird('chicken', c='#fbf6ec', belly='#ffffff', crest='#e8323a', wings='#efe6d4', size=0.9, seed=91)


def zombie():
    return humanoid('zombie', skin='#6fae4a', shirt='#3f8a9a', pants='#4a3a6a', seed=101,
                    face={'y': 0.32, 'sep': 0.22, 'w': 3, 'h': 2, 'iris': '#c8ff3a', 'brow': True, 'angry': True, 'mouth': 'grin', 'mouthY': 0.75},
                    decals=[('front', 2, 7, 3, 4, '#6fae4a'), ('front', -5, 2, 2, 3, '#6fae4a'), ('front', 0, -4, 99, 1, '#2a4a52')])


def skeleton():
    return humanoid('skeleton', skin='#e8e4d6', shirt='#2a2a32', pants='#2a2a32', pat='bones', bulky=0.85, seed=111,
                    face={'y': 0.3, 'sep': 0.24, 'w': 3, 'h': 3, 'iris': '#3aff9a', 'brow': False, 'mouth': 'grin', 'mouthY': 0.74})


def mummy():
    return humanoid('mummy', skin='#e8dcc0', shirt='#e8dcc0', pants='#d8ccb0', pat='wrap', seed=121,
                    face={'y': 0.34, 'sep': 0.22, 'w': 2, 'h': 2, 'iris': '#ff3a2a', 'brow': True, 'angry': True})


def boomer():
    m = Creature('boomer', res=2, seed=131)
    band = '#f4ead4'
    crate = sty('#d8442e', pattern='bricks', patC='#8a1a10', decals=[(f, 0, 9, 99, 6, band) for f in ('front', 'back', 'left', 'right')])
    m.box('body', 10, 14, 10, 0, 11, 0, crate)
    m.box('head', 11, 9, 11, 0, 22.5, 0, sty('#e85a3a', mottle=True, face={'y': 0.3, 'sep': 0.25, 'w': 3, 'h': 3, 'iris': '#ffde3a', 'angry': True, 'brow': True, 'mouth': 'grin', 'mouthY': 0.72}))
    m.box('head', 1.5, 4, 1.5, 0, 28.5, 1, sty('#4a3a2a', decals=[('top', 0, 0, 3, 3, '#ffde3a')]))
    m.pivot('head', 0, 18, 0)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        m.box(part, 3.6, 5, 3.6, sx * 3, 2.5, sz * 3, sty('#3a2a2a', claws=True, clawC='#1a1418'))
        m.pivot(part, sx * 3, 5, sz * 3)
    return m


def spider():
    m = Creature('spider', res=2, seed=141)
    c = '#3a2a3a'
    m.box('body', 12, 8, 14, 0, 7, 4, sty(c, pattern='spots', patC='#d8323a', mottle=True))
    m.box('head', 9, 7, 8, 0, 6.5, -6.5, sty('#2a1e2a', mottle=True, face={'y': 0.2, 'sep': 0.22, 'w': 2, 'h': 2, 'iris': '#ff2a2a', 'brow': False, 'mouth': 'teeth', 'mouthY': 0.78},
                                             decals=[('front', 3, 2, 1, 1, '#ff2a2a'), ('front', -4, 2, 1, 1, '#ff2a2a')]))
    m.pivot('head', 0, 6, -3)
    for name, sx, z in (('legFL', 1, -2), ('legFR', -1, -2), ('legBL', 1, 4), ('legBR', -1, 4)):
        for j in range(2):
            m.box(name, 14, 2, 2, sx * 9, 7, z + j * 3 - 1.5, sty(c, claws=True), rot=(0, 0, sx * -18))
        m.pivot(name, sx * 4, 7, z)
    return m


def bigslime():
    m = Creature('bigslime', res=2, seed=151)
    m.box('body', 16, 16, 16, 0, 8, 0, sty('#6ad83a', mottle=True, face={'y': 0.3, 'sep': 0.22, 'w': 3, 'h': 3, 'iris': '#1a3a0a', 'brow': False, 'mouth': 'smile', 'mouthY': 0.66}), bevel=0.2)
    m.box('body', 9, 9, 9, 0, 6, 0, sty('#3e9a22', mottle=True), bevel=0.25)
    return m


# ------------------------------------------------------------ pets

def dog():
    collar = lambda m, by, bh, bd, hy, hz, hw, hh, hd: m.box('body', 7.6, 1.5, 1.8, 0, by + bh / 2 - 0.8, -bd / 2 + 1.5, sty('#e8323a', decals=[('front', 6, 0, 2, 3, '#ffd23f')]))
    return quadruped('dog', c='#d99a56', belly='#f6e0c0', body=(7, 6, 10), leg=(2.6, 4), head=(7, 6.5, 6.5),
                     face=eyes('#2a1a14', y=0.26, sep=0.25, w=2, h=3, blush=True), snout=(4.5, 3, 2.5, '#f6e0c0'),
                     ears=(1.2, 4, 3, '#8a5a2a', 'flop'), tail=(1.6, 1.6, 4.5, '#d99a56', True), seed=201, extra=collar, res=2.6)


def cat():
    return quadruped('cat', c='#8a8f9c', pat='bands', patC='#5a5f6c', belly='#e8e8f0', body=(6, 5.5, 10), leg=(2.2, 4), head=(7, 6, 6),
                     face=eyes('#7ee05a', y=0.3, sep=0.25, w=2, h=3, slit=True), snout=(3, 1.8, 1, '#e8e8f0'),
                     ears=(2.2, 2.2, 1, '#8a8f9c', 'up'), tail=(1.4, 1.4, 8, '#8a8f9c', True), seed=211, res=2.6)


def fox():
    tip = lambda m, by, bh, bd, hy, hz, hw, hh, hd: m.box('tail', 3.8, 3.8, 2.4, 0, by + bh / 2 + 1.7, bd / 2 + 7.0, sty('#fff4e0'), rot=(-25, 0, 0))
    return quadruped('fox', c='#f07a2a', belly='#fff4e0', body=(6.5, 5.5, 10), leg=(2.4, 4), head=(7, 6, 6),
                     face=eyes('#3a2a14', y=0.3, sep=0.25, w=2, h=2), snout=(4, 2.6, 3, '#fff4e0'),
                     ears=(2.4, 2.6, 1, '#f07a2a', 'up'), tail=(3.6, 3.6, 8, '#f07a2a', True), seed=221, hoofC='#2a1a14', extra=tip, res=2.6)


def panda():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        for s in (-1, 1):
            m.box('head', 2.6, 2.6, 1.2, s * 3, hy + hh / 2 + 0.8, hz + 1, sty('#1d1d24'))
        m.box('body', 9.2, 3.5, 4, 0, by + 1, -2, sty('#1d1d24'))
    return quadruped('panda', c='#f6f6fa', body=(9, 8, 11), leg=(3.4, 4), head=(8.5, 7.5, 7),
                     face=eyes('#1d1d24', y=0.32, sep=0.27, w=3, h=3, blush=True), snout=(4, 2.2, 1.5, '#f6f6fa'), seed=231, extra=extra, hoofC='#1d1d24', res=2.4)


def pig():
    return quadruped('pig', c='#ffb0bc', body=(7, 6, 9), leg=(2.6, 3), head=(7, 6.5, 6), face=eyes('#1a1424', y=0.28, sep=0.28, w=2, h=2, blush=True),
                     snout=(4, 3, 1.6, '#ff8aa0'), ears=(2, 1.6, 1, '#ff98aa', 'up'), tail=(1, 1.8, 1, '#ff98aa', True), seed=241, hoofC='#d86a80', res=2.6)


def bunny():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        for s in (-1, 1):
            m.box('head', 1.8, 5.5, 1.2, s * 1.4, hy + hh / 2 + 2.6, hz + 0.8, sty('#f6f6fa', decals=[('front', 1, 1, 2, 9, '#ffa8c8')]))
    return quadruped('bunny', c='#f6f6fa', body=(6, 5.5, 7), leg=(2.4, 2), head=(6, 5.5, 5.5), face=eyes('#d83a5a', y=0.3, sep=0.27, w=2, h=2, blush=True),
                     snout=(2.4, 1.6, 0.8, '#ffa8c8'), tail=(2.4, 2.4, 2, '#ffffff', True), extra=extra, seed=251, claws=False, res=2.6)


def frog():
    m = Creature('frog', res=2.6, seed=261)
    m.box('body', 8, 4.5, 8, 0, 3, 0, sty('#5bd23c', belly='#d8f8a8', bellyFace='bottom', pattern='spots', patC='#3a9a22', mottle=True))
    m.box('head', 8.5, 3, 4, 0, 5.5, -2.5, sty('#5bd23c', face={'style': 'none', 'mouth': 'smile', 'mouthY': 0.6}))
    for s in (-1, 1):
        m.box('head', 3, 3, 3, s * 2.6, 7.5, -2.5, sty('#5bd23c', face={'y': 0.25, 'sep': 0.0, 'w': 2, 'h': 2, 'iris': '#1a1424', 'brow': False}))
    m.pivot('head', 0, 4, 0)
    for part, s, z in (('legFL', 1, -3), ('legFR', -1, -3), ('legBL', 1, 3), ('legBR', -1, 3)):
        m.box(part, 3, 2, 4, s * 4.5, 1, z, sty('#4ab82e', claws=True, clawC='#2e7a1a'))
        m.pivot(part, s * 3.5, 2, z)
    return m


def chick():
    return bird('chick', c='#ffe066', belly='#fff2a8', size=0.75, seed=271, wings='#ffd23f')


def penguin():
    return bird('penguin', c='#23232c', belly='#f6f6fa', beak='#ff9a2a', size=0.95, seed=281, wings='#23232c', face=eyes('#1a1424', y=0.3, sep=0.25, w=2, h=2, blush=True))


def owl():
    return bird('owl', c='#9a6a3a', belly='#e8d0a8', beak='#ffb02e', size=0.95, seed=291, wings='#7a4a22', face=eyes('#ffcf3a', y=0.22, sep=0.24, w=3, h=3, brow=True))


def turtle():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        m.box('body', 10, 4, 11, 0, by + 2.5, 0, sty('#4a8a3a', pattern='scales', patC='#2e5a22', decals=[('top', 3, 3, 4, 4, '#8ac85a'), ('top', 11, 9, 4, 4, '#8ac85a')]), bevel=0.25)
    return quadruped('turtle', c='#8ac85a', body=(8, 3, 9), leg=(2.6, 2.4), head=(4, 4, 4.5), headY=4.5, face=eyes('#1a1424', y=0.25, sep=0.26, w=2, h=2, blush=True),
                     tail=(1.2, 1.2, 2, '#8ac85a', False), extra=extra, seed=301, res=2.6)


def bee():
    m = Creature('bee', res=2.6, seed=311)
    m.box('body', 7, 6.5, 9, 0, 7, 0.5, sty('#ffd23f', pattern='bands', patC='#2a2230', patStep=4, bandDepth=1.0, mottle=True, face={'y': 0.25, 'sep': 0.25, 'w': 2, 'h': 3, 'iris': '#1a1424', 'brow': False, 'blush': True, 'mouth': 'smile', 'mouthY': 0.75}))
    m.box('body', 1.4, 1.4, 2, 0, 7, 5.6, sty('#2a2230'))
    for s in (-1, 1):
        m.box('head', 0.8, 3, 0.8, s * 1.6, 11.5, -2.5, sty('#2a2230'), rot=(-20, 0, s * 15))
    m.pivot('head', 0, 9, -2)
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 6, 0.6, 4, s * 4, 10.5, 0.5, sty('#dff6ff', noise=0.04, decals=[('top', 0, 0, 99, 1, '#ffffff')]))
        m.pivot(part, s * 1.5, 10.3, 0.5)
    return m


def slime():
    m = Creature('slime', res=2.6, seed=321)
    m.box('body', 8, 8, 8, 0, 4, 0, sty('#6ad83a', face={'y': 0.3, 'sep': 0.22, 'w': 2, 'h': 2, 'iris': '#1a3a0a', 'brow': False, 'blush': True, 'mouth': 'smile', 'mouthY': 0.68}), bevel=0.25)
    m.box('body', 4.5, 4.5, 4.5, 0, 3.5, 0.5, sty('#3e9a22'), bevel=0.25)
    return m


def ghost():
    m = Creature('ghost', res=2.6, seed=331)
    m.box('body', 8, 9, 8, 0, 7, 0, sty('#f2f6ff', noise=0.05, face={'y': 0.3, 'sep': 0.22, 'w': 2, 'h': 3, 'iris': '#1a1424', 'brow': False, 'blush': True, 'mouth': 'smile', 'mouthY': 0.62}), bevel=0.2)
    for x, z in ((-2.7, -2.7), (2.7, -2.7), (-2.7, 2.7), (2.7, 2.7), (0, 0)):
        m.box('body', 2.5, 3, 2.5, x, 1.6, z, sty('#e4ecfa'), bevel=0.25)
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 2.2, 4, 2, s * 5, 7, 0, sty('#f2f6ff'))
        m.pivot(part, s * 4, 8, 0)
    return m


def axolotl():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        for s in (-1, 1):
            for j, yy in enumerate((1.8, 0, -1.8)):
                gl = 1.8 if j == 1 else 1.0
                m.box('head', gl, 1.2, 1, s * (hw / 2 - 0.2 + gl / 2), hy + yy, hz + 1, sty('#ff4f8a'))
    return quadruped('axolotl', c='#ffaad8', belly='#ffd8ec', body=(6, 3.5, 9), leg=(2, 2), head=(7, 4.5, 5), headY=4,
                     face=eyes('#1a1424', y=0.3, sep=0.28, w=2, h=2, blush=True, mouth='smile', mouthY=0.75),
                     tail=(1.2, 3.5, 6, '#ffaad8', False), extra=extra, seed=341, claws=False, res=2.6)


def robot():
    m = Creature('robot', res=2.6, seed=351)
    metal = sty('#b8c0cc', pattern='bricks', patC='#8a94a7', noise=0.06)
    m.box('body', 7, 7, 7, 0, 7, 0, sty('#b8c0cc', noise=0.06, face={'y': 0.3, 'sep': 0.22, 'w': 2, 'h': 2, 'iris': '#3fe0ff', 'brow': False, 'mouth': 'grin', 'mouthY': 0.72}))
    m.box('body', 4, 2, 4, 0, 3, 0, metal)
    m.box('head', 0.8, 3.5, 0.8, 0, 12, 0, sty('#6c727e'))
    m.box('head', 1.8, 1.8, 1.8, 0, 14, 0, sty('#ff4b4b', noise=0.02))
    m.pivot('head', 0, 10.5, 0)
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 1.6, 3.5, 3, s * 4.2, 7, 0, metal)
        m.pivot(part, s * 3.5, 8, 0)
    return m


def dragon():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        for part, s in (('wingL', 1), ('wingR', -1)):
            m.box(part, 9, 1, 7, s * 7.5, by + bh / 2 + 1, 0, sty('#ff6b4a', belly='#ffb27a', bellyFace='bottom', pattern='bands', patC='#c83a2a', patStep=4))
            m.pivot(part, s * 3, by + bh / 2, 0)
        for s in (-1, 1):
            m.box('head', 1.2, 3, 1.2, s * 2, hy + hh / 2 + 1, hz + 1.5, sty('#ffe9c8'), rot=(-25, 0, 0))
        for z in (-3, 0, 3):
            m.box('body', 1.2, 2, 2, 0, by + bh / 2 + 0.6, z, sty('#ffb27a'))
    return quadruped('dragon', c='#e8323a', belly='#ffb27a', pat='scales', patC='#a8182a', body=(7, 6, 10), leg=(2.4, 3.5), head=(6.5, 6, 6.5),
                     face=eyes('#ffd23f', y=0.3, sep=0.25, w=2, h=2, slit=True), snout=(5, 3, 3, '#e8323a'), tail=(2.6, 2.6, 8, '#e8323a', True), extra=extra, seed=361, res=2.6)


def unicorn():
    return quadruped('unicorn', c='#f6f6fa', body=(7, 7, 11), leg=(2.6, 6), head=(5.5, 6, 6.5), face=eyes('#7a4fc7', y=0.3, sep=0.3, w=2, h=3, blush=True),
                     snout=(4.5, 3.5, 3, '#ffe6f0'), ears=(1.2, 2, 1, '#f6f6fa', 'up'), horn=('#ffd23f', 5), mane='#ff7ad9', tail=(1.8, 6, 1.8, '#b06bff', False),
                     seed=371, hoofC='#c8a0ff', res=2.4)


def phoenix():
    return bird('phoenix', c='#ff7a2a', belly='#ffd23f', beak='#ffe9a0', size=1.0, seed=381, wings='#ff4b2a', crest='#ffd23f')


def dino():
    return raptor_like('dino', '#4fbf4a', '#ffe9a8', '#2e8a2a', '#ffd23f', 0.5, seed=391)


def spirit():
    m = Creature('spirit', res=3, seed=401)
    m.box('body', 6, 6, 6, 0, 7, 0, sty('#ffc8f4', noise=0.05, face={'y': 0.3, 'sep': 0.22, 'w': 2, 'h': 2, 'iris': '#5a2aa0', 'brow': False, 'blush': True, 'mouth': 'smile', 'mouthY': 0.7}), bevel=0.2)
    m.box('head', 1.6, 1.6, 1.6, 0, 10.4, 0, sty('#fff3a0'))
    m.pivot('head', 0, 10, 0)
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 7, 0.6, 4, s * 6, 8, 0, sty('#b8a0ff', decals=[('top', 0, 0, 99, 1, '#e8dcff')]))
        m.pivot(part, s * 2.5, 8, 0)
    return m


def golem():
    def extra(m, by, bh, bd, hy, hz, hw, hh, hd):
        # Moss patches pressed into the stone (behind the head on the back, and on the crown).
        m.box('body', 3.4, 1.2, 3, 2.4, by + bh / 2 + 0.1, 1.6, sty('#5bd23c'))
        m.box('head', 2.6, 1.2, 2.4, -1.4, hy + hh / 2 + 0.1, hz + 0.6, sty('#5bd23c'))
    return quadruped('golem', c='#9aa0aa', pat='bricks', patC='#7a808a', body=(10, 8, 7), leg=(3.6, 5), head=(6.5, 6, 6),
                     face=eyes('#3fe0ff', y=0.3, sep=0.25, w=2, h=2), seed=411, extra=extra)


MODELS = {
    'raptor': raptor, 'trex': trex, 'trike': trike, 'stego': stego, 'ptero': ptero, 'compy': compy,
    'cow': cow, 'sheep': sheep, 'hog': hog, 'chicken': chicken, 'zombie': zombie, 'skeleton': skeleton, 'mummy': mummy,
    'boomer': boomer, 'spider': spider, 'bigslime': bigslime,
    'dog': dog, 'cat': cat, 'fox': fox, 'panda': panda, 'pig': pig, 'bunny': bunny, 'frog': frog, 'chick': chick, 'penguin': penguin,
    'owl': owl, 'turtle': turtle, 'bee': bee, 'slime': slime, 'ghost': ghost, 'axolotl': axolotl, 'robot': robot, 'dragon': dragon,
    'unicorn': unicorn, 'phoenix': phoenix, 'dino': dino, 'spirit': spirit, 'golem': golem,
}
# Survival mobs (cow ... mummy) now live in survival.py (polished pass); the
# old definitions above are kept for reference but survival.py's win.
import survival  # noqa: E402
MODELS.update(survival.MODELS)

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
