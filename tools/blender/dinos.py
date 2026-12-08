# BlockParty dinosaur mobs. Run:
#   Blender -b --python tools/blender/dinos.py -- [kind ...]
# Same conventions as pets.py (units of 1/16 block; the game rescales each
# model to the mob's height). Two-legged dinos use legFL/legFR for legs and
# legBL/legBR for the little arms.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from lib import run  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'models')
PREV = '/tmp/bpt/models'
WHITE, INK = '#ffffff', '#1a1424'


def teeth(m, part, x0, x1, y, z, n, down=True, size=0.35):
    for i in range(n):
        x = x0 + (x1 - x0) * i / max(1, n - 1)
        m.cyl(part, size, size * 2.2, x, y, z, '#fffbea', r2=0.02, seg=5, rot=(180 if down else 0, 0, 0))


def angry_eye(m, part, x, y, z, s, iris, side):
    m.eye(part, x, y, z, s, iris=iris, look=(side * 0.35, 0, -0.94))
    m.box(part, s * 2.6, s * 0.5, s * 0.8, x, y + s * 1.05, z - s * 0.1, '#3a2a1a', r=0.4, rot=(0, 0, side * -18))


def raptor(m):
    c, stripe, belly = '#b07a3e', '#7a4a22', '#f0d8a0'
    m.ball('body', 3.4, 3.4, 6.0, 0, 13.0, 0.5, c, rot=(-8, 0, 0))
    m.ball('body', 2.6, 2.6, 4.4, 0, 11.6, -0.4, belly, rot=(-8, 0, 0))
    for z in (-2.4, 0.2, 2.8):
        m.box('body', 5.0, 0.7, 1.0, 0, 16.0, z, stripe, r=0.45, rot=(-8, 0, 0))
    m.ball('body', 1.9, 2.0, 3.6, 0, 15.2, -5.4, c, rot=(40, 0, 0))     # neck
    for k in range(5):
        m.cyl('body', 0.5, 1.6, 0, 17.0 - k * 0.6, -4.0 + k * 2.4, '#d8402a', r2=0.05, seg=4, rot=(-15, 0, 0))  # feathers
    for part, s in (('legFL', -1), ('legFR', 1)):
        m.ball(part, 1.8, 3.2, 2.4, s * 2.6, 10.2, 1.2, c, rot=(15, 0, 0))
        m.cyl(part, 0.9, 6.4, s * 2.6, 4.6, 2.4, stripe, r2=0.7, rot=(-18, 0, 0))
        m.ball(part, 1.3, 0.8, 2.2, s * 2.6, 0.8, 0.8, stripe)
        m.cyl(part, 0.45, 2.4, s * 2.6, 2.2, -1.6, '#fffbea', r2=0.05, rot=(-120, 0, 0), seg=6)  # sickle claw
        m.pivot(part, s * 2.6, 12.0, 1.0)
    for part, s in (('legBL', -1), ('legBR', 1)):
        m.cyl(part, 0.55, 3.2, s * 2.4, 11.4, -5.2, c, rot=(70, 0, 0))
        for t in (-0.4, 0.4):
            m.cyl(part, 0.2, 1.0, s * 2.4 + t, 10.6, -6.8, '#fffbea', r2=0.02, seg=5, rot=(150, 0, 0))
        m.pivot(part, s * 2.4, 12.2, -4.4)
    m.box('head', 4.0, 3.6, 5.4, 0, 18.2, -8.6, c, r=0.45)
    m.box('head', 3.4, 2.2, 4.4, 0, 17.0, -12.4, c, r=0.45)
    m.box('head', 3.0, 1.0, 4.0, 0, 15.6, -11.6, belly, r=0.45)
    teeth(m, 'head', -1.2, 1.2, 15.9, -14.2, 4)
    for s in (-1, 1):
        m.cyl('head', 0.45, 1.4, s * 1.25, 15.9, -12.6 + 0.1, '#fffbea', r2=0.02, seg=5, rot=(180, 0, 0))
        angry_eye(m, 'head', s * 1.75, 18.9, -10.0, 0.8, '#ffd23a', s)
        m.ball('head', 0.25, 0.2, 0.15, s * 0.8, 17.8, -14.6, INK)
    m.pivot('head', 0, 16.6, -6.4)
    m.ball('tail', 2.4, 2.4, 5.0, 0, 13.6, 7.6, c, rot=(-6, 0, 0))
    m.ball('tail', 1.4, 1.4, 4.4, 0, 14.4, 13.6, c)
    for z in (7.0, 11.0, 14.6):
        m.box('tail', 3.0 - z * 0.12, 0.6, 1.0, 0, 15.6 - z * 0.04, z, stripe, r=0.45)
    m.cyl('tail', 0.9, 3.0, 0, 14.6, 18.0, '#d8402a', r2=0.05, rot=(-90, 0, 0))
    m.pivot('tail', 0, 13.2, 3.6)


