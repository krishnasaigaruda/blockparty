# BlockParty pets, modeled in code. Run:
#   Blender -b --python tools/blender/pets.py -- [kind ...]
# Writes assets/models/<kind>.glb and preview PNGs.
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from lib import run  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'models')
PREV = '/tmp/bpt/models'

INK = '#1a1424'
PINK = '#ff9ec4'
WHITE = '#ffffff'


def legs4(m, color, sx, sz, h=3.4, r=1.15, paw=None, y0=0):
    for part, x, z in (('legFL', -sx, -sz), ('legFR', sx, -sz), ('legBL', -sx, sz), ('legBR', sx, sz)):
        m.cyl(part, r, h, x, y0 + h / 2, z, color, r2=r * 0.92, bevel=0.4)
        m.ball(part, r * 1.12, r * 0.7, r * 1.25, x, y0 + r * 0.5, z - r * 0.25, paw or color, seg=12)
        m.pivot(part, x, y0 + h, z)


def dog(m):
    fur, dark, cream = '#e0a564', '#8a5228', '#fbe2bd'
    m.box('body', 6.4, 5.4, 8.6, 0, 5.6, 0.4, fur, r=0.42)
    m.box('body', 6.5, 2.4, 4.5, 0, 7.9, 1.6, dark, r=0.45)            # saddle patch
    m.box('body', 4.2, 3.6, 2, 0, 5, -3.6, cream, r=0.45)              # chest
    m.torus('body', 2.55, 0.42, 0, 7.6, -3.6, '#e8323a', rot=(90, 0, 0))  # collar
    m.ball('body', 0.75, 0.75, 0.4, 0, 6.2, -6.1, '#ffd23f', metal=0.6, rough=0.3)  # tag
    legs4(m, fur, 2.1, 2.9, paw=cream)
    m.box('head', 6.6, 5.8, 6, 0, 10, -5.2, fur, r=0.45)
    m.box('head', 3.8, 2.6, 2.6, 0, 8.4, -8.6, cream, r=0.45)          # muzzle
    m.ball('head', 0.95, 0.75, 0.7, 0, 9.4, -9.9, INK, rough=0.2)      # nose
    m.box('head', 1.4, 0.5, 1.2, 0, 7.4, -9.2, '#ff6b8a', r=0.45)      # tongue
    m.eye('head', -1.6, 10.6, -8.2, 1.0)
    m.eye('head', 1.6, 10.6, -8.2, 1.0)
    for s in (-1, 1):
        m.box('head', 1.6, 4.4, 2.8, s * 3.6, 10.2, -4.8, dark, r=0.45, rot=(0, 0, s * 12))
        m.ball('head', 0.6, 0.4, 0.3, s * 2.4, 9.0, -8.3, '#ffb3c4')   # cheeks
    m.pivot('head', 0, 7.5, -3)
    m.cyl('tail', 0.75, 4.4, 0, 9.4, 6.0, fur, r2=0.45, rot=(-40, 0, 0))
    m.ball('tail', 0.7, 0.7, 0.7, 0, 11.0, 7.3, cream)
    m.pivot('tail', 0, 7.6, 4.4)


def cat(m):
    fur, stripe, light = '#9aa0ad', '#6c7180', '#e8e9ee'
    m.box('body', 5.4, 4.6, 8.4, 0, 5, 0.3, fur, r=0.45)
    for z in (-1.6, 0.6, 2.8):
        m.box('body', 4.2, 0.5, 1.0, 0, 7.25, z, stripe, r=0.45)
    m.box('body', 3.6, 3, 2, 0, 4.6, -3.4, light, r=0.45)
    legs4(m, fur, 1.8, 2.8, h=3.0, r=0.95, paw=light)
    m.box('head', 6.2, 5.2, 5.4, 0, 9.0, -4.8, fur, r=0.45)
    m.box('head', 3.2, 2, 1.4, 0, 7.6, -7.6, light, r=0.45)
    m.ball('head', 0.55, 0.42, 0.35, 0, 8.5, -8.25, '#ff8fb0')
    m.eye('head', -1.55, 9.5, -7.55, 1.15, iris='#62d64a')
    m.eye('head', 1.55, 9.5, -7.55, 1.15, iris='#62d64a')
    for s in (-1, 1):
        m.cyl('head', 1.5, 2.6, s * 2.0, 12.6, -4.6, fur, r2=0.15, seg=4, rot=(0, 45, s * -12))
        m.cyl('head', 0.85, 1.6, s * 2.0, 12.3, -5.15, '#ffb3cc', r2=0.1, seg=4, rot=(0, 45, s * -12))
        for k, dy in enumerate((-0.3, 0.3)):
            m.box('head', 1.8, 0.14, 0.14, s * 2.6, 7.8 + dy, -7.7, '#4a4f5c', r=0, rot=(0, 0, s * (10 - k * 20)))
        m.box('head', 0.9, 1.2, 0.5, s * 2.6, 11.0, -6.9, stripe, r=0.3)
    m.pivot('head', 0, 7, -3)
    pts = [(6.6, 4.6), (7.4, 5.8), (8.6, 6.7), (10.0, 7.1), (11.4, 6.9), (12.4, 6.3)]
    for i, (y, z) in enumerate(pts):
        m.ball('tail', 0.75, 0.75, 0.75, 0, y, z, stripe if i % 2 else fur, seg=12)
    m.pivot('tail', 0, 6.4, 4.2)


