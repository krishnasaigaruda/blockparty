# Seasonal event models (src/events.js): decorations for the hub and the
# maps, the floating collectible tokens, and each event's cosmetics (a hat
# and a shoulder buddy). Same painted-block style as survival.py.
# Run: Blender -b --python tools/blender/events.py -- [name ...]
#
# Units: 1 unit = 1/16 block, three axes (x right, y up, the front faces -z).
#   props  (ev_*):  origin at the bottom centre, 16 units = one block.
#   tokens (tok_*): centred on the origin, about half a block across.
#   hats   (hat_*): origin = the top of the player's head (head is 7.2 units
#                   wide, y 0 is its top face), the game puts it on the head.
#   buddies (sh_*): origin under the buddy's feet, ~5 units tall (rides the
#                   shoulder like the box-built buddies in accessories.js).
# Parts whose name starts with 'glow' are lit by the game (emissive).
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from blocky import Creature, run  # noqa: E402
from survival import sty, on, chain, C, blob, strokes, speckle, hline, eye  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'event')
PREV = os.environ.get('BP_PREV', '/tmp/bpt/ev/prev')


def M(name, res=2, atlas=512, seed=1):
    return Creature(name, res=res, atlas=atlas, seed=seed)


def dots(c, n=6, size=1):
    def p(f, base):
        for _ in range(max(1, (f.W * f.H) // (n * 4))):
            f.rect(f.r.randrange(f.W), f.r.randrange(f.H), size, size, C(c))
    return p


def ribbon(c, w=2):
    """A cross ribbon on the sides and top (gift boxes)."""
    def p(f, base):
        f.rect(f.W // 2 - w // 2, 0, w, f.H, C(c))
        if f.name == 'top':
            f.rect(0, f.H // 2 - w // 2, f.W, w, C(c))
    return p


def cute_face(eyes='#1a1218', blush='#ff8aa8', mouth=True):
    def p(f, base):
        if f.name != 'front':
            return
        W, H = f.W, f.H
        ew = max(1, W // 6)
        f.rect(W // 4 - ew // 2, H // 3, ew, ew + 1, C(eyes))
        f.rect(3 * W // 4 - ew // 2, H // 3, ew, ew + 1, C(eyes))
        f.set(W // 4 - ew // 2, H // 3, C('#ffffff'))
        f.set(3 * W // 4 - ew // 2, H // 3, C('#ffffff'))
        if blush:
            f.rect(W // 4 - ew, H // 3 + ew + 2, ew, 1, C(blush), 0.8)
            f.rect(3 * W // 4, H // 3 + ew + 2, ew, 1, C(blush), 0.8)
        if mouth:
            hline(f, W // 2 - 1, W // 2 + 1, H // 3 + ew + 2, eyes)
    return p


# ============================================================ Spooky Nights

def ev_pumpkin():
    m = M('ev_pumpkin', res=3, seed=11)
    o = '#ef8a1f'
    ribs = lambda f, b: [f.rect(x, 0, 1, f.H, b * 0.78) for x in range(2, f.W, 4)] if f.name != 'bottom' else None
    m.box('body', 12, 10, 12, 0, 5, 0, sty(o, paint=ribs, outline=0.7), bevel=0.28)
    m.box('body', 14, 8, 9, 0, 5, 0, sty(o, paint=ribs), bevel=0.3)
    m.box('body', 9, 8, 14, 0, 5, 0, sty(o, paint=ribs), bevel=0.3)
    m.box('body', 2, 3, 2, 0.4, 11, 0, sty('#5a7a2a'), rot=(0, 0, -10))
    m.box('body', 4, 1, 2, 2.4, 10.6, 0, sty('#6ab03a'), rot=(0, 0, 15))
    # Carved face: glowing pieces set just into the front.
    face = sty('#ffd23f', noise=0.02, hl=1.0, outline=0.9)
    for sx in (-1, 1):
        m.box('glow', 2.6, 2.2, 1, sx * 2.6, 6.8, -7.1, face, bevel=0.05)
    m.box('glow', 1.4, 1.2, 1, 0, 5.2, -7.1, face, bevel=0.05)
    m.box('glow', 7, 1.5, 1, 0, 3.2, -7.1, face, bevel=0.05)
    for x in (-2.2, 0.6):
        m.box('glow', 1.2, 1.2, 1, x, 2.2, -7.1, face, bevel=0.05)
    return m


def ev_cauldron():
    m = M('ev_cauldron', seed=12)
    iron = sty('#3a3844', outline=0.6)
    m.box('body', 14, 9, 14, 0, 5.5, 0, iron, bevel=0.3)
    m.box('body', 15, 2, 15, 0, 10.5, 0, sty('#4a4856'), bevel=0.2)
    for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        m.box('body', 2.5, 2, 2.5, sx * 5, 1, sz * 5, iron)
    bub = lambda f, b: [blob(f, f.r.randrange(f.W), f.r.randrange(f.H), 1.4, '#c8ff6a', 0.9) for _ in range(5)]
    m.box('glow', 12, 1, 12, 0, 11.2, 0, sty('#6ae04a', paint=bub, noise=0.05), bevel=0.05)
    for x, z, s in ((-2, 1, 2.2), (3, -2, 1.6), (1, 3, 1.2)):
        m.box('glow', s, s, s, x, 12.4, z, sty('#a8ff6a', noise=0.02), bevel=0.3)
    return m


def ev_grave():
    m = M('ev_grave', seed=13)
    stone = sty('#8a8e9a', mottle=True, paint=lambda f, b: speckle(f, 8, '#5a5e6a'))
    m.box('body', 12, 2, 6, 0, 1, 0, sty('#6a6e7a', mottle=True))
    m.box('body', 9, 11, 3, 0, 7.5, 0, chain_s(stone, on('front')(lambda f, b: (f.rect(f.W // 2 - 1, 2, 2, 7, C('#4a4e5a')), f.rect(f.W // 2 - 3, 4, 6, 2, C('#4a4e5a'))))))
    m.box('body', 7, 2, 3, 0, 14, 0, stone, bevel=0.4)
    m.box('body', 3, 1.5, 3.4, -3.5, 2.8, -0.5, sty('#4a8a3a', mottle=True))
    return m


def chain_s(style, painter):
    s = dict(style)
    s['paint'] = chain(style.get('paint'), painter)
    return s


def tok_candy():
    m = M('tok_candy', res=3, seed=14)
    wrap = sty('#ff5aa8', paint=lambda f, b: [f.rect(x, 0, 1, f.H, C('#ffffff')) for x in range(1, f.W, 3)], noise=0.02)
    m.box('body', 6, 4.6, 4.6, 0, 0, 0, wrap, bevel=0.35)
    for sx in (-1, 1):
        m.box('body', 2, 3.4, 3.4, sx * 3.8, 0, 0, sty('#ffd23f', noise=0.02), bevel=0.2)
        m.box('body', 1.4, 4.4, 4.4, sx * 5.2, 0, 0, sty('#ffd23f', noise=0.02), bevel=0.2)
    return m


def hat_haunt():
    m = M('hat_haunt', res=3, seed=15)
    p = '#4a2a7a'
    m.box('body', 11, 1, 11, 0, 0.6, 0, sty(p, outline=0.6))
    m.box('body', 7.4, 2, 7.4, 0, 2, 0, sty('#ff8a2a', noise=0.02), bevel=0.1)
    m.box('body', 7, 4, 7, 0, 5, 0, sty(p))
    m.box('body', 5, 3.5, 5, 0.6, 8.6, 0.4, sty(p), rot=(0, 0, -8))
    m.box('body', 3, 3, 3, 1.8, 11.4, 0.8, sty(p), rot=(0, 0, -20))
    m.box('body', 1.8, 2, 1.8, 3.2, 13.2, 1, sty(p), rot=(0, 0, -35))
    # A tiny ghost peeking over the brim.
    m.box('glow', 2.6, 3, 2.2, -2.6, 3.4, -3.9, sty('#f4f0ff', paint=cute_face(blush=None, mouth=False), noise=0.02), bevel=0.3)
    m.box('glow', 1.8, 1.8, 1, 2.2, 2, -3.8, sty('#ffd23f', noise=0.02), bevel=0.2)
    return m


def sh_boo():
    m = M('sh_boo', res=4, seed=16)
    g = sty('#f4f2ff', paint=cute_face('#2a1a3a', '#ff9ac8', mouth=False), noise=0.03, outline=0.85)
    m.box('glow', 4.4, 4.6, 4, 0, 3.2, 0, g, bevel=0.35)
    for x in (-1.4, 0, 1.4):
        m.box('glow', 1.3, 1.4, 3.4, x, 0.6, 0.2, sty('#e8e4f8', noise=0.02), bevel=0.3)
    for sx in (-1, 1):
        m.box('glow', 1, 1.6, 1, sx * 2.6, 3, -0.4, sty('#f4f2ff', noise=0.02), bevel=0.3)
    m.box('body', 1, 1, 0.5, 0, 2.4, -2.1, sty('#2a1a3a'))
    return m


# ============================================================ Harvest Festival

def ev_haybale():
    m = M('ev_haybale', seed=21)
    hay = sty('#e8c048', paint=lambda f, b: strokes(f, f.W * f.H // 3, 0.82, 2, vertical=f.name in ('front', 'back')), outline=0.7)
    m.box('body', 16, 10, 11, 0, 5, 0, hay, bevel=0.15)
    for x in (-4.5, 4.5):
        m.box('body', 1, 10.4, 11.4, x, 5, 0, sty('#9a6a2a'), bevel=0.05)
    return m


def ev_scarecrow():
    m = M('ev_scarecrow', res=3, seed=22)
    wood = sty('#8a5a2a', paint=lambda f, b: strokes(f, 20, 0.85, 3))
    m.box('body', 2, 22, 2, 0, 11, 1, wood)
    m.box('body', 18, 2, 2, 0, 19, 1, wood)
    shirt = sty('#c8423a', pattern='bands', patC='#8a2a24', patStep=4)
    m.box('body', 8, 9, 4, 0, 17, 0, shirt)
    for sx in (-1, 1):
        m.box('body', 5, 3, 3.4, sx * 6, 19, 0.5, shirt)
        m.box('body', 2, 2.6, 2.6, sx * 9.2, 19, 0.5, sty('#e8c048', paint=lambda f, b: strokes(f, 12, 0.8, 2)))
    m.box('body', 8.4, 2, 4.4, 0, 12.6, 0, sty('#6a4a2a'))
    face = lambda f, b: (f.rect(2, 3, 2, 2, C('#2a1a12')), f.rect(f.W - 4, 3, 2, 2, C('#2a1a12')), hline(f, 2, f.W - 2, f.H - 3, '#2a1a12')) if f.name == 'front' else None
    m.box('body', 7, 7, 7, 0, 25, 0, sty('#e8d4a0', paint=face))
    m.box('body', 12, 1, 12, 0, 28.8, 0, sty('#d8a83a', paint=lambda f, b: strokes(f, 30, 0.8, 2)))
    m.box('body', 6.5, 3.4, 6.5, 0, 30.6, 0, sty('#d8a83a', paint=lambda f, b: strokes(f, 20, 0.8, 2)))
    m.box('body', 6.6, 1, 6.6, 0, 29.5, 0, sty('#3a6aa8'))
    return m


def ev_leafpile():
    m = M('ev_leafpile', seed=23)
    cols = ['#e8722a', '#d8402a', '#f0b03a', '#b8562a']
    leaves = lambda f, b: [f.rect(f.r.randrange(f.W), f.r.randrange(f.H), 2, 1, C(cols[f.r.randrange(4)])) for _ in range(f.W * f.H // 4)]
    m.box('body', 16, 4, 14, 0, 2, 0, sty('#d8602a', paint=leaves), bevel=0.4)
    m.box('body', 11, 4, 10, -1, 5, 1, sty('#e8822a', paint=leaves), bevel=0.4)
    m.box('body', 6, 3, 6, 0, 8, 0, sty('#f0a03a', paint=leaves), bevel=0.4)
    m.box('body', 3, 0.6, 2, 6, 0.3, -6, sty('#d8402a'), rot=(0, 30, 0))
    m.box('body', 3, 0.6, 2, -6, 0.3, 5, sty('#f0b03a'), rot=(0, -20, 0))
    return m


def tok_acorn():
    m = M('tok_acorn', res=4, seed=24)
    m.box('body', 4.6, 5, 4.6, 0, -0.8, 0, sty('#c8823a', outline=0.7), bevel=0.4)
    m.box('body', 2, 1.4, 2, 0, -3.6, 0, sty('#a8622a'), bevel=0.3)
    cap = sty('#6a4422', paint=lambda f, b: [f.set(x, y, C('#4a2e16')) for y in range(f.H) for x in range((y % 2), f.W, 2)])
    m.box('body', 5.6, 2.4, 5.6, 0, 2.4, 0, cap, bevel=0.3)
    m.box('body', 0.8, 1.6, 0.8, 0.3, 4.2, 0, sty('#4a2e16'), rot=(0, 0, -15))
    return m


def hat_acorn():
    m = M('hat_acorn', res=3, seed=25)
    cap = sty('#7a4e26', paint=lambda f, b: [f.set(x, y, C('#5a3818')) for y in range(f.H) for x in range((y % 2), f.W, 2)], outline=0.65)
    m.box('body', 8.6, 3, 8.6, 0, 1.2, 0, cap, bevel=0.2)
    m.box('body', 6.6, 2, 6.6, 0, 3.6, 0, cap, bevel=0.3)
    m.box('body', 1.2, 3, 1.2, 0.5, 5.6, 0, sty('#4a2e16'), rot=(0, 0, -20))
    m.box('body', 3, 0.6, 1.6, 2.2, 6.4, 0, sty('#e8722a'), rot=(0, 20, 25))
    return m


def sh_squirrel():
    m = M('sh_squirrel', res=4, seed=26)
    fur = sty('#b8622a', mottle=True)
    m.box('body', 3, 3.4, 3.4, 0, 1.9, 0, sty('#b8622a', belly='#f0d8b0', mottle=True), bevel=0.3)
    m.box('head', 3, 2.8, 2.8, 0, 4.4, -0.6, sty('#c8722a', paint=cute_face('#1a1218', '#ff9a8a', mouth=False)), bevel=0.3)
    for sx in (-1, 1):
        m.box('head', 0.8, 1.2, 0.6, sx * 1, 6.1, -0.4, fur)
    m.box('tail', 2.4, 5, 2.4, 0, 3.6, 2.6, sty('#d8823a', paint=lambda f, b: strokes(f, 18, 1.15, 2)), rot=(-15, 0, 0), bevel=0.4)
    m.box('tail', 2.4, 2, 2.4, 0, 6.4, 2.2, sty('#e8a24a'), bevel=0.4)
    m.box('body', 1.4, 1.4, 1.4, 0, 2.4, -2, sty('#8a5a2a'), bevel=0.3)   # an acorn to hold
    m.pivot('tail', 0, 1.5, 2)
    m.pivot('head', 0, 3.2, -0.4)
    return m


# ============================================================ Feast Week

def ev_feast_table():
    m = M('ev_feast_table', res=2, atlas=1024, seed=31)
    wood = sty('#8a5a2a', pattern='bands', patC='#6a4018', patStep=4)
    m.box('body', 30, 2, 14, 0, 9, 0, wood)
    m.box('body', 31, 0.6, 15, 0, 8, 0, sty('#e8dcc0', paint=lambda f, b: [f.rect(x, 0, 2, f.H, C('#c8423a')) for x in range(0, f.W, 6)]))
    for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        m.box('body', 2, 8, 2, sx * 13, 4, sz * 5.5, wood)
    # The roast: a plump golden bird shape on a platter.
    m.box('body', 12, 1, 9, 0, 10.5, 0, sty('#e8e8f0'), bevel=0.3)
    roast = sty('#c8722a', paint=lambda f, b: [blob(f, f.r.randrange(f.W), f.r.randrange(f.H), 1.5, '#a8521a', 0.6) for _ in range(4)], outline=0.7)
    m.box('body', 8, 5, 6.5, 0, 13.4, 0, roast, bevel=0.4)
    for sx in (-1, 1):
        m.box('body', 2.2, 2.2, 4, sx * 3.8, 12.8, -2.4, roast, bevel=0.4)
        m.box('body', 1, 1, 2, sx * 3.8, 12.8, -5, sty('#f4ecd8'))
    for x, z in ((-1.5, 2.8), (1.5, 2.8)):
        m.box('body', 1.4, 1.4, 1.4, x, 11.6, z + 0.6, sty('#6ab03a'))
    # Pie, corn, a bowl of berries, cups.
    m.box('body', 5, 1.6, 5, -10, 10.8, 1, sty('#e8b05a', paint=lambda f, b: [f.rect(x, 0, 1, f.H, b * 0.8) for x in range(1, f.W, 3)] if f.name == 'top' else None), bevel=0.3)
    for i in range(3):
        m.box('body', 1.6, 1.6, 4.4, 9 + i * 1.8, 10.8, 1.5, sty('#f0c83a', paint=lambda f, b: [f.set(x, y, b * 0.82) for y in range(f.H) for x in range(y % 2, f.W, 2)]), bevel=0.3)
    m.box('body', 4, 2, 4, -9, 11, -4, sty('#e8e8f0'), bevel=0.3)
    m.box('body', 3.4, 1, 3.4, -9, 12.2, -4, sty('#c8304a', paint=dots('#7a1a3a', 3)), bevel=0.3)
    for x in (6, 11):
        m.box('body', 1.6, 2.4, 1.6, x, 11.2, -4.5, sty('#d8e8f8'), bevel=0.2)
    return m


def ev_pie():
    m = M('ev_pie', res=3, seed=32)
    m.box('body', 12, 1, 12, 0, 0.5, 0, sty('#e8e8f0'), bevel=0.3)
    m.box('body', 10.5, 3, 10.5, 0, 2.5, 0, sty('#d89a4a', outline=0.7), bevel=0.3)
    lattice = lambda f, b: [f.rect(x, 0, 1, f.H, C('#f0c87a')) for x in range(1, f.W, 4)] + [f.rect(0, y, f.W, 1, C('#f0c87a')) for y in range(1, f.H, 4)] if f.name == 'top' else None
    m.box('body', 9.5, 1, 9.5, 0, 4.2, 0, sty('#b8402a', paint=lattice), bevel=0.2)
    return m


def ev_gourds():
    m = M('ev_gourds', seed=33)
    wick = sty('#c8964a', paint=lambda f, b: [f.rect(0, y, f.W, 1, b * 0.78) for y in range(1, f.H, 3)])
    m.box('body', 14, 6, 10, 0, 3, 0, wick, bevel=0.2)
    for x, z, c, s in ((-4, -1, '#ef8a1f', 5), (1, 0, '#f0d03a', 4), (5, -1, '#6aa03a', 3.6), (-1, 3, '#e8e0c8', 3.4), (3.5, 3, '#d8502a', 3)):
        m.box('body', s, s * 0.85, s, x, 6 + s * 0.4, z, sty(c, paint=lambda f, b: [f.rect(xx, 0, 1, f.H, b * 0.82) for xx in range(1, f.W, 3)]), bevel=0.35)
    return m


def tok_pie():
    m = M('tok_pie', res=4, seed=34)
    m.box('body', 6, 2.6, 4, 0, 0, 0, sty('#e8b05a', outline=0.7), bevel=0.25)
    m.box('body', 6.2, 1, 4.2, 0, 1.6, 0, sty('#c8502a'), bevel=0.2)
    m.box('body', 2.4, 1.4, 2.4, 0, 2.8, 0, sty('#fbf6ec', noise=0.02), bevel=0.4)
    return m


def hat_pie():
    m = M('hat_pie', res=3, seed=35)
    m.box('body', 8.4, 0.8, 8.4, 0, 0.4, 0, sty('#e8e8f0'), bevel=0.3)
    m.box('body', 7.4, 2.4, 7.4, 0, 2, 0, sty('#d89a4a', outline=0.7), bevel=0.3)
    lattice = lambda f, b: [f.rect(x, 0, 1, f.H, C('#f0c87a')) for x in range(1, f.W, 3)] + [f.rect(0, y, f.W, 1, C('#f0c87a')) for y in range(1, f.H, 3)] if f.name == 'top' else None
    m.box('body', 6.6, 0.8, 6.6, 0, 3.4, 0, sty('#8a3a8a', paint=lattice), bevel=0.2)
    for x, h in ((-1.4, 2.4), (0.8, 3.2), (2.4, 2)):
        m.box('glow', 0.9, h, 0.9, x, 4 + h / 2, 0.4, sty('#ffffff', noise=0.02), bevel=0.4)
    return m


def sh_gobbler():
    """A round little feast bird with a fan of tail feathers (original design)."""
    m = M('sh_gobbler', res=4, seed=36)
    m.box('body', 3.6, 3.4, 3.4, 0, 2, 0, sty('#8a5a3a', mottle=True, paint=lambda f, b: strokes(f, 14, 0.82, 2)), bevel=0.35)
    m.box('head', 2.2, 2.2, 2.2, 0, 4.6, -1, sty('#c8a088', paint=cute_face('#1a1218', None, mouth=False)), bevel=0.35)
    m.box('head', 0.9, 0.6, 1, 0, 4.3, -2.4, sty('#f0b83a'))
    m.box('head', 0.5, 1.2, 0.5, 0.2, 3.6, -2.3, sty('#d8303a'))
    for i, c in enumerate(('#d8502a', '#f0a03a', '#a8622a', '#f0c84a', '#d8502a')):
        a = (i - 2) * 26
        m.box('tail', 1.6, 4.4, 0.6, (i - 2) * 1.05, 4 - abs(i - 2) * 0.5, 2.2, sty(c, noise=0.04), rot=(-10, 0, -a), bevel=0.3)
    for sx in (-1, 1):
        m.box('body', 0.6, 1, 0.6, sx * 0.9, 0.3, 0, sty('#f0b83a'))
    m.pivot('tail', 0, 2.5, 2)
    m.pivot('head', 0, 3.5, -0.8)
    return m


# ============================================================ Frostfall Holidays

def ev_pine():
    m = M('ev_pine', res=2, atlas=1024, seed=41)
    needles = lambda f, b: (strokes(f, f.W * f.H // 3, 0.8, 2), [f.rect(f.r.randrange(f.W), 0, 2, 1, C('#f4f8ff')) for _ in range(max(1, f.W // 3))] if f.name in ('front', 'back', 'left', 'right') else None)
    m.box('body', 4, 6, 4, 0, 3, 0, sty('#6a4422'))
    m.box('body', 9, 2, 9, 0, 1, 0, sty('#c8302a', paint=ribbon('#ffd23f')))
    for i, (w, h) in enumerate(((24, 8), (19, 7), (14, 7), (9, 6), (5, 5))):
        y = 7 + sum(hh for _, hh in ((24, 8), (19, 7), (14, 7), (9, 6), (5, 5))[:i]) * 0.72 + h / 2
        m.box('body', w, h, w, 0, y, 0, sty('#2a7a42', paint=needles, outline=0.7), bevel=0.15)
    # Glowing baubles and a star.
    cols = ['#ff4b5a', '#ffd23f', '#5ac8ff', '#ff7ad9', '#7aff8a']
    k = 0
    for y, r in ((10, 12.2), (15.5, 9.8), (20.5, 7.3), (25, 4.8)):
        for sx, sz in ((1, -1), (-1, -1), (1, 1), (-1, 1), (0, -1.15), (1.15, 0)):
            m.box('glow', 1.8, 1.8, 1.8, sx * r * 0.8, y + (k % 2) * 1.2, sz * r * 0.8, sty(cols[k % 5], noise=0.02), bevel=0.4)
            k += 1
    m.box('glow', 3.4, 3.4, 1.2, 0, 32.4, 0, sty('#ffe05a', noise=0.02), rot=(0, 0, 45), bevel=0.2)
    m.box('glow', 2.4, 2.4, 1.3, 0, 32.4, 0, sty('#fff4b0', noise=0.02), bevel=0.2)
    return m


def ev_present():
    m = M('ev_present', res=3, seed=42)
    m.box('body', 10, 8, 10, 0, 4, 0, sty('#3a8ae8', paint=chain(ribbon('#ffd23f', 2), dots('#ffffff', 10))), bevel=0.12)
    m.box('body', 10.8, 2, 10.8, 0, 8.6, 0, sty('#2a6ac8', paint=ribbon('#ffd23f', 2)), bevel=0.12)
    for sx in (-1, 1):
        m.box('body', 3.2, 2.4, 1.4, sx * 1.8, 10.6, 0, sty('#ffd23f', noise=0.02), rot=(0, 0, sx * -25), bevel=0.3)
    m.box('body', 6, 5, 6, 8, 2.5, 3, sty('#e8323a', paint=ribbon('#f4f4f4', 1)), bevel=0.12)
    m.box('body', 5, 4, 5, -7.5, 2, 4, sty('#4ab84a', paint=ribbon('#e8323a', 1)), bevel=0.12)
    return m


def ev_snowman():
    m = M('ev_snowman', res=3, seed=43)
    snow = sty('#f4f8ff', noise=0.04, outline=0.82)
    m.box('body', 12, 10, 12, 0, 5, 0, snow, bevel=0.35)
    m.box('body', 9, 8, 9, 0, 13.5, 0, chain_s(snow, on('front')(lambda f, b: [f.rect(f.W // 2 - 1, y, 2, 2, C('#2a2a34')) for y in (2, 5)])), bevel=0.35)
    face = lambda f, b: (f.rect(2, 2, 2, 2, C('#1a1a22')), f.rect(f.W - 4, 2, 2, 2, C('#1a1a22')), [f.set(x, f.H - 3 + (1 if x in (2, f.W - 3) else 0) - 1, C('#1a1a22')) for x in range(2, f.W - 2, 1)]) if f.name == 'front' else None
    m.box('head', 7, 7, 7, 0, 21, 0, chain_s(snow, face), bevel=0.3)
    m.box('head', 1.4, 1.4, 4, 0, 20.6, -5, sty('#ff8a2a'), bevel=0.2)
    scarf = sty('#e8323a', pattern='bands', patC='#ffffff', patStep=3)
    m.box('body', 8.4, 1.8, 8.4, 0, 17.6, 0, scarf)
    m.box('body', 2.2, 5, 1.2, 2.2, 15.2, -4.6, scarf)
    m.box('head', 8, 1, 8, 0, 24.8, 0, sty('#2a2a34'))
    m.box('head', 5.4, 4, 5.4, 0, 27, 0, sty('#2a2a34'))
    m.box('head', 5.6, 1, 5.6, 0, 25.8, 0, sty('#3ab05a'))
    for sx in (-1, 1):
        m.box('body', 7, 1, 1, sx * 7.5, 14.5, 0, sty('#6a4422'), rot=(0, 0, sx * 25))
    return m


def tok_flake():
    m = M('tok_flake', res=4, seed=44)
    ice = sty('#bfeaff', noise=0.02, hl=1.3, outline=0.8)
    for a in (0, 60, 120):
        m.box('body', 1.4, 8, 1.2, 0, 0, 0, ice, rot=(0, 0, a), bevel=0.2)
    for a in (0, 60, 120, 180, 240, 300):
        import math
        r = 2.6
        x, y = math.sin(math.radians(a)) * r, math.cos(math.radians(a)) * r
        m.box('body', 2.4, 1, 1.1, x, y, 0, sty('#e8f8ff', noise=0.02), rot=(0, 0, -a), bevel=0.2)
    m.box('body', 2.2, 2.2, 1.6, 0, 0, 0, sty('#ffffff', noise=0.02), rot=(0, 0, 45), bevel=0.3)
    return m


def hat_frost():
    m = M('hat_frost', res=3, seed=45)
    ice = sty('#9ae0ff', noise=0.03, hl=1.35, outline=0.75)
    m.box('body', 8, 1.6, 8, 0, 0.8, 0, sty('#d8f4ff', noise=0.02))
    import math
    for i in range(8):
        a = i * 45
        x, z = math.sin(math.radians(a)) * 3.5, math.cos(math.radians(a)) * 3.5
        h = 4.4 if i % 2 == 0 else 2.8
        m.box('glow' if i % 2 == 0 else 'body', 1.4, h, 1.4, x, 1.6 + h / 2, z, ice, rot=(0, a, 0), bevel=0.25)
    m.box('glow', 1.8, 1.8, 1, 0, 2.6, -4.1, sty('#ffffff', noise=0.02), rot=(0, 0, 45), bevel=0.3)
    return m


def sh_snowpal():
    m = M('sh_snowpal', res=4, seed=46)
    snow = sty('#f4f8ff', noise=0.03, outline=0.85)
    m.box('body', 3.6, 3, 3.6, 0, 1.5, 0, snow, bevel=0.4)
    m.box('head', 2.8, 2.6, 2.8, 0, 4.2, 0, chain_s(snow, cute_face('#1a1a22', '#ffaab8', mouth=False)), bevel=0.4)
    m.box('head', 0.6, 0.6, 1.4, 0, 4, -1.9, sty('#ff8a2a'))
    m.box('body', 3, 0.8, 3, 0, 3, 0, sty('#3ab05a', pattern='bands', patC='#ffffff', patStep=2))
    m.box('head', 3.2, 0.5, 3.2, 0, 5.6, 0, sty('#e8323a'))
    m.box('head', 2.2, 1.6, 2.2, 0, 6.6, 0, sty('#e8323a'))
    m.box('head', 0.9, 0.9, 0.9, 0, 7.8, 0, sty('#ffffff'), bevel=0.4)
    m.pivot('head', 0, 3, 0)
    return m


# ============================================================ Summer Splash

def ev_umbrella():
    m = M('ev_umbrella', res=2, atlas=1024, seed=51)
    m.box('body', 1.2, 30, 1.2, 0, 15, 0, sty('#f4f4f4'))
    stripes = lambda f, b: [f.rect(x, 0, 3, f.H, C('#ffffff')) for x in range(0, f.W, 6)]
    m.box('body', 26, 1.4, 26, 0, 28.5, 0, sty('#ff5a5a', paint=stripes), bevel=0.2)
    m.box('body', 18, 1.4, 18, 0, 30, 0, sty('#ff5a5a', paint=stripes), bevel=0.2)
    m.box('body', 10, 1.4, 10, 0, 31.4, 0, sty('#ff5a5a', paint=stripes), bevel=0.2)
    m.box('body', 2, 1.6, 2, 0, 32.6, 0, sty('#ffd23f'))
    # A striped towel and a cool box underneath.
    m.box('body', 9, 0.4, 16, 6, 0.2, 2, sty('#3ab0ff', paint=lambda f, b: [f.rect(0, y, f.W, 2, C('#ffd23f')) for y in range(0, f.H, 5)]), bevel=0.05)
    m.box('body', 6, 4.4, 4, -6, 2.2, -3, sty('#3a8ae8', paint=on('front', 'back', 'left', 'right')(lambda f, b: f.rect(0, 0, f.W, 2, C('#f4f4f4')))), bevel=0.2)
    return m


def ev_beachball():
    m = M('ev_beachball', res=3, seed=52)
    segs = lambda f, b: [f.rect(x, 0, max(1, f.W // 6), f.H, C(c)) for x, c in zip(range(0, f.W, max(1, f.W // 3)), ('#ff4b5a', '#ffd23f', '#3a8ae8'))]
    m.box('body', 8, 8, 8, 0, 4, 0, sty('#ffffff', paint=segs, noise=0.02), bevel=0.45)
    return m


def ev_palm():
    m = M('ev_palm', res=2, atlas=1024, seed=53)
    trunk = sty('#a8784a', paint=lambda f, b: [f.rect(0, y, f.W, 1, b * 0.72) for y in range(0, f.H, 3)])
    x = 0
    for i in range(6):
        x = i * 0.9
        m.box('body', 3.4 - i * 0.2, 6, 3.4 - i * 0.2, x, 3 + i * 5.4, 0, trunk, rot=(0, 0, -6 - i * 2))
    top = 33
    frond = sty('#3aa84a', paint=lambda f, b: [f.rect(xx, 0, 1, f.H, b * 0.75) for xx in range(1, f.W, 3)], outline=0.7)
    import math
    for a in range(0, 360, 60):
        dx, dz = math.cos(math.radians(a)), math.sin(math.radians(a))
        m.box('body', 13, 1, 3.6, x + dx * 6, top - 1, dz * 6, frond, rot=(0, -a, -18), bevel=0.2)
    for i, (cx, cz) in enumerate(((1, 1), (-1, 0.5), (0.3, -1.2))):
        m.box('body', 2.4, 2.4, 2.4, x + cx * 1.2, top - 2.6, cz * 1.2, sty('#6a4a2a'), bevel=0.4)
    return m


def ev_sandcastle():
    m = M('ev_sandcastle', res=2, seed=54)
    sand = sty('#f0d890', mottle=True, paint=lambda f, b: speckle(f, 8, '#d8b870'))
    m.box('body', 16, 5, 12, 0, 2.5, 0, sand, bevel=0.15)
    for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        m.box('body', 4.4, 9, 4.4, sx * 6, 4.5, sz * 4, sand, bevel=0.15)
        for k in (-1, 1):
            m.box('body', 1.4, 1.4, 1.4, sx * 6 + k * 1.4, 9.6, sz * 4, sand)
    m.box('body', 6, 9, 5, 0, 7, 0, sand, bevel=0.15)
    m.box('body', 2.6, 3.4, 1, 0, 3.2, -6.1, sty('#8a6a3a'))
    m.box('body', 0.4, 5, 0.4, 0, 14, 0, sty('#6a4a2a'))
    m.box('body', 3, 2, 0.3, 1.5, 15.4, 0, sty('#ff4b5a', noise=0.02))
    m.box('body', 2, 2.6, 2, 9.5, 1.3, 5, sty('#ff7ad9', paint=on('front', 'left', 'right', 'back')(lambda f, b: f.rect(0, 0, f.W, 1, C('#ffd23f')))))
    return m


def tok_shell():
    m = M('tok_shell', res=4, seed=55)
    ribs = lambda f, b: [f.rect(x, 0, 1, f.H, b * 0.8) for x in range(1, f.W, 2)]
    m.box('body', 6, 1.6, 5, 0, 0, 0, sty('#ffb8a0', paint=ribs, noise=0.02), bevel=0.4)
    m.box('body', 5, 1.8, 3, 0, 1, 0.4, sty('#ffc8b4', paint=ribs, noise=0.02), bevel=0.4)
    m.box('body', 2, 1, 1.4, 0, 0, 2.8, sty('#f8a088'), bevel=0.3)
    return m


def hat_sunhat():
    m = M('hat_sunhat', res=3, seed=56)
    straw = sty('#f0d07a', paint=lambda f, b: [f.set(x, y, b * 0.85) for y in range(f.H) for x in range(y % 2, f.W, 2)], outline=0.75)
    m.box('body', 14, 0.8, 14, 0, 0.6, 0, straw, bevel=0.2)
    m.box('body', 7.6, 3.4, 7.6, 0, 2.4, 0, straw, bevel=0.3)
    m.box('body', 7.8, 1.2, 7.8, 0, 1.6, 0, sty('#3ab0ff', noise=0.02))
    for x, z, c in ((-3.6, -2.6, '#ff5a8a'), (-4, -0.6, '#ffd23f')):
        m.box('body', 1.8, 1.8, 1.2, x, 2, z, sty(c, noise=0.02), rot=(0, 0, 45), bevel=0.3)
    return m


def sh_crab():
    m = M('sh_crab', res=4, seed=57)
    shell = sty('#ff5a3a', paint=cute_face('#1a1218', None, mouth=False), outline=0.7)
    m.box('body', 4.4, 2.2, 3.4, 0, 1.6, 0, shell, bevel=0.35)
    for sx in (-1, 1):
        m.box('body', 0.6, 1.4, 0.6, sx * 0.9, 3.2, -1, sty('#ff7a5a'))
        m.box('body', 0.9, 0.9, 0.9, sx * 0.9, 4, -1, sty('#ffffff', paint=lambda f, b: f.rect(0, f.H // 2, f.W, f.H - f.H // 2, C('#1a1218'))))
        m.box('wingL' if sx > 0 else 'wingR', 1.6, 1.6, 1.4, sx * 3, 2.4, -1, sty('#ff4a2a'), bevel=0.3)
        for z in (-0.6, 0.6):
            m.box('body', 1.4, 0.5, 0.5, sx * 2.6, 0.5, z, sty('#e84a2a'), rot=(0, 0, sx * 30))
    m.pivot('wingL', 2.2, 2, -1)
    m.pivot('wingR', -2.2, 2, -1)
    return m


# ============================================================ Spring Bloom

def ev_flowerbed():
    m = M('ev_flowerbed', res=2, seed=61)
    m.box('body', 16, 4, 8, 0, 2, 0, sty('#a8623a', paint=lambda f, b: [f.rect(0, y, f.W, 1, b * 0.8) for y in range(1, f.H, 3)]))
    m.box('body', 15, 1, 7, 0, 4.2, 0, sty('#5a3a22', mottle=True))
    cols = ['#ff5a8a', '#ffd23f', '#b06bff', '#ffffff', '#ff8a3a', '#5ac8ff']
    for i, x in enumerate((-6, -3.5, -1, 1.5, 4, 6.5)):
        z = (i % 2) * 2.4 - 1.2
        h = 4 + (i % 3)
        m.box('body', 0.6, h, 0.6, x, 4.5 + h / 2, z, sty('#3a8a2a'))
        m.box('body', 2.6, 2.6, 2.6, x, 5 + h, z, sty(cols[i], paint=lambda f, b: f.rect(f.W // 2 - 1, f.H // 2 - 1, 2, 2, C('#ffd23f'))), bevel=0.3)
        m.box('body', 1.6, 0.6, 1, x + 0.9, 6 + h / 3, z, sty('#5ab83a'), rot=(0, 0, 30))
    return m


def ev_birdhouse():
    m = M('ev_birdhouse', res=3, seed=62)
    m.box('body', 1.6, 16, 1.6, 0, 8, 0, sty('#8a5a2a'))
    m.box('body', 7, 7, 7, 0, 19.5, 0, sty('#5ac8e8', paint=on('front')(lambda f, b: (f.rect(f.W // 2 - 2, f.H // 2 - 2, 4, 4, C('#2a1a12')), f.rect(f.W // 2 - 1, f.H - 3, 2, 1, C('#8a5a2a'))))), bevel=0.1)
    for sx in (-1, 1):
        m.box('body', 5.6, 0.8, 8.6, sx * 2.3, 24.6, 0, sty('#e8423a', paint=lambda f, b: [f.rect(0, y, f.W, 1, b * 0.8) for y in range(1, f.H, 3)]), rot=(0, 0, sx * -35))
    m.box('body', 1, 1, 2.4, 0, 18, -4.4, sty('#8a5a2a'))
    return m


def ev_eggbasket():
    m = M('ev_eggbasket', res=3, seed=63)
    wick = sty('#c8964a', paint=lambda f, b: [f.set(x, y, b * 0.8) for y in range(f.H) for x in range((y // 2) % 2, f.W, 2)])
    m.box('body', 12, 5, 9, 0, 2.5, 0, wick, bevel=0.2)
    m.box('body', 11, 1, 8, 0, 5, 0, sty('#7ad84a', paint=lambda f, b: strokes(f, 30, 1.2, 2)))
    for x, z, c, p in ((-3.5, -1, '#ff9ac8', '#ffffff'), (0, 0.5, '#9ad8ff', '#ffd23f'), (3.4, -0.6, '#ffe06a', '#ff7a9a'), (-1.4, 2.4, '#c8a8ff', '#ffffff'), (2, 2.6, '#a8f0a0', '#5a8aff')):
        m.box('body', 2.8, 3.6, 2.8, x, 6.6, z, sty(c, paint=lambda f, b, p=p: [f.rect(0, y, f.W, 1, C(p)) for y in range(1, f.H, 3)], noise=0.02), bevel=0.45)
    m.box('body', 1, 9, 1, -5.5, 8, 0, wick, rot=(0, 0, -10))
    m.box('body', 1, 9, 1, 5.5, 8, 0, wick, rot=(0, 0, 10))
    m.box('body', 11, 1, 1, 0, 12.4, 0, wick)
    return m


def tok_petal():
    m = M('tok_petal', res=4, seed=64)
    import math
    for a in range(0, 360, 72):
        x, y = math.sin(math.radians(a)) * 2.1, math.cos(math.radians(a)) * 2.1
        m.box('body', 2.6, 2.6, 1, x, y, 0, sty('#ff8ac0', noise=0.02, hl=1.25), rot=(0, 0, -a), bevel=0.45)
    m.box('body', 2, 2, 1.6, 0, 0, 0, sty('#ffd23f', noise=0.02), bevel=0.4)
    return m


def hat_nest():
    m = M('hat_nest', res=3, seed=65)
    twig = sty('#8a5a2a', paint=lambda f, b: strokes(f, f.W * f.H // 2, 0.75, 2, vertical=False), outline=0.7)
    m.box('body', 8.4, 2.2, 8.4, 0, 1.1, 0, twig, bevel=0.3)
    for sx in (-1, 1):
        m.box('body', 1.4, 1.6, 8, sx * 3.6, 2.6, 0, twig, bevel=0.3)
        m.box('body', 8, 1.6, 1.4, 0, 2.6, sx * 3.6, twig, bevel=0.3)
    for x, z in ((-1.2, 0.4), (1.2, -0.4), (0.2, 1.4)):
        m.box('body', 1.8, 2.2, 1.8, x, 3, z, sty('#9ad8ff', paint=dots('#5a8ab8', 3), noise=0.02), bevel=0.45)
    m.box('body', 2, 0.6, 1, 3.2, 3.6, -3.4, sty('#5ab83a'), rot=(0, 30, 20))
    return m


def sh_chirp():
    m = M('sh_chirp', res=4, seed=66)
    m.box('body', 3.2, 3.4, 3.2, 0, 1.9, 0, sty('#ffe04a', belly='#fff4b0', paint=cute_face('#1a1218', '#ff9a8a', mouth=False)), bevel=0.4)
    m.box('body', 1, 0.6, 1, 0, 2.4, -1.9, sty('#ff8a2a'))
    for sx in (-1, 1):
        m.box('wingL' if sx > 0 else 'wingR', 0.6, 1.8, 2, sx * 1.8, 2, 0.2, sty('#f0c83a'), bevel=0.3)
        m.box('body', 0.5, 0.6, 0.5, sx * 0.7, 0.2, 0, sty('#ff8a2a'))
    m.box('body', 1.6, 1.2, 0.6, 0, 3.9, 0.2, sty('#ff8ac0'), rot=(0, 0, 45))
    m.pivot('wingL', 1.6, 2.8, 0)
    m.pivot('wingR', -1.6, 2.8, 0)
    return m


# ============================================================ Hearts Week

def heart(m, part, x, y, z, s, c, d=1.4, bevel=0.3):
    """A blocky heart (two lobes on a turned square) facing -z."""
    st = sty(c, noise=0.02, hl=1.25)
    m.box(part, s * 1.1, s * 1.1, d, x, y - s * 0.15, z, st, rot=(0, 0, 45), bevel=bevel)
    for sx in (-1, 1):
        m.box(part, s * 0.8, s * 0.8, d, x + sx * s * 0.38, y + s * 0.32, z, st, bevel=bevel + 0.1)


def ev_heart_balloons():
    m = M('ev_heart_balloons', res=3, seed=71)
    m.box('body', 4, 2, 4, 0, 1, 0, sty('#e8e8f0'), bevel=0.3)
    for x, y, c in ((-3.5, 20, '#ff4b6b'), (3, 22, '#ff8ab8'), (0, 25, '#e8304a')):
        m.box('body', 0.3, y - 3, 0.3, x * 0.5, (y - 3) / 2 + 1, 0, sty('#f4f4f4'), rot=(0, 0, -x * 2.4))
        heart(m, 'body', x, y, 0, 5, c, d=3)
    return m


def ev_heart_box():
    m = M('ev_heart_box', res=3, seed=72)
    heart(m, 'body', 0, 5.6, 0, 8, '#e8304a', d=4, bevel=0.15)
    heart(m, 'body', 0, 6.6, -0.4, 8.6, '#ff5a7a', d=1.6, bevel=0.15)
    m.box('body', 1.6, 12, 4.6, 0, 6, 0, sty('#ffd23f'), bevel=0.1)
    for sx in (-1, 1):
        m.box('body', 2.6, 2, 1.4, sx * 1.6, 12.2, -1, sty('#ffd23f', noise=0.02), rot=(0, 0, sx * -25), bevel=0.3)
    return m


def ev_rosepot():
    m = M('ev_rosepot', res=3, seed=73)
    m.box('body', 7, 6, 7, 0, 3, 0, sty('#e8f0f8', paint=lambda f, b: f.rect(0, 1, f.W, 1, C('#ff8ab8'))), bevel=0.2)
    m.box('body', 6, 1, 6, 0, 6, 0, sty('#5a3a22'))
    for x, z, h in ((-1.4, -0.6, 8), (1.4, 0.4, 10), (0, 1.6, 6.5)):
        m.box('body', 0.6, h, 0.6, x, 6 + h / 2, z, sty('#3a8a2a'))
        m.box('body', 2.6, 2.4, 2.6, x, 6.6 + h, z, sty('#e8304a', paint=lambda f, b: [f.rect(1, y, f.W - 2, 1, b * 0.75) for y in range(1, f.H, 2)]), bevel=0.3)
        m.box('body', 2, 0.5, 1, x + 1, 6 + h * 0.5, z, sty('#5ab83a'), rot=(0, 0, 25))
    return m


def tok_heart():
    m = M('tok_heart', res=4, seed=74)
    heart(m, 'body', 0, 0, 0, 5, '#ff4b6b', d=2.4)
    return m


def hat_hearts():
    m = M('hat_hearts', res=4, seed=75)
    m.box('body', 8, 1.2, 1.4, 0, 0.4, 0, sty('#ff5a8a'), bevel=0.3)
    for sx in (-1, 1):
        m.box('body', 1.2, 1.2, 1.2, sx * 4.1, -0.4, 0, sty('#ff5a8a'), bevel=0.3)
        m.box('body', 0.4, 4.6, 0.4, sx * 1.6, 3, 0, sty('#2a2a34'), rot=(0, 0, sx * -12))
        heart(m, 'glow', sx * 2.2, 6.4, 0, 2.8, '#ff3a6a', d=1.2)
    return m


def sh_lovebug():
    m = M('sh_lovebug', res=4, seed=76)
    shell = sty('#e8304a', paint=dots('#1a1218', 3, 1), outline=0.7)
    m.box('body', 3.8, 2.4, 4.4, 0, 1.6, 0.4, shell, bevel=0.45)
    m.box('head', 2.4, 2, 1.8, 0, 1.6, -2.4, sty('#2a2234', paint=cute_face('#ffffff', '#ff8ab8', mouth=False)), bevel=0.35)
    for sx in (-1, 1):
        m.box('head', 0.3, 1.8, 0.3, sx * 0.6, 3.2, -2.6, sty('#2a2234'), rot=(-20, 0, sx * -15))
        heart(m, 'head', sx * 0.85, 4.2, -2.9, 1, '#ff8ab8', d=0.5, bevel=0.2)
    m.pivot('head', 0, 1.4, -1.6)
    return m


MODELS = {k: v for k, v in dict(globals()).items() if callable(v) and k.split('_')[0] in ('ev', 'tok', 'hat', 'sh')}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