def trex(m):
    c, dark, belly = '#5a8a3a', '#3e6a2a', '#d8c88a'
    m.ball('body', 5.6, 6.2, 8.6, 0, 20.0, 1.0, c, seg=20, rot=(-12, 0, 0))
    m.ball('body', 4.4, 4.8, 6.4, 0, 18.4, -1.2, belly, seg=16, rot=(-12, 0, 0))
    for k in range(7):
        m.cyl('body', 0.9, 2.0, 0, 26.0 - k * 0.6, -4.6 + k * 2.4, dark, r2=0.05, seg=4, rot=(-10, 0, 0))
    for x, y, z in ((-3.4, 22, -2), (3.6, 21, 2), (-3.0, 19, 4), (3.2, 23, -3.5)):
        m.ball('body', 1.0, 0.8, 1.2, x * 1.4, y, z, dark)
    m.ball('body', 3.6, 4.0, 4.6, 0, 25.0, -7.4, c, rot=(30, 0, 0))     # neck
    for part, s in (('legFL', -1), ('legFR', 1)):
        m.ball(part, 3.2, 5.4, 4.2, s * 4.4, 15.4, 2.0, c, rot=(12, 0, 0))
        m.cyl(part, 1.8, 9.0, s * 4.6, 6.0, 3.2, dark, r2=1.5, rot=(-14, 0, 0), bevel=0.3)
        m.box(part, 3.8, 1.8, 5.2, s * 4.6, 0.9, 1.4, dark, r=0.45)
        for t in (-1.1, 0, 1.1):
            m.cyl(part, 0.4, 1.4, s * 4.6 + t, 1.0, -1.6, '#fffbea', r2=0.05, rot=(-90, 0, 0), seg=6)
        m.pivot(part, s * 4.4, 19.0, 1.8)
    for part, s in (('legBL', -1), ('legBR', 1)):
        m.cyl(part, 0.7, 3.0, s * 3.6, 19.6, -7.6, c, rot=(60, 0, 0))
        m.cyl(part, 0.55, 2.4, s * 3.6, 18.6, -9.8, c, rot=(110, 0, 0))
        m.pivot(part, s * 3.6, 20.8, -6.6)
    m.box('head', 7.4, 6.4, 9.0, 0, 29.6, -11.0, c, r=0.4)
    m.box('head', 6.4, 3.0, 6.6, 0, 27.2, -15.6, c, r=0.45)          # snout
    m.box('head', 6.0, 2.0, 8.4, 0, 24.6, -12.6, belly, r=0.45)      # lower jaw
    m.box('head', 5.8, 1.2, 7.6, 0, 25.8, -12.8, '#c8384a', r=0.45)  # mouth inside
    teeth(m, 'head', -2.4, 2.4, 25.8, -18.6, 6, size=0.55)
    for s in (-1, 1):
        for z in (-17.0, -15.0, -13.0):
            m.cyl('head', 0.5, 1.2, s * 2.7, 25.8, z, '#fffbea', r2=0.03, seg=5, rot=(180, 0, 0))
            m.cyl('head', 0.45, 1.0, s * 2.6, 25.6, z + 0.6, '#fffbea', r2=0.03, seg=5)
        angry_eye(m, 'head', s * 3.0, 31.0, -14.4, 1.2, '#ff5a1a', s)
        m.ball('head', 0.45, 0.3, 0.25, s * 1.2, 28.6, -18.9, INK)
        m.box('head', 1.2, 1.0, 3.6, s * 3.2, 33.0, -11.6, dark, r=0.45)   # brow ridge
    m.pivot('head', 0, 26.0, -7.0)
    m.ball('tail', 4.2, 4.2, 7.0, 0, 20.4, 11.0, c, rot=(-8, 0, 0))
    m.ball('tail', 2.8, 2.8, 6.0, 0, 21.4, 18.6, c)
    m.ball('tail', 1.6, 1.6, 4.6, 0, 22.0, 24.6, c)
    for k, z in enumerate((9, 14, 19, 24)):
        m.cyl('tail', 0.8 - k * 0.12, 1.6, 0, 24.6 - k * 1.0, z, dark, r2=0.05, seg=4)
    m.pivot('tail', 0, 20.4, 5.4)