def bunny(m):
    fur, pink = '#f7f5fb', '#ffa8c8'
    m.ball('body', 3.4, 3.2, 3.8, 0, 3.4, 0.6, fur)
    m.ball('body', 1.9, 1.6, 1.9, 0, 2.2, -2.4, '#ffffff')
    for s in (-1, 1):
        m.ball('body', 1.2, 0.8, 2.0, s * 2.0, 0.8, -1.2, fur)          # feet
        m.ball('body', 0.5, 0.35, 0.3, s * 2.0, 0.7, -3.1, pink)       # toe beans
    m.ball('head', 3.2, 2.9, 3.0, 0, 7.4, -2.5, fur)
    m.eye('head', -1.35, 7.9, -5.1, 1.0, iris='#c0507a')
    m.eye('head', 1.35, 7.9, -5.1, 1.0, iris='#c0507a')
    m.ball('head', 0.55, 0.4, 0.35, 0, 6.9, -5.45, pink)
    m.box('head', 1.0, 0.9, 0.3, 0, 6.0, -5.25, WHITE, r=0.3)           # teeth
    for s in (-1, 1):
        m.ball('head', 0.65, 0.45, 0.3, s * 2.1, 6.6, -4.9, '#ffc4d8')
        m.ball('head', 0.95, 3.1, 0.6, s * 1.2, 11.4, -1.6, fur, rot=(-10, 0, s * 10))
        m.ball('head', 0.55, 2.4, 0.3, s * 1.2, 11.4, -2.05, pink, rot=(-10, 0, s * 10))
    m.pivot('head', 0, 5, -1.5)
    m.ball('tail', 1.25, 1.25, 1.25, 0, 3.6, 4.4, WHITE)
    m.pivot('tail', 0, 3.6, 3.8)


def chick(m):
    yel, org = '#ffe15a', '#ff8a2a'
    m.ball('body', 3.3, 3.0, 3.4, 0, 3.6, 0.2, yel)
    m.ball('body', 2.3, 2.0, 1.5, 0, 3.2, -2.1, '#fff1a8')
    for s in (-1, 1):
        m.cyl('body', 0.3, 1.2, s * 1.2, 0.6, 0, org)
        for a in (-30, 0, 30):
            m.box('body', 0.4, 0.3, 1.4, s * 1.2 + a / 60, 0.15, -0.6, org, r=0.4, rot=(0, a, 0))
    m.ball('head', 2.7, 2.5, 2.6, 0, 7.4, -0.8, yel)
    m.cyl('head', 0.9, 1.3, 0, 7.0, -3.6, org, r2=0.05, rot=(-90, 0, 0), seg=8)
    m.eye('head', -1.1, 7.9, -2.95, 0.75)
    m.eye('head', 1.1, 7.9, -2.95, 0.75)
    for s in (-1, 1):
        m.ball('head', 0.5, 0.35, 0.25, s * 1.7, 7.0, -2.6, '#ffaab8')
    for a in (-25, 0, 25):
        m.ball('head', 0.35, 1.2, 0.35, a / 25 * 0.5, 10.2, -0.6, yel, rot=(0, 0, -a))
    m.pivot('head', 0, 5.6, -0.5)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.ball(part, 0.7, 2.0, 2.2, s * 3.2, 4.0, 0.3, '#ffd23a', rot=(0, 0, s * 20))
        m.pivot(part, s * 2.6, 4.8, 0.3)


def pig(m):
    pink, dark = '#ffa8bc', '#f07894'
    m.box('body', 6.6, 5.6, 8.6, 0, 5.2, 0.2, pink, r=0.45)
    legs4(m, pink, 2.2, 2.8, h=2.8, r=1.2, paw='#c25a74')
    m.box('head', 6.0, 5.4, 5.0, 0, 8.4, -5.2, pink, r=0.45)
    m.cyl('head', 1.7, 1.3, 0, 7.6, -8.2, dark, rot=(90, 0, 0), bevel=0.4, seg=16)
    for s in (-1, 1):
        m.ball('head', 0.35, 0.55, 0.2, s * 0.65, 7.6, -8.9, '#a04060')
        m.eye('head', s * 1.75, 9.5, -7.7, 0.9)
        m.cyl('head', 1.2, 1.9, s * 2.2, 11.3, -4.6, pink, r2=0.15, seg=4, rot=(25, 45, s * -20))
        m.ball('head', 0.6, 0.4, 0.3, s * 2.4, 8.0, -7.6, '#ff7aa0')
    m.pivot('head', 0, 6.5, -3)
    for i, (y, z) in enumerate([(6.8, 4.6), (7.6, 5.0), (7.8, 5.8), (7.1, 6.0)]):
        m.ball('tail', 0.45, 0.45, 0.45, 0, y, z, dark, seg=10)
    m.pivot('tail', 0, 6.6, 4.4)


