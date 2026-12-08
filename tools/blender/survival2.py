# Survival mobs, second batch (same polished style as survival.py): horses
# (three coats), wolf, goat, bear, polar bear, bat, cave crawler, hexer (a
# potion-throwing caster) and the five villager professions.
# Run: Blender -b --python tools/blender/survival2.py -- [kind ...]
#
# Part contract (pets.js animator): head, jaw, tail, wingL/R, legFL/FR/BL/BR,
# armL/armR. Faces -z; armL sits at +x.
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from blocky import Creature, run  # noqa: E402
from survival import sty, on, chain, C, blob, strokes, speckle, hline, eye, nostril, curls, biped_legs, OUT, PREV  # noqa: E402


def fur_strokes(n=10, k=0.9):
    return lambda f, b: strokes(f, max(4, (f.W * f.H) // n), k, 2)


# ------------------------------------------------------------ horse

def horse_of(name, coat, mane, hoof='#3a2c26', blaze=None, seed=801, socks=None):
    def build():
        m = Creature(name, res=3, atlas=1024, seed=seed)
        hair = sty(coat, mottle=True, paint=fur_strokes(9, 0.92), outline=0.75)
        for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
            x, z = sx * 3.3, sz * 7.2
            m.box(part, 3.2, 6, 3.4, x, 11, z, hair)
            m.box(part, 2.6, 6.5, 2.8, x, 4.6, z, sty(socks or coat, mottle=True, paint=fur_strokes(10, 0.92)))
            m.box(part, 3.1, 1.8, 3.3, x, 0.9, z, sty(hoof, paint=on('front')(lambda f, b: f.rect(0, 0, f.W, 1, b * 1.4))))
            m.pivot(part, x, 14, z)
        m.box('body', 9, 8.5, 19, 0, 17.5, 0, sty(coat, belly=coat, mottle=True, paint=fur_strokes(8, 0.92), outline=0.72))
        m.box('body', 8.4, 3, 6, 0, 22, -6.5, hair)                       # withers
        # Neck + head (all 'head' so it nods as one).
        m.box('head', 5, 10, 5.5, 0, 25, -10.5, hair, rot=(-32, 0, 0))
        m.box('head', 1.6, 11, 4.5, 0, 27.5, -9.2, sty(mane, mottle=True, paint=lambda f, b: strokes(f, 40, 0.8, 3)), rot=(-32, 0, 0))

        def face(f, base):
            if f.name in ('left', 'right'):
                eye(f, f.W // 2 - 2, 3, 4, 4, '#3a2214', look=0)
            if f.name == 'front' and blaze:
                f.rect(f.W // 2 - 2, 0, 4, f.H, C(blaze))
        m.box('head', 5.2, 5.4, 6.5, 0, 30, -14.5, sty(coat, mottle=True, paint=face, outline=0.72))

        def muz(f, base):
            if f.name == 'front':
                nostril(f, 2, 2, '#2a1a16', 2, 3)
                nostril(f, f.W - 4, 2, '#2a1a16', 2, 3)
                hline(f, 3, f.W - 3, f.H - 2, '#2a1a16')
            if blaze and f.name == 'top':
                f.rect(f.W // 2 - 2, 0, 4, f.H, C(blaze))
        m.box('head', 4.4, 4.2, 5.5, 0, 28.4, -19.5, sty(mix_hex(coat, '#000000', 0.15) if not blaze else coat, paint=muz), bevel=0.2)
        for s in (-1, 1):
            m.box('head', 1.3, 2.6, 1, s * 1.8, 33.8, -13.2, sty(coat, paint=on('front')(lambda f, b: f.rect(0, 1, f.W, f.H - 1, b * 0.6))))
        m.box('head', 1.8, 1.4, 3, 0, 33, -15, sty(mane, mottle=True))    # forelock
        m.pivot('head', 0, 22, -8)
        m.box('tail', 2.2, 3, 2.4, 0, 20.5, 10.4, sty(mane, mottle=True))
        m.box('tail', 2.8, 9, 2.8, 0, 14.5, 11.6, sty(mane, mottle=True, paint=lambda f, b: strokes(f, 50, 0.8, 4)), rot=(12, 0, 0))
        m.pivot('tail', 0, 21, 10)
        return m
    return build


def mix_hex(a, b, t):
    ca, cb = C(a), C(b)
    c = ca + (cb - ca) * t
    return '#%02x%02x%02x' % tuple(int(max(0, min(1, v)) * 255) for v in c[:3])


# ------------------------------------------------------------ wolf

def wolf():
    m = Creature('wolf', res=3, atlas=1024, seed=811)
    G, L, D = '#9aa0a8', '#e2e2dc', '#5a5e66'
    fur = sty(G, belly=L, bellyFace='bottom', mottle=True, paint=fur_strokes(7, 0.88), outline=0.72)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * 2.2, sz * 4.6
        m.box(part, 2.2, 7, 2.2, x, 3.5, z, sty(G, mottle=True, paint=fur_strokes(8, 0.9)))
        m.box(part, 2.5, 1.2, 2.8, x, 0.6, z - 0.2, sty(L))
        m.pivot(part, x, 7, z)
    m.box('body', 6, 6, 13, 0, 10, 0.5, fur)
    m.box('body', 7.4, 7, 5, 0, 10.6, -4, sty(G, mottle=True, paint=lambda f, b: strokes(f, 60, 0.82, 3)))   # ruff

    def face(f, base):
        if f.name == 'front':
            eye(f, 1, 3, 3, 3, '#d8a020', look=1)
            eye(f, f.W - 4, 3, 3, 3, '#d8a020', look=-1)
            f.rect(1, 1, 3, 1, C(D))
            f.rect(f.W - 4, 1, 3, 1, C(D))
    m.box('head', 6, 5.6, 5, 0, 12.4, -8.2, sty(G, mottle=True, paint=chain(face, fur_strokes(10, 0.9)), outline=0.72))

    def snout(f, base):
        if f.name == 'front':
            f.rect(f.W // 2 - 2, 0, 4, 2, C('#1a1618'))
            hline(f, 1, f.W - 1, f.H - 2, '#3a2a2a')
    m.box('head', 3.4, 2.8, 3.6, 0, 11, -12, sty(L, paint=snout), bevel=0.2)
    for s in (-1, 1):
        m.box('head', 1.6, 2.6, 1.0, s * 1.9, 16.2, -8.6, sty(G, paint=on('front')(lambda f, b: f.rect(1, 1, f.W - 2, f.H - 1, C('#4a3a3a')))))
    m.pivot('head', 0, 11, -6)
    m.box('tail', 2.4, 2.4, 7, 0, 10.5, 9.8, sty(G, mottle=True, paint=lambda f, b: strokes(f, 30, 0.8, 3)), rot=(-25, 0, 0))
    m.box('tail', 2.0, 2.0, 2, 0, 12.36, 13.79, sty(L), rot=(-25, 0, 0))   # white tip on the end of the raised tail
    m.pivot('tail', 0, 12, 7)
    return m


# ------------------------------------------------------------ goat

def goat():
    m = Creature('goat', res=3, atlas=1024, seed=821)
    W, H = '#ece6d8', '#8a7a62'
    fur = sty(W, mottle=True, paint=fur_strokes(7, 0.9), outline=0.75)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * 2.3, sz * 4.2
        m.box(part, 2.2, 6.5, 2.2, x, 4, z, fur)
        m.box(part, 2.4, 1.2, 2.4, x, 0.6, z, sty('#3a3030'))
        m.pivot(part, x, 7, z)
    m.box('body', 6.4, 6, 12, 0, 10, 0, fur)
    m.box('body', 6.8, 3, 11, 0, 7, 0, sty(W, mottle=True, paint=lambda f, b: strokes(f, 60, 0.85, 3)))   # shaggy belly

    def face(f, base):
        if f.name == 'front':
            eye(f, 0, 3, 3, 2, '#c89a30', pupil='#120a10', look=0)
            eye(f, f.W - 3, 3, 3, 2, '#c89a30', look=0)
            nostril(f, f.W // 2 - 2, f.H - 3, '#6a5050', 1, 1)
            nostril(f, f.W // 2 + 1, f.H - 3, '#6a5050', 1, 1)
    m.box('head', 4, 4.6, 6, 0, 13.6, -8, sty(W, mottle=True, paint=face, outline=0.75))
    m.box('head', 1.6, 3, 1.4, 0, 10.4, -10, sty('#d8d0c0', paint=lambda f, b: strokes(f, 12, 0.8, 2)))   # beard
    for s in (-1, 1):
        m.box('head', 1.3, 3.6, 1.3, s * 1.3, 17, -6.0, sty(H, paint=lambda f, b: [hline(f, 0, f.W, y, "#5a4a38") for y in range(1, f.H, 3)]), rot=(30, 0, 0))
        m.box('head', 1.1, 1.1, 2.6, s * 1.4, 18.6, -4.2, sty(H), rot=(10, 0, 0))
        m.box('head', 2.4, 1, 1.2, s * 2.8, 14.6, -6.8, sty(W))
    m.pivot('head', 0, 12, -6)
    m.box('tail', 1.6, 2.4, 1.2, 0, 12, 6.4, fur, rot=(-30, 0, 0))
    m.pivot('tail', 0, 12.5, 6)
    return m


# ------------------------------------------------------------ bears

def bear_of(name, coat, muzzle, seed):
    def build():
        m = Creature(name, res=3, atlas=1024, seed=seed)
        fur = sty(coat, mottle=True, paint=fur_strokes(6, 0.9), outline=0.72)
        for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
            x, z = sx * 3.8, sz * 6
            m.box(part, 4.4, 8, 4.4, x, 4, z, sty(coat, mottle=True, paint=fur_strokes(7, 0.9), claws=True, clawC='#2a2420'))
            m.pivot(part, x, 8, z)
        m.box('body', 11, 10, 17, 0, 13, 0, fur)
        m.box('body', 10, 3, 7, 0, 18.8, -4, fur)                          # shoulder hump

        def face(f, base):
            if f.name == 'front':
                eye(f, 2, 3, 2, 2, '#1a1010', out=None, hl=True)
                eye(f, f.W - 4, 3, 2, 2, '#1a1010', out=None, hl=True)
        m.box('head', 8, 7, 6, 0, 15.5, -11, sty(coat, mottle=True, paint=face, outline=0.72))

        def muz(f, base):
            if f.name == 'front':
                f.rect(f.W // 2 - 2, 0, 4, 2, C('#161214'))
                hline(f, f.W // 2, f.W // 2 + 1, 2, '#161214')
        m.box('head', 4.4, 3.4, 3.4, 0, 14, -15.2, sty(muzzle, paint=muz), bevel=0.2)
        for s in (-1, 1):
            m.box('head', 2, 2, 1.2, s * 3.2, 19.6, -10.4, sty(coat, paint=on('front')(lambda f, b: f.rect(0, 0, f.W, f.H, b * 0.7))))
        m.pivot('head', 0, 15, -8)
        m.box('tail', 2, 2, 1.6, 0, 16, 9, fur)
        m.pivot('tail', 0, 16, 8.5)
        return m
    return build


# ------------------------------------------------------------ bat

def bat():
    m = Creature('bat', res=3, atlas=512, seed=831)
    B, M = '#4a3a3e', '#2a2026'

    def face(f, base):
        if f.name == 'front':
            eye(f, 0, 1, 2, 2, '#ffcf3a', glow=True, out=None)
            eye(f, f.W - 2, 1, 2, 2, '#ffcf3a', glow=True, out=None)
            f.set(f.W // 2 - 1, f.H - 1, C('#ffffff'))
            f.set(f.W // 2, f.H - 1, C('#ffffff'))
    m.box('body', 3.4, 4, 3, 0, 5, 0, sty(B, mottle=True, paint=fur_strokes(6, 0.85)))
    m.box('head', 3.4, 3, 3, 0, 8.4, -0.4, sty(B, mottle=True, paint=face))
    for s in (-1, 1):
        m.box('head', 1, 2, 0.6, s * 1.2, 10.6, -0.4, sty(M))
    m.pivot('head', 0, 7, 0)

    def membrane(f, base):
        for x in range(2, f.W, 4):
            for y in range(f.H):
                f.mul(x, y, 0.75)
    for part, s in (('wingL', 1), ('wingR', -1)):
        m.box(part, 7, 0.5, 4, s * 5.2, 6, 0, sty(M, paint=membrane))
        m.box(part, 3, 0.6, 2, s * 9.6, 6, 0.6, sty(M, paint=membrane))
        m.pivot(part, s * 1.7, 6, 0)
    for s in (-1, 1):
        m.box('body', 0.6, 1.4, 0.6, s * 0.8, 2.4, 0.4, sty(M))
    return m


# ------------------------------------------------------------ cave crawler

def crawler():
    m = Creature('crawler', res=3, atlas=1024, seed=841)
    S, D, G = '#3e5a64', '#243a42', '#7affd8'

    def plates(f, base):
        for y in range(0, f.H, 4):
            hline(f, 0, f.W, y, D)
        speckle(f, (f.W * f.H) // 30, G, 0.35)
    for part, sx, sz in (('legFL', 1, -1), ('legFR', -1, -1), ('legBL', 1, 1), ('legBR', -1, 1)):
        x, z = sx * 4.6, sz * 4
        m.box(part, 5, 1.6, 1.6, x, 4.6, z, sty(D), rot=(0, 0, sx * -25))
        m.box(part, 1.4, 4.6, 1.4, sx * 6.6, 2.3, z, sty(D, claws=True, clawC='#d8f0e8'))
        m.pivot(part, sx * 2.5, 5, z)
    for i, (w, z) in enumerate(((7, -2), (7.6, 2.4), (6.4, 6.6), (4.6, 10))):
        m.box('body' if i < 2 else 'tail', w, 3.8 - i * 0.4, 4.4, 0, 5 + (0.4 if i == 1 else 0), z, sty(S, paint=plates, outline=0.7))
    m.box('tail', 2, 2, 3, 0, 6, 13, sty(G, glowC=G))
    m.pivot('tail', 0, 5, 4.5)

    def face(f, base):
        if f.name == 'front':
            for (x, y) in ((1, 2), (f.W - 4, 2), (3, 5), (f.W - 6, 5)):
                eye(f, x, y, 2, 2, G, glow=True, out='#0a1418')
            f.rect(2, f.H - 3, f.W - 4, 2, C('#0a0a10'))
            for x in range(3, f.W - 3, 2):
                f.set(x, f.H - 3, C('#e8f0e8'))
    m.box('head', 6.4, 4.2, 4.4, 0, 5.6, -6.4, sty(S, paint=face, outline=0.7))
    for s in (-1, 1):
        m.box('jaw', 1.2, 1.2, 3, s * 2, 3.8, -9.6, sty('#d8f0e8'), rot=(0, s * 20, 0))
    m.pivot('head', 0, 5.6, -4.5)
    m.pivot('jaw', 0, 4, -8)
    return m


# ------------------------------------------------------------ humanoids

def humanoid(name, seed, skin, robe, robe2, legs, shoe, hat=None, apron=None, extra=None, eyes='#3a6a2a', nose=True, glow=False):
    def build():
        m = Creature(name, res=3, atlas=1024, seed=seed)
        biped_legs(m, sty(legs, mottle=True, paint=fur_strokes(8, 0.9)), sty(shoe, mottle=True))

        def gown(f, base):
            strokes(f, (f.W * f.H) // 10, 0.9, 2)
            if f.name == 'front':
                f.rect(f.W // 2 - 1, 0, 2, f.H, C(robe2))
            for x in range(f.W):
                f.set(x, f.H - 1, C(robe2))
        m.box('body', 8.6, 13, 5, 0, 17.5, 0, sty(robe, mottle=True, paint=gown, outline=0.75))
        m.box('body', 9, 1.2, 5.4, 0, 13, 0, sty(robe2))
        if apron:
            def ap(f, base):
                if f.name == 'front':
                    f.rect(0, 0, f.W, 2, C(apron[1]))
                    f.rect(f.W // 2 - 3, 6, 6, 4, base * 0.85)
            m.box('body', 7, 10, 0.6, 0, 16.5, -2.8, sty(apron[0], paint=ap))

        def face(f, base):
            if f.name != 'front':
                return
            W = f.W
            eye(f, 4, 9, 4, 4, eyes, glow=glow, out=None if glow else '#1a1218')
            eye(f, W - 8, 9, 4, 4, eyes, glow=glow, out=None if glow else '#1a1218')
            f.rect(3, 7, 6, 1, C(robe2) * 0.6)
            f.rect(W - 9, 7, 6, 1, C(robe2) * 0.6)
            hline(f, 7, W - 7, 19, '#5a3030')
        m.box('head', 8, 9, 8, 0, 28.5, 0, sty(skin, mottle=True, paint=face, outline=0.72))
        if nose:
            m.box('head', 2, 3.6, 2, 0, 26.6, -4.8, sty(mix_hex(skin, '#a04030', 0.15)), bevel=0.25)
        if hat:
            hat(m)
        m.pivot('head', 0, 24, 0)
        for part, s in (('armL', 1), ('armR', -1)):
            x = s * 6.3
            m.box(part, 4, 9, 4, x, 19, 0, sty(robe, mottle=True, paint=fur_strokes(9, 0.9)))
            m.box(part, 3.4, 3.2, 3.4, x, 13.2, 0, sty(skin))
            m.pivot(part, x, 23, 0)
        if extra:
            extra(m)
        return m
    return build


def straw_hat(m):
    def weave(f, b):
        for y in range(0, f.H, 2):
            hline(f, 0, f.W, y, '#b08a3a', 0.6)
    m.box('head', 14, 0.8, 14, 0, 33.4, 0, sty('#e8c86a', paint=weave))
    m.box('head', 8.4, 3, 8.4, 0, 35, 0, sty('#e8c86a', paint=weave))
    m.box('head', 8.6, 0.8, 8.6, 0, 34, 0, sty('#c84a3a'))


def headband(m):
    m.box('head', 8.4, 1.4, 8.4, 0, 31.4, 0, sty('#3a3a44'))
    m.box('head', 8.2, 2.2, 8.2, 0, 33.6, 0, sty('#2a2224', mottle=True))


def scholar_cap(m):
    m.box('head', 8.6, 2, 8.6, 0, 33.6, 0, sty('#5a3a8a'))
    m.box('head', 10, 0.6, 10, 0, 34.9, 0, sty('#4a2a72'))
    m.box('head', 0.6, 4, 0.6, 4.6, 33, -4.6, sty('#f0c040'))
    for s in (-1, 1):   # spectacles
        m.box('head', 3, 3, 0.4, s * 2.2, 29.2, -4.2, sty('#d8c060', paint=lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#cfe8ff'), 0.6)))


def butcher_cap(m):
    m.box('head', 8.4, 2, 8.4, 0, 33.4, 0, sty('#f4f0ea'))


def hood(m):
    m.box('head', 9, 6, 9, 0, 31.6, 0.4, sty('#f2ecdc', paint=on('front')(lambda f, b: f.rect(1, f.H - 2, f.W - 2, 2, C('#e8c040')))))
    m.box('head', 9.4, 1, 1, 0, 31, -4.6, sty('#e8c040'))


def hexer_hat(m):
    m.box('head', 13, 0.8, 13, 0, 33.4, 0, sty('#2a1e3a'))
    m.box('head', 8, 3.6, 8, 0, 35.6, 0, sty('#3a2a52', paint=on('front', 'left', 'right', 'back')(lambda f, b: f.rect(0, f.H - 2, f.W, 2, C('#7aff6a')))))
    m.box('head', 5, 3.4, 5, 0.6, 39, 0.6, sty('#3a2a52'), rot=(0, 0, -8))
    m.box('head', 2.6, 3, 2.6, 1.6, 42, 1.2, sty('#3a2a52'), rot=(0, 0, -18))


def hexer_bottle(m):
    m.box('armL', 2.4, 3, 2.4, 6.3, 10.4, -1.4, sty('#7aff6a', noise=0.02))
    m.box('armL', 1.2, 1.4, 1.2, 6.3, 12.4, -1.4, sty('#c8b8a0'))


MODELS = {
    'horse': horse_of('horse', '#9a6232', '#3a2216', seed=801),
    'horse_dark': horse_of('horse_dark', '#3a2a24', '#141012', blaze='#f2ece0', seed=802, socks='#f2ece0'),
    'horse_pale': horse_of('horse_pale', '#e6d6b4', '#9a7a50', seed=803),
    'wolf': wolf,
    'goat': goat,
    'bear': bear_of('bear', '#6e4a2c', '#b0906a', 851),
    'polarbear': bear_of('polarbear', '#f2f0e8', '#e0dccc', 852),
    'bat': bat,
    'crawler': crawler,
    'hexer': humanoid('hexer', 861, '#9ab07a', '#4a3466', '#7aff6a', '#2a2238', '#1a1418', hat=hexer_hat, extra=hexer_bottle, eyes='#b0ff6a', glow=True),
    'villager_farmer': humanoid('villager_farmer', 871, '#e2b48a', '#6a8a3a', '#4a6a24', '#6a5034', '#3a2a1e', hat=straw_hat, eyes='#3a6a2a'),
    'villager_smith': humanoid('villager_smith', 872, '#c8946a', '#4a4a52', '#2a2a30', '#3a3a40', '#1e1a1a', hat=headband, apron=('#3a2a22', '#8a6a4a'), eyes='#4a3a2a'),
    'villager_librarian': humanoid('villager_librarian', 873, '#eac0a0', '#6a4a9a', '#e0c060', '#3a2e4a', '#2a2026', hat=scholar_cap, eyes='#3a4a8a'),
    'villager_butcher': humanoid('villager_butcher', 874, '#e0aa84', '#a83a34', '#f0ece4', '#5a3a2a', '#2a1e1a', hat=butcher_cap, apron=('#f4f0ea', '#c83a34'), eyes='#4a2a1a'),
    'villager_healer': humanoid('villager_healer', 875, '#f0c8a8', '#f2ecdc', '#e8c040', '#d8d0c0', '#8a6a3a', hat=hood, eyes='#2a8a7a'),
}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