def trike(m):
    c, dark, frill, horn = '#5a7ab0', '#3e5a8a', '#e8a04a', '#fff6dc'
    m.ball('body', 6.0, 5.2, 8.6, 0, 10.6, 0.8, c, seg=20)
    m.ball('body', 4.6, 3.4, 7.0, 0, 8.4, 0.6, '#a8c0e0')
    for x, z in ((-3, -2), (2.6, 1), (-2.4, 4), (3.2, -3.6), (0, 6)):
        m.ball('body', 1.3, 0.8, 1.4, x, 15.2 - abs(x) * 0.5, z, dark)
    legs = (('legFL', -3.8, -4.6), ('legFR', 3.8, -4.6), ('legBL', -3.8, 5.0), ('legBR', 3.8, 5.0))
    for part, x, z in legs:
        m.cyl(part, 1.8, 6.4, x, 3.4, z, dark, r2=1.7, bevel=0.35)
        m.cyl(part, 2.0, 1.2, x, 0.6, z, '#2e4064', bevel=0.4)
        for t in (-0.9, 0, 0.9):
            m.ball(part, 0.45, 0.35, 0.4, x + t, 0.4, z - 1.9, horn)
        m.pivot(part, x, 7.4, z)
    m.box('head', 6.4, 5.2, 6.4, 0, 10.6, -10.2, c, r=0.45)
    m.box('head', 3.6, 3.0, 3.6, 0, 8.8, -14.0, c, r=0.45)
    m.cyl('head', 1.2, 2.0, 0, 6.8, -15.4, '#2e4064', r2=0.1, rot=(180, 0, 0), seg=6)   # beak
    m.ball('head', 6.6, 5.6, 1.2, 0, 13.6, -7.4, frill, rot=(20, 0, 0))
    m.ball('head', 5.6, 4.6, 1.3, 0, 13.7, -7.5, '#ff7a3a', rot=(20, 0, 0))
    for k in range(7):
        a = math.pi * (0.08 + k * 0.84 / 6)
        m.ball('head', 0.75, 0.75, 0.75, math.cos(a) * 6.4, 13.6 + math.sin(a) * 5.4 * 0.94, -7.4 + math.sin(a) * 5.4 * 0.34, horn)
    for s in (-1, 1):
        m.cyl('head', 0.9, 6.0, s * 2.0, 15.0, -12.2, horn, r2=0.05, rot=(-60, 0, s * -10))
        angry_eye(m, 'head', s * 2.5, 12.0, -13.2, 0.85, '#ffd23a', s)
    m.cyl('head', 0.8, 3.0, 0, 11.4, -15.6, horn, r2=0.05, rot=(-50, 0, 0))
    m.pivot('head', 0, 10.4, -6.4)
    m.ball('tail', 2.4, 2.2, 5.4, 0, 10.0, 11.0, c)
    m.ball('tail', 1.2, 1.1, 3.2, 0, 9.2, 15.4, c)
    m.pivot('tail', 0, 10.4, 7.6)


def stego(m):
    c, plate, belly = '#8aa84a', '#e8702a', '#d8e0a0'
    m.ball('body', 5.6, 5.4, 9.0, 0, 10.4, 0.6, c, seg=20)
    m.ball('body', 4.2, 3.0, 7.0, 0, 7.8, 0.6, belly)
    for k in range(6):
        z = -6.4 + k * 2.6
        h = 4.2 - abs(k - 2.5) * 0.9
        for s in (-1, 1):
            m.ball('body', 0.45, h * 0.62, h * 0.5, s * 0.9, 14.6 + h * 0.5 - abs(z) * 0.08, z + s * 0.6, plate, seg=12, rot=(0, 0, s * 12))
    for part, x, z in (('legFL', -3.4, -5.0), ('legFR', 3.4, -5.0), ('legBL', -3.4, 5.4), ('legBR', 3.4, 5.4)):
        m.cyl(part, 1.6, 6.6, x, 3.4, z, '#6a8a3a', r2=1.5, bevel=0.35)
        m.cyl(part, 1.8, 1.0, x, 0.5, z, '#4a6a2a', bevel=0.4)
        m.pivot(part, x, 6.8, z)
    m.ball('head', 2.6, 2.4, 3.8, 0, 8.6, -11.2, c)
    m.box('head', 2.4, 1.6, 2.4, 0, 7.8, -14.0, c, r=0.45)
    for s in (-1, 1):
        m.eye('head', s * 1.6, 9.4, -12.6, 0.7, look=(s * 0.5, 0, -0.85))
    m.pivot('head', 0, 9.0, -8.0)
    m.ball('tail', 2.6, 2.4, 5.6, 0, 10.6, 11.4, c)
    m.ball('tail', 1.4, 1.3, 3.6, 0, 11.4, 16.4, c)
    for s in (-1, 1):
        for z in (17.0, 19.0):
            m.cyl('tail', 0.45, 3.2, s * 1.8, 12.6, z, '#fff6dc', r2=0.05, rot=(-40, 0, s * -55), seg=6)
    m.pivot('tail', 0, 10.4, 8.0)