def frog(m):
    g, belly = '#5fd23c', '#d8f5a0'
    m.ball('body', 3.8, 2.4, 3.6, 0, 2.7, 0.3, g)
    m.ball('body', 2.8, 1.5, 2.0, 0, 2.2, -1.9, belly)
    for s in (-1, 1):
        m.ball('body', 1.6, 1.1, 2.6, s * 3.3, 1.2, 1.3, '#4aae32')
        m.ball('body', 0.9, 0.35, 1.3, s * 3.3, 0.3, -1.0, '#4aae32')
        m.ball('body', 0.9, 0.5, 1.0, s * 2.1, 0.6, -2.4, '#4aae32')
    m.box('body', 4.6, 0.35, 0.4, 0, 2.7, -3.25, '#2e7a1d', r=0.4, rot=(0, 0, 0))
    for s in (-1, 1):
        m.ball('body', 1.6, 1.6, 1.6, s * 1.9, 4.8, -1.4, g)
        m.eye('body', s * 1.9, 5.0, -2.8, 0.95, sclera=True)
        m.ball('body', 0.6, 0.4, 0.3, s * 2.9, 2.9, -2.6, '#ff9ab8')
    for x, z in ((-1, 1), (1.4, 0.2), (0.2, 2.0)):
        m.ball('body', 0.5, 0.25, 0.5, x, 4.9, z, '#3e9a28')


def fox(m):
    org, white, black = '#ff8a2a', '#fff6ec', '#2a1e1a'
    m.box('body', 5.2, 4.6, 8.4, 0, 5.2, 0.4, org, r=0.45)
    m.box('body', 3.4, 3.4, 2.2, 0, 4.8, -3.4, white, r=0.45)
    legs4(m, black, 1.8, 2.9, h=3.1, r=0.9)
    m.box('head', 5.6, 4.6, 4.8, 0, 8.8, -5.0, org, r=0.45)
    m.box('head', 2.8, 2.0, 2.8, 0, 7.8, -8.0, white, r=0.45)
    m.ball('head', 0.6, 0.5, 0.45, 0, 8.6, -9.4, black)
    for s in (-1, 1):
        m.box('head', 2.2, 1.6, 1.2, s * 2.4, 7.8, -6.6, white, r=0.45)
        m.eye('head', s * 1.4, 9.5, -7.35, 0.85, iris='#ffb21a')
        m.cyl('head', 1.25, 2.8, s * 1.9, 12.0, -4.6, org, r2=0.1, seg=4, rot=(0, 45, s * -10))
        m.cyl('head', 0.5, 1.1, s * 2.12, 13.2, -4.6, black, r2=0.05, seg=4, rot=(0, 45, s * -10))
        m.cyl('head', 0.7, 1.6, s * 1.9, 11.8, -5.1, '#ffd8c0', r2=0.05, seg=4, rot=(0, 45, s * -10))
    m.pivot('head', 0, 7, -3)
    m.ball('tail', 2.1, 2.1, 3.6, 0, 6.8, 6.4, org, rot=(-30, 0, 0))
    m.ball('tail', 1.5, 1.5, 1.6, 0, 8.4, 9.2, white)
    m.pivot('tail', 0, 6.2, 4.2)


def panda(m):
    w, b = '#f7f7fa', '#26222c'
    m.ball('body', 4.0, 4.0, 4.4, 0, 5.4, 0.6, w)
    m.box('body', 7.0, 2.8, 4.2, 0, 6.6, -0.6, b, r=0.5)
    for part, x, z in (('legFL', -2.4, -2.4), ('legFR', 2.4, -2.4), ('legBL', -2.4, 3.0), ('legBR', 2.4, 3.0)):
        m.cyl(part, 1.4, 3.6, x, 1.8, z, b, r2=1.3, bevel=0.45)
        m.ball(part, 0.55, 0.45, 0.3, x, 0.9, z - 1.35, '#ffb3c4')
        m.pivot(part, x, 3.6, z)
    m.ball('head', 3.6, 3.2, 3.2, 0, 10.2, -3.6, w)
    for s in (-1, 1):
        m.ball('head', 1.15, 1.45, 0.6, s * 1.45, 10.4, -6.3, b, rot=(0, 0, s * -25))
        m.eye('head', s * 1.45, 10.5, -6.75, 0.62)
        m.ball('head', 1.2, 1.2, 0.8, s * 2.7, 13.0, -3.4, b)
        m.ball('head', 0.55, 0.35, 0.3, s * 2.4, 9.2, -6.3, '#ffb3c4')
    m.ball('head', 0.6, 0.45, 0.4, 0, 9.5, -6.75, b)
    m.box('head', 0.6, 0.25, 0.3, 0, 8.6, -6.6, b, r=0.3)
    m.cyl('legFR', 0.45, 8.0, 3.9, 4.6, -3.6, '#6ad84a', rot=(0, 0, -12), bevel=0.2)
    for y in (2.6, 4.8, 6.8):
        m.cyl('legFR', 0.52, 0.3, 3.9 - (y - 4.6) * 0.21, y, -3.6, '#3e9a2a', rot=(0, 0, -12))
    m.ball('legFR', 0.8, 0.4, 1.4, 3.2, 8.6, -3.6, '#7fdc5a', rot=(0, 0, 40))
    m.pivot('head', 0, 8, -2)


def penguin(m):
    b, w, o = '#23232e', '#f7f7fa', '#ff9a2a'
    m.ball('body', 3.2, 4.4, 3.0, 0, 4.6, 0.2, b)
    m.ball('body', 2.4, 3.4, 1.6, 0, 4.2, -1.6, w)
    for s in (-1, 1):
        m.ball('body', 1.0, 0.4, 1.6, s * 1.3, 0.35, -0.9, o)
    m.ball('head', 2.9, 2.7, 2.7, 0, 9.4, 0, b)
    m.ball('head', 2.2, 1.9, 1.4, 0, 9.0, -1.6, w)
    m.cyl('head', 0.75, 1.4, 0, 8.8, -3.0, o, r2=0.1, rot=(-90, 0, 0), seg=8)
    for s in (-1, 1):
        m.eye('head', s * 1.0, 9.7, -2.25, 0.6)
        m.ball('head', 0.5, 0.3, 0.25, s * 1.75, 8.6, -2.0, '#ff9ab8')
    m.pivot('head', 0, 7.6, 0)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.ball(part, 0.6, 3.0, 1.6, s * 3.3, 4.8, 0.2, b, rot=(0, 0, s * 15))
        m.pivot(part, s * 2.8, 7.0, 0.2)


def owl(m):
    br, lt, face = '#9a6a3a', '#d8b884', '#f4e4c4'
    m.ball('body', 3.2, 3.8, 3.0, 0, 4.0, 0.2, br)
    m.ball('body', 2.3, 2.8, 1.4, 0, 3.6, -1.9, lt)
    for x, y in ((-0.8, 4.5), (0.8, 3.8), (-0.6, 2.8), (0.9, 2.2), (0, 3.3)):
        m.cyl('body', 0.35, 0.3, x, y, -3.2, br, r2=0.01, seg=3, rot=(90, 0, 180))
    for s in (-1, 1):
        for a in (-20, 0, 20):
            m.box('body', 0.35, 0.3, 1.0, s * 1.0 + a / 40, 0.2, -1.2, '#ffb21a', r=0.4, rot=(0, a, 0))
    m.ball('head', 3.2, 2.8, 2.8, 0, 8.6, 0, br)
    for s in (-1, 1):
        m.ball('head', 1.5, 1.5, 0.7, s * 1.35, 8.8, -2.3, face)
        m.eye('head', s * 1.35, 8.8, -2.85, 0.95, iris='#ffc21a')
        m.cyl('head', 0.9, 2.0, s * 2.0, 11.4, 0, '#7a4a22', r2=0.1, seg=4, rot=(0, 45, s * -25))
    m.cyl('head', 0.5, 1.2, 0, 7.6, -2.9, '#ff9a2a', r2=0.02, rot=(160, 0, 0), seg=6)
    m.pivot('head', 0, 6.8, 0)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.ball(part, 0.7, 3.0, 2.2, s * 3.2, 4.2, 0.3, '#7a4a22', rot=(0, 0, s * 12))
        m.pivot(part, s * 2.7, 6.0, 0.3)


def turtle(m):
    shell, plate, skin = '#3e8a3a', '#6ab84a', '#9ae06a'
    m.ball('body', 4.4, 3.0, 4.8, 0, 3.2, 0.2, shell)
    m.cyl('body', 4.5, 0.9, 0, 1.9, 0.2, '#e8d08a', bevel=0.4, seg=20)
    import math as _m
    for x, z in ((0, 0.2), (-2.3, -1.6), (2.3, -1.6), (-2.3, 2.0), (2.3, 2.0), (0, -2.8), (0, 3.2)):
        q = max(0.05, 1 - (x / 4.4) ** 2 - ((z - 0.2) / 4.8) ** 2)
        h = 3.2 + 3.0 * _m.sqrt(q)
        m.ball('body', 1.35, 0.45, 1.35, x, h - 0.05, z, plate, seg=6, rot=(-(z - 0.2) * 7, 0, x * 7))
    legs4(m, skin, 2.9, 2.6, h=1.9, r=1.0)
    m.ball('head', 1.9, 1.7, 2.2, 0, 3.6, -5.5, skin)
    for s in (-1, 1):
        m.eye('head', s * 0.85, 4.1, -7.3, 0.6)
        m.ball('head', 0.4, 0.25, 0.2, s * 1.3, 3.2, -7.1, '#ff9ab8')
    m.box('head', 1.4, 0.2, 0.3, 0, 3.0, -7.55, '#2e6a1d', r=0.3)
    m.pivot('head', 0, 3.0, -4)
    m.cyl('tail', 0.5, 1.6, 0, 2.6, 5.4, skin, r2=0.1, rot=(-75, 0, 0))
    m.pivot('tail', 0, 2.6, 4.8)