def ptero(m):
    c, wing, crest = '#b0704a', '#8a5030', '#ff7a3a'
    m.ball('body', 2.2, 2.2, 4.0, 0, 6.0, 0.4, c)
    m.ball('body', 1.6, 1.6, 2.8, 0, 5.4, 0.0, '#e8c8a0')
    m.ball('head', 2.0, 2.0, 2.6, 0, 7.2, -4.2, c)
    m.cyl('head', 1.0, 6.4, 0, 6.6, -8.4, '#ffd23a', r2=0.05, rot=(-95, 0, 0), seg=8)
    m.cyl('head', 0.9, 5.0, 0, 9.0, -1.6, crest, r2=0.05, rot=(-60, 0, 0), seg=4)
    for s in (-1, 1):
        angry_eye(m, 'head', s * 1.3, 7.8, -5.8, 0.6, '#ffd23a', s)
    m.pivot('head', 0, 6.6, -2.6)
    for part, s in (('wingL', -1), ('wingR', 1)):
        m.cyl(part, 0.4, 13.0, s * 7.6, 6.8, -0.8, c, rot=(0, 0, s * 88))
        m.ball(part, 6.8, 0.35, 3.6, s * 7.6, 6.4, 1.6, wing, rot=(0, s * -8, 0))
        m.ball(part, 3.6, 0.3, 2.2, s * 12.4, 6.3, 0.2, wing, rot=(0, s * 20, 0))
        for t in (-0.4, 0.4):
            m.cyl(part, 0.2, 1.0, s * 14.2, 6.6, -1.4 + t, '#fffbea', r2=0.02, rot=(-90, 0, 0), seg=5)
        m.pivot(part, s * 1.6, 6.6, 0)
    m.cyl('tail', 0.4, 4.0, 0, 5.8, 6.0, c, r2=0.15, rot=(-90, 0, 0))
    m.ball('tail', 0.9, 0.3, 1.2, 0, 5.8, 8.2, crest)
    m.pivot('tail', 0, 6.0, 4.0)


def compy(m):
    c, stripe = '#7ab04a', '#4a7a2a'
    m.ball('body', 2.0, 2.0, 3.6, 0, 7.0, 0.4, c, rot=(-10, 0, 0))
    m.ball('body', 1.4, 1.4, 2.4, 0, 6.2, -0.4, '#d8eaa0')
    m.ball('body', 1.1, 1.2, 2.2, 0, 8.6, -3.4, c, rot=(40, 0, 0))
    for part, s in (('legFL', -1), ('legFR', 1)):
        m.ball(part, 1.0, 1.8, 1.4, s * 1.4, 5.4, 0.8, c)
        m.cyl(part, 0.45, 4.0, s * 1.4, 2.2, 1.4, stripe, r2=0.35, rot=(-15, 0, 0))
        m.ball(part, 0.7, 0.4, 1.2, s * 1.4, 0.4, 0.6, stripe)
        m.pivot(part, s * 1.4, 6.6, 0.8)
    for part, s in (('legBL', -1), ('legBR', 1)):
        m.cyl(part, 0.3, 1.6, s * 1.4, 7.0, -2.6, c, rot=(70, 0, 0))
        m.pivot(part, s * 1.4, 7.4, -2.0)
    m.ball('head', 1.7, 1.6, 2.6, 0, 10.4, -5.0, c)
    m.box('head', 1.8, 1.0, 2.0, 0, 9.8, -7.2, c, r=0.45)
    teeth(m, 'head', -0.6, 0.6, 9.2, -8.0, 3, size=0.22)
    for s in (-1, 1):
        m.eye('head', s * 1.0, 11.0, -6.2, 0.6, iris='#ff4b2a', look=(s * 0.4, 0, -0.9))
    m.pivot('head', 0, 9.2, -3.4)
    m.ball('tail', 1.2, 1.2, 4.0, 0, 7.4, 5.6, c)
    m.ball('tail', 0.6, 0.6, 3.0, 0, 7.8, 9.8, c)
    for z in (4.6, 7.6, 10.0):
        m.box('tail', 1.8 - z * 0.08, 0.4, 0.6, 0, 8.6 - z * 0.06, z, stripe, r=0.4)
    m.pivot('tail', 0, 7.2, 2.6)


MODELS = {'raptor': raptor, 'trex': trex, 'trike': trike, 'stego': stego, 'ptero': ptero, 'compy': compy}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