def bee(m):
    y, b = '#ffd23a', '#2a2430'
    m.ball('body', 3.2, 3.0, 3.8, 0, 5.4, 0.4, y)
    for z, r in ((-0.6, 3.15), (1.6, 2.95)):
        m.cyl('body', r, 0.9, 0, 5.4, z, b, rot=(90, 0, 0), seg=20)
    m.cyl('body', 0.5, 1.6, 0, 5.2, 4.6, b, r2=0.02, rot=(-90, 0, 0), seg=8)
    m.ball('head', 2.6, 2.5, 2.4, 0, 6.2, -3.4, y)
    for s in (-1, 1):
        m.eye('head', s * 1.05, 6.6, -5.45, 0.8)
        m.ball('head', 0.5, 0.3, 0.25, s * 1.8, 5.6, -5.2, '#ffaa8a')
        m.cyl('head', 0.15, 2.6, s * 0.8, 9.3, -3.4, b, rot=(0, 0, s * -18))
        m.ball('head', 0.5, 0.5, 0.5, s * 1.2, 10.5, -3.4, b)
    m.box('head', 1.2, 0.25, 0.3, 0, 5.4, -5.6, '#7a3a2a', r=0.3)
    m.pivot('head', 0, 5.4, -2)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.ball(part, 2.4, 0.25, 1.6, s * 2.6, 8.6, 0.6, '#dff6ff', rot=(0, 20 * s, s * 25), alpha=0.75, rough=0.1)
        m.ball(part, 1.6, 0.22, 1.1, s * 2.2, 8.0, 2.1, '#dff6ff', rot=(0, -20 * s, s * 20), alpha=0.75, rough=0.1)
        m.pivot(part, s * 1.0, 8.0, 0.8)
    for s in (-1, 1):
        for z in (-0.8, 1.2):
            m.cyl('body', 0.18, 1.6, s * 1.3, 2.3, z, b)


def slime(m):
    g = '#62d83a'
    m.box('body', 9, 8.2, 9, 0, 4.2, 0, g, r=0.32, alpha=0.62, rough=0.08)
    m.box('body', 5.4, 5.0, 5.4, 0, 3.6, 0.2, '#3e9a22', r=0.4)
    for s in (-1, 1):
        m.ball('body', 1.25, 1.55, 0.5, s * 1.9, 5.4, -4.4, '#1a2a14', rough=0.1)
        m.ball('body', 0.45, 0.45, 0.25, s * 1.9 - 0.4, 6.0, -4.75, WHITE, emit=0.5)
        m.ball('body', 0.7, 0.4, 0.25, s * 3.0, 3.8, -4.45, '#ff9ab8')
    m.ball('body', 1.2, 0.7, 0.4, 0, 3.4, -4.45, '#1a2a14')
    m.ball('body', 0.6, 0.3, 0.3, 0, 3.15, -4.7, '#ff6b8a')
    m.ball('body', 1.4, 0.6, 0.5, -2.4, 8.3, -2.6, '#c8ff9a', emit=0.2)


def ghost(m):
    w = '#f2f5ff'
    m.ball('body', 3.6, 4.2, 3.4, 0, 7.4, 0, w, emit=0.25)
    m.cyl('body', 3.55, 3.2, 0, 4.6, 0, w, seg=20, emit=0.25)
    for i in range(7):
        import math as _m
        a = i / 7 * _m.tau
        m.ball('body', 1.25, 1.3, 1.25, _m.cos(a) * 2.6, 3.0, _m.sin(a) * 2.6, w, seg=12, emit=0.25)
    for s in (-1, 1):
        m.ball('body', 0.85, 1.35, 0.4, s * 1.35, 8.0, -3.15, INK, rough=0.1)
        m.ball('body', 0.3, 0.3, 0.2, s * 1.35 - 0.3, 8.6, -3.5, WHITE, emit=0.6)
        m.ball('body', 0.7, 0.4, 0.25, s * 2.4, 6.6, -2.9, '#ffb3d0')
    m.ball('body', 0.8, 0.9, 0.4, 0, 6.0, -3.2, INK)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.ball(part, 1.6, 0.9, 1.0, s * 4.0, 6.4, -0.4, w, rot=(0, 0, s * -30), emit=0.25)
        m.pivot(part, s * 3.0, 6.8, -0.4)


def axolotl(m):
    p, gill, belly = '#ffaad8', '#ff5a9a', '#ffd4ea'
    m.ball('body', 2.8, 2.0, 4.6, 0, 3.2, 0.6, p)
    m.ball('body', 2.0, 1.2, 3.4, 0, 2.4, 0.4, belly)
    for part, x, z in (('legFL', -2.4, -1.8), ('legFR', 2.4, -1.8), ('legBL', -2.4, 3.0), ('legBR', 2.4, 3.0)):
        m.cyl(part, 0.6, 2.0, x, 1.2, z, p, rot=(0, 0, 25 if x < 0 else -25))
        m.ball(part, 0.8, 0.35, 0.9, x * 1.25, 0.3, z, gill)
        m.pivot(part, x * 0.85, 2.4, z)
    m.ball('head', 3.6, 2.6, 2.8, 0, 4.4, -4.6, p)
    for s in (-1, 1):
        m.eye('head', s * 2.0, 5.0, -7.0, 0.62)
        m.ball('head', 0.6, 0.35, 0.25, s * 2.6, 3.8, -6.9, '#ff6aa8')
        for k, (dy, a) in enumerate(((1.6, 30), (0.4, 0), (-0.8, -30))):
            m.ball('head', 1.6, 0.45, 0.45, s * 4.2, 4.8 + dy, -4.4, gill, rot=(0, 0, s * a))
    m.box('head', 2.4, 0.25, 0.3, 0, 3.5, -7.3, '#c04a7a', r=0.3)
    m.pivot('head', 0, 3.6, -2.4)
    m.ball('tail', 1.1, 2.0, 4.0, 0, 3.6, 7.0, p)
    m.ball('tail', 0.35, 2.6, 3.6, 0, 3.8, 7.4, gill, alpha=0.9)
    m.pivot('tail', 0, 3.2, 4.4)


def robot(m):
    met, dk, cy = '#c3cbd8', '#5a6272', '#3fe0ff'
    m.box('body', 6.4, 6.0, 5.6, 0, 6.2, 0, met, r=0.3, metal=0.5, rough=0.35)
    m.box('body', 4.8, 4.2, 0.6, 0, 6.4, -2.9, '#20242e', r=0.35)
    for s in (-1, 1):
        m.ball('body', 0.9, 0.9, 0.4, s * 1.2, 6.9, -3.25, cy, emit=2.0)
    m.box('body', 2.0, 0.4, 0.3, 0, 5.4, -3.25, cy, r=0.4, emit=1.5)
    m.cyl('body', 2.2, 1.6, 0, 2.4, 0, dk, r2=1.4, seg=16, metal=0.4)
    m.cyl('body', 1.3, 0.8, 0, 1.2, 0, '#ff8a2a', r2=0.6, seg=12, emit=2.0)
    m.cyl('head', 0.25, 2.6, 0, 10.4, 0, dk, metal=0.5)
    m.ball('head', 0.85, 0.85, 0.85, 0, 12.0, 0, '#ff4b4b', emit=1.5)
    m.box('head', 3.2, 0.8, 0.6, 0, 9.4, 0, dk, r=0.4)
    m.pivot('head', 0, 9.2, 0)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.box(part, 1.2, 3.4, 2.0, s * 4.2, 6.0, 0, met, r=0.45, metal=0.5, rough=0.35)
        m.ball(part, 0.9, 0.9, 0.9, s * 4.2, 4.0, 0, dk, metal=0.5)
        m.pivot(part, s * 3.4, 7.4, 0)


def dragon(m):
    red, belly, horn, wing = '#e8423a', '#ffcf8a', '#fff1d6', '#ff7a4a'
    m.ball('body', 3.0, 2.8, 4.4, 0, 5.8, 0.4, red)
    m.ball('body', 2.2, 2.0, 3.2, 0, 5.0, -0.6, belly)
    for z in (-1.8, 0.4, 2.6):
        m.cyl('body', 0.7, 1.4, 0, 8.6 - abs(z) * 0.2, z, '#ffb21a', r2=0.05, seg=4)
    legs4(m, '#b8282a', 1.9, 2.6, h=3.0, r=0.9, paw=horn)
    m.ball('head', 2.6, 2.4, 2.8, 0, 9.2, -4.6, red)
    m.box('head', 3.2, 2.0, 2.8, 0, 8.4, -7.4, red, r=0.45)
    for s in (-1, 1):
        m.ball('head', 0.3, 0.3, 0.2, s * 0.8, 8.9, -8.85, '#7a1a1a')
        m.eye('head', s * 1.3, 9.7, -6.85, 0.75, iris='#ffd23a')
        m.cyl('head', 0.5, 2.4, s * 1.3, 11.8, -3.8, horn, r2=0.08, rot=(-30, 0, s * -20))
        m.box('head', 0.5, 0.7, 0.3, s * 1.1, 7.4, -8.6, WHITE, r=0.2)
    m.pivot('head', 0, 7.6, -3)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.ball(part, 0.6, 0.6, 0.6, s * 2.6, 8.9, -1.4, '#b8282a')
        for k, (dz, ln) in enumerate(((-1.4, 5.2), (0.6, 4.8), (2.4, 3.6))):
            m.ball(part, ln / 2, 0.3, 1.4, s * (2.4 + ln / 2), 8.8 - k * 0.7, dz, wing, rot=(0, s * (8 - k * 12), s * (-12 - k * 8)))
        m.pivot(part, s * 2.0, 8.4, 0)
    for i, (y, z, r) in enumerate([(6.0, 5.0, 1.3), (5.6, 6.8, 1.0), (5.4, 8.4, 0.75)]):
        m.ball('tail', r, r, 1.3, 0, y, z, red)
    m.cyl('tail', 0.9, 1.4, 0, 5.4, 9.8, '#ffb21a', r2=0.05, seg=4, rot=(-90, 0, 0))
    m.pivot('tail', 0, 6.0, 4.0)


def unicorn(m):
    w, gold = '#fbf9ff', '#ffcf3a'
    mane = ['#ff7ad9', '#b06bff', '#3fb8ff', '#5bd23c', '#ffd23f']
    m.box('body', 6.0, 5.6, 9.6, 0, 8.6, 0.2, w, r=0.45)
    for part, x, z in (('legFL', -2.0, -3.2), ('legFR', 2.0, -3.2), ('legBL', -2.0, 3.4), ('legBR', 2.0, 3.4)):
        m.cyl(part, 1.0, 6.2, x, 3.1, z, w, r2=0.9, bevel=0.3)
        m.cyl(part, 1.1, 1.0, x, 0.5, z, gold, metal=0.5, rough=0.3)
        m.pivot(part, x, 6.2, z)
    m.box('head', 3.8, 4.4, 4.4, 0, 12.8, -5.6, w, r=0.45)
    m.box('head', 3.2, 2.8, 3.4, 0, 11.6, -8.6, w, r=0.45)
    m.cyl('head', 0.75, 5.0, 0, 17.4, -6.8, gold, r2=0.05, rot=(-20, 0, 0), metal=0.4, rough=0.3)
    for k in range(4):
        m.torus('head', 0.6 - k * 0.12, 0.12, 0, 15.6 + k * 1.0, -6.2 - k * 0.35, '#fff3a0', rot=(70, 0, 0))
    for s in (-1, 1):
        m.eye('head', s * 1.85, 13.2, -7.4, 0.75, iris='#7a4ac0')
        m.ball('head', 0.3, 0.3, 0.2, s * 0.7, 11.6, -10.3, '#e8a0c0')
        m.cyl('head', 0.6, 1.6, s * 1.2, 15.6, -4.4, w, r2=0.1, seg=4)
        m.ball('head', 0.6, 0.35, 0.25, s * 1.9, 11.8, -8.0, '#ffb3d8')
    for i, c in enumerate(mane):
        m.ball('head', 0.9, 1.4, 1.0, 0, 15.2 - i * 1.4, -3.6 + i * 0.6, c)
    m.pivot('head', 0, 10, -3.2)
    for i, c in enumerate(mane):
        m.ball('tail', 0.85, 1.6, 0.9, (i % 2 - 0.5) * 0.6, 9.4 - i * 1.3, 5.6 + i * 0.35, c)
    m.pivot('tail', 0, 10, 5.0)


def phoenix(m):
    o, r, y = '#ff8a2a', '#ff4b2a', '#ffd23a'
    m.ball('body', 2.4, 2.6, 3.4, 0, 6.0, 0.2, o, emit=0.35)
    m.ball('body', 1.7, 1.9, 2.0, 0, 5.6, -1.4, y, emit=0.4)
    m.ball('head', 2.2, 2.0, 2.1, 0, 9.0, -2.4, o, emit=0.35)
    m.cyl('head', 0.6, 1.4, 0, 8.7, -4.6, y, r2=0.05, rot=(-100, 0, 0), seg=8)
    for s in (-1, 1):
        m.eye('head', s * 0.95, 9.4, -4.0, 0.6)
    for k, a in enumerate((-30, 0, 30)):
        m.ball('head', 0.4, 1.6, 0.5, a / 30 * 0.5, 11.6, -2.2 + k * 0.1, [r, y, r][k], rot=(-25, 0, -a), emit=0.6)
    m.pivot('head', 0, 7.6, -1.6)
    for part, s in (('wingL', -1), ('wingR', 1)):
        for k, (c, ln) in enumerate(((r, 5.6), (o, 5.0), (y, 4.0))):
            m.ball(part, ln / 2, 0.35, 1.1, s * (2.2 + ln / 2), 7.2 - k * 0.6, -0.6 + k * 1.1, c, rot=(0, 0, s * (-10 - k * 10)), emit=0.5)
        m.pivot(part, s * 2.0, 7.0, 0)
    for k, (c, a) in enumerate(((y, -20), (r, 0), (o, 20))):
        m.ball('tail', 0.9, 0.35, 3.4, a / 20 * 1.0, 5.4, 5.0, c, rot=(15, a, 0), emit=0.6)
    m.pivot('tail', 0, 5.6, 2.6)


def dino(m):
    g, belly, spike = '#5fc84a', '#ffe08a', '#ff8a2a'
    m.ball('body', 2.8, 3.2, 3.6, 0, 6.6, 0.6, g)
    m.ball('body', 2.0, 2.4, 1.6, 0, 6.2, -1.9, belly)
    for part, s in (('legFL', -1), ('legFR', 1)):
        m.cyl(part, 1.1, 3.6, s * 1.8, 2.6, 1.0, '#4aa83a', r2=1.0, bevel=0.4)
        m.ball(part, 1.3, 0.7, 1.7, s * 1.8, 0.6, 0.4, '#4aa83a')
        for t in (-0.5, 0.5):
            m.cyl(part, 0.25, 0.6, s * 1.8 + t, 0.6, -1.3, WHITE, r2=0.02, rot=(-90, 0, 0), seg=6)
        m.pivot(part, s * 1.8, 4.6, 1.0)
    for part, s in (('legBL', -1), ('legBR', 1)):
        m.cyl(part, 0.45, 1.8, s * 2.2, 6.4, -2.2, g, rot=(60, 0, 0))
        m.pivot(part, s * 2.2, 7.0, -1.6)
    m.box('head', 4.8, 4.0, 5.6, 0, 11.4, -3.6, g, r=0.45)
    m.box('head', 4.4, 1.0, 4.2, 0, 9.5, -4.6, belly, r=0.45)
    for x in (-1.6, -0.8, 0, 0.8, 1.6):
        m.cyl('head', 0.25, 0.6, x, 9.9, -6.65, WHITE, r2=0.02, rot=(180, 0, 0), seg=6)
    for s in (-1, 1):
        m.eye('head', s * 1.45, 12.4, -6.35, 0.85)
        m.ball('head', 0.55, 0.35, 0.25, s * 2.0, 10.8, -6.3, '#ff9ab8')
        m.ball('head', 0.25, 0.2, 0.15, s * 0.7, 12.0, -6.55, '#2e6a1d')
    m.pivot('head', 0, 9.4, -1.6)
    for k, (y, z) in enumerate([(14.0, -2.4), (13.6, -0.6), (10.0, 1.8), (9.6, 3.6)]):
        m.cyl('head' if k < 2 else 'body', 0.7, 1.3, 0, y, z, spike, r2=0.05, seg=4)
    m.ball('tail', 1.8, 1.8, 3.6, 0, 5.8, 5.2, g, rot=(-15, 0, 0))
    m.ball('tail', 1.0, 1.0, 2.0, 0, 5.0, 8.6, g)
    m.pivot('tail', 0, 6.2, 3.0)


def spirit(m):
    p = '#ffc8f4'
    m.ball('body', 3.0, 3.0, 3.0, 0, 6.4, 0, p, emit=0.5, alpha=0.85)
    m.ball('body', 1.9, 1.9, 1.9, 0, 6.4, 0, '#ffffff', emit=1.2)
    for s in (-1, 1):
        m.ball('body', 0.65, 0.9, 0.35, s * 1.1, 6.8, -2.75, '#5a2aa0', rough=0.1)
        m.ball('body', 0.25, 0.25, 0.15, s * 1.1 - 0.2, 7.2, -3.05, WHITE, emit=0.8)
        m.ball('body', 0.5, 0.3, 0.2, s * 1.9, 5.8, -2.5, '#ff7ad9', emit=0.3)
    m.box('body', 0.9, 0.2, 0.3, 0, 5.6, -2.95, '#5a2aa0', r=0.3)
    for i in range(5):
        import math as _m
        a = i / 5 * _m.tau
        m.cyl('head', 0.4, 1.2, _m.cos(a) * 1.4, 10.2, _m.sin(a) * 1.4, ['#fff3a0', '#9ff0ff', '#ff9af0', '#b8a0ff', '#fff3a0'][i], r2=0.02, seg=4, emit=1.2)
    m.torus('head', 1.4, 0.18, 0, 9.6, 0, '#fff3a0', emit=1.2)
    m.pivot('head', 0, 9, 0)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.ball(part, 2.6, 0.25, 1.4, s * 3.8, 7.6, 0.4, '#b8a0ff', rot=(0, 15 * s, s * 20), alpha=0.7, emit=0.6)
        m.ball(part, 1.8, 0.22, 1.0, s * 3.2, 6.2, 1.2, '#9ff0ff', rot=(0, -15 * s, s * -15), alpha=0.7, emit=0.6)
        m.pivot(part, s * 2.2, 7.0, 0.6)


def golem(m):
    st, dk, moss = '#9aa0aa', '#6c727e', '#5bd23c'
    m.box('body', 8.0, 6.6, 5.6, 0, 8.6, 0, st, r=0.3, seg=2)
    m.box('body', 8.1, 1.6, 5.7, 0, 11.6, 0, moss, r=0.3, seg=2)
    m.ball('body', 1.4, 1.4, 0.5, 0, 8.8, -2.85, '#3fe0ff', emit=1.5)
    for x, y in ((-2.6, 7.0), (2.4, 9.6), (-1.0, 6.0)):
        m.box('body', 1.2, 0.3, 0.3, x, y, -2.85, dk, r=0.2, rot=(0, 0, 30))
    for part, s in (('legFL', -1), ('legFR', 1)):
        m.box(part, 2.8, 7.4, 2.8, s * 5.4, 7.2, 0, st, r=0.35, seg=2)
        m.box(part, 3.0, 2.4, 3.0, s * 5.4, 3.6, 0, dk, r=0.35, seg=2)
        m.pivot(part, s * 5.0, 11.0, 0)
    for part, s in (('legBL', -1), ('legBR', 1)):
        m.box(part, 2.8, 5.2, 2.8, s * 2.0, 2.6, 0, dk, r=0.35, seg=2)
        m.pivot(part, s * 2.0, 5.2, 0)
    m.box('head', 5.0, 4.6, 4.8, 0, 14.2, -0.6, st, r=0.3, seg=2)
    for s in (-1, 1):
        m.box('head', 1.3, 1.0, 0.4, s * 1.3, 14.6, -3.1, '#3fe0ff', r=0.3, emit=2.0)
    m.box('head', 2.6, 0.5, 0.4, 0, 13.0, -3.1, dk, r=0.3)
    m.box('head', 3.0, 0.8, 3.4, -0.6, 16.7, 0, moss, r=0.4)
    m.ball('head', 0.7, 1.2, 0.7, 1.2, 17.6, 0.4, '#ff7ad9')
    m.pivot('head', 0, 12, 0)


MODELS = {k: globals()[k] for k in ['dog', 'cat', 'bunny', 'chick', 'pig', 'frog', 'fox', 'panda', 'penguin', 'owl', 'turtle', 'bee', 'slime', 'ghost',
                                    'axolotl', 'robot', 'dragon', 'unicorn', 'phoenix', 'dino', 'spirit', 'golem']}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
