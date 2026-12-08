# BlockParty gun arsenal: detailed painted-block guns (see blocky.py).
# Run: Blender -b --python tools/blender/guns2.py -- [id ...] [--sheet]
#
# Item space (same as items.py guns): units of 1/16 block, muzzle along +x,
# grip down (-y), +z = the gun's right side (ejection side). In first person
# you see the -z side ("front" faces) and the top. glb.js scales each gun
# by its length, so a pistol stays smaller than a sniper.
#
# Parts: 'item' (everything), 'glow' (lenses, energy cells, coils: glb.js
# makes it emissive), 'barrels' (spinning minigun barrels), 'mag', and the
# moving parts 'slide', 'bolt', 'pump', 'lever', 'trigger', 'hammer' (see
# MOVING below). Markers: 'muzzle', 'sight', 'grip', 'eject'.
import colorsys
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import blocky  # noqa: E402
from blocky import Creature, rgb  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.environ.get('GUNS_OUT') or os.path.join(ROOT, 'assets', 'items')
PREV = '/tmp/bpt/gunprev'


# ------------------------------------------------------------ painting

_orig_paint = blocky.paint_face
SIDES = ('front', 'back')


def _u_of(name, x, W):
    """Face pixel column -> fraction along +x of the box (front/top faces run x-max to x-min)."""
    u = (x + 0.5) / W
    return 1 - u if name in ('front', 'top', 'bottom') else u


def gpaint(f, s, pb):
    if not s.get('gun'):
        return _orig_paint(f, s, pb)
    W, H, name, r = f.W, f.H, f.name, f.r
    rs = np.random.default_rng(int(r.random() * 1e9))
    base = rgb(s['c'])
    side = name in ('front', 'back', 'left', 'right')
    pat = s.get('pat')
    px = f.px
    px[:, :] = base
    x0, bw = s.get('_x0', 0), s.get('_w', 1)
    gx0, gx1 = s.get('hx', (-20, 20))

    def gu(x):
        # Global fraction along the gun for face column x.
        if name == 'left':
            g = x0
        elif name == 'right':
            g = x0 + bw
        else:
            g = x0 + _u_of(name, x, W) * bw
        return min(1, max(0, (g - gx0) / (gx1 - gx0)))

    def put(x, y, c, a=1.0):
        if 0 <= x < W and 0 <= y < H:
            px[y, x] = px[y, x] + (c - px[y, x]) * a

    # ---- albedo patterns
    if pat == 'rainbow':
        h0, span, sat = s.get('hue0', 0.0), s.get('span', 0.85), s.get('sat', 0.62)
        for y in range(H):
            for x in range(W):
                hue = (h0 + span * gu(x) + 0.05 * y / max(1, H)) % 1
                px[y, x] = colorsys.hsv_to_rgb(hue, sat, 1.0)
    elif pat == 'camo':
        cols = [rgb(c) for c in s['camo']]
        sc = s.get('camoScale', 2.6)
        n = max(3, int(W * H / (sc * sc * 1.6)))
        for _ in range(n):
            cx, cy = r.uniform(-1, W), r.uniform(-1, H)
            rx = r.uniform(0.7, 1.5) * sc
            ry = rx * r.uniform(0.45, 0.85)
            c = r.choice(cols)
            for y in range(max(0, int(cy - ry - 1)), min(H, int(cy + ry + 2))):
                for x in range(max(0, int(cx - rx - 1)), min(W, int(cx + rx + 2))):
                    if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1 + (r.random() - 0.5) * 0.5:
                        px[y, x] = c
    elif pat == 'digital':
        cols = [rgb(c) for c in s['camo']]
        cell = s.get('cell', 2)
        for _ in range(int(W * H / (cell * cell * 2.2))):
            cx, cy = r.randrange(-1, W // cell + 1), r.randrange(-1, H // cell + 1)
            c = r.choice(cols)
            for _k in range(r.choice([1, 2, 3, 4])):
                ox, oy = cx + r.randrange(-1, 2), cy + r.randrange(-1, 2)
                px[max(0, oy * cell):max(0, oy * cell + cell), max(0, ox * cell):max(0, ox * cell + cell)] = c
    elif pat == 'carbon':
        for y in range(H):
            for x in range(W):
                k = ((x // 2) + (y // 2)) % 2
                px[y, x] = base * (0.78 if k else 1.12) * (1.04 if (x + y) % 2 else 1)
    elif pat == 'galaxy':
        top, bot = rgb(s.get('c2', '#3a1a6a')), base
        for y in range(H):
            px[y, :] = top + (bot - top) * (y / max(1, H - 1))
        for _ in range(max(1, W * H // 30)):
            c = rgb(r.choice(s.get('nebula', ['#ff4ad8', '#3ad8ff', '#8a4aff'])))
            cx, cy, rad = r.uniform(0, W), r.uniform(0, H), r.uniform(1.5, 3.5)
            for y in range(max(0, int(cy - rad)), min(H, int(cy + rad) + 1)):
                for x in range(max(0, int(cx - rad)), min(W, int(cx + rad) + 1)):
                    d = math.hypot(x - cx, y - cy) / rad
                    if d < 1:
                        put(x, y, c, 0.32 * (1 - d))
    elif pat == 'wood':
        for y in range(H):
            g = 1 + 0.07 * math.sin(y * 1.9 + r.random())
            px[y, :] = base * g
        dark = base * 0.68
        for _ in range(max(1, H // 2)):
            yy, wob = r.uniform(0, H), 0.0
            for x in range(W):
                wob += (r.random() - 0.5) * 0.5
                put(x, int(yy + wob), dark, 0.8)
        if W * H > 60 and r.random() < 0.6:
            kx, ky = r.randrange(W), r.randrange(H)
            for dx, dy in ((0, 0), (1, 0), (0, 1), (-1, 0), (0, -1)):
                put(kx + dx, ky + dy, base * 0.55, 0.9)

    if s.get('tiger'):
        pc = rgb(s['tiger'])
        step = s.get('tigerStep', 5)
        for xs in range(-H - 2, W + 2, step):
            wob, wd = 0.0, r.choice([1, 2, 2])
            for y in range(H):
                wob += (r.random() - 0.5) * 0.9
                xx = int(xs + y * 0.75 + wob)
                for i in range(wd - (1 if y > H * 0.75 else 0)):
                    put(xx + i, y, pc)
    if s.get('hazard'):
        pc = rgb(s['hazard'])
        st = s.get('hazStep', 3)
        for y in range(H):
            for x in range(W):
                if ((x + y) // st) % 2 == 0:
                    px[y, x] = pc
    if s.get('scales'):
        pc, lc = rgb(s['scales']), rgb(s.get('scalesL', '#9affc0'))
        for j, y in enumerate(range(0, H, 3)):
            for x in range(-3 + 2 * (j % 2), W, 4):
                for dx, dy, c in ((0, 0, pc), (1, 1, pc), (2, 1, pc), (3, 0, pc), (1, 0, lc), (2, 0, lc)):
                    put(x + dx, y + dy, c, 0.9)
    if s.get('stars'):
        for _ in range(max(1, int(W * H * s['stars']))):
            x, y = r.randrange(W), r.randrange(H)
            c = rgb(r.choice(['#ffffff', '#ffffff', '#bff4ff', '#ffc8f4']))
            put(x, y, c)
            if r.random() < 0.18:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    put(x + dx, y + dy, c, 0.55)
    if s.get('knurl') and side:
        for y in range(H):
            for x in range(W):
                if (x + y) % 3 == 0 or (x - y) % 3 == 0:
                    px[y, x] = px[y, x] * 0.72
    if s.get('engrave'):
        ec = rgb(s['engrave'])
        for _ in range(max(1, W * H // 45)):
            x, y = r.uniform(0, W), r.uniform(0, H)
            a = r.uniform(0, 6.28)
            for _k in range(r.randrange(4, 9)):
                put(int(x), int(y), ec, 0.75)
                a += r.uniform(0.3, 0.9)
                x += math.cos(a)
                y += math.sin(a) * 0.8
    if s.get('mottle'):
        lum = float(base @ np.array([0.3, 0.59, 0.11]))
        k = 0.16 if lum < 0.75 else 0.07
        for _ in range((W * H) // 10):
            x, y = r.randrange(W), r.randrange(H)
            put(x, y, base * (1 + k if r.random() < 0.5 else 1 - k), 0.6)

    # ---- shading: dither noise, top-lit gradient on the sides
    noise = 1 + (rs.random((H, W)) - 0.5) * s.get('noise', 0.08)
    if side:
        yy = np.arange(H)[:, None] / max(1, H - 1)
        grad = s.get('grad', 0.7)
        noise = noise * (1.07 - 0.24 * grad * yy)
        if s.get('chrome'):
            band = np.exp(-((yy - 0.28) / 0.12) ** 2)
            noise = noise * (0.82 + 0.5 * band)
    elif name == 'bottom':
        noise = noise * 0.76
    else:
        noise = noise * 1.1
    px[:, :] = np.clip(px * noise[:, :, None], 0, 1)

    # ---- vents / slots on the side faces
    v = s.get('vents')
    if v and name in SIDES:
        vc = rgb(v.get('c', '#101218'))
        sw, sh, gx, gy, mx, my = v.get('w', 3), v.get('h', 1), v.get('gx', 2), v.get('gy', 2), v.get('mx', 2), v.get('my', 2)
        y = my
        while y + sh <= H - my:
            x = mx
            while x + sw <= W - mx:
                f.rect(x, y, sw, sh, vc)
                f.rect(x, y + sh, sw, 1, vc * 0.5 + px[min(H - 1, y + sh), x] * 0.5)
                x += sw + gx
            y += sh + gy
    zig = s.get('zig')
    if zig and name in SIDES:
        zc = rgb(zig)
        y = H * 0.35
        x = 0
        up = True
        pts = []
        while x < W + 3:
            pts.append((x, y))
            x += r.choice([2, 3, 3])
            y = H * (0.25 if not up else 0.68) + r.uniform(-0.6, 0.6)
            up = not up
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            n = max(1, int(abs(bx - ax) + abs(by - ay)) * 2)
            for i in range(n + 1):
                t = i / n
                xx, yy2 = int(ax + (bx - ax) * t), int(ay + (by - ay) * t)
                put(xx, yy2, zc)
                put(xx, yy2 + 1, zc)
    if s.get('glowmid'):
        wc = np.array([1.0, 1.0, 1.0])
        for y in range(H):
            for x in range(W):
                d = math.hypot((x + 0.5) / W - 0.5, (y + 0.5) / H - 0.5) * 2
                put(x, y, wc, max(0, 0.55 * (1 - d)))
    lens = s.get('lens')
    if lens and name in lens:
        lc = base
        f.rect(0, 0, W, H, lc * 0.35)
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                d = math.hypot((x + 0.5) / W - 0.5, (y + 0.5) / H - 0.5) * 2
                px[y, x] = np.clip(lc * (1.25 - 0.6 * d), 0, 1)
        f.rect(1, 1, max(1, W // 4), max(1, H // 4), rgb('#ffffff'), 0.85)

    # ---- rim: bright top-left edges, dark bottom-right outline (toon edge)
    hl = s.get('hl', 1.28)
    px[0, :] = np.clip(px[0, :] * hl, 0, 1)
    px[:, 0] = np.clip(px[:, 0] * (hl + 1) / 2, 0, 1)
    ol = s.get('outline', 0.55)
    px[H - 1, :] *= ol
    px[:, W - 1] *= (ol + 1) / 2 if name != 'top' else ol

    # ---- decals: absolute pixels [(face, x, y, w, h, col)] and side decals in
    # fractions of the box [(u0, v0, u1, v1, col)] (u along +x, v from the top),
    # mirrored so they line up on both sides.
    for (fn, x, y, w, h, c) in s.get('decals', []):
        if fn == name or (fn == 'sides' and name in SIDES):
            f.rect(x if x >= 0 else W + x, y if y >= 0 else H + y, w, h, rgb(c))
    for (u0, v0, u1, v1, c) in s.get('sdec', []):
        if name not in SIDES:
            continue
        a, b = (u0, u1) if name == 'back' else (1 - u1, 1 - u0)
        xa, xb = int(round(a * W)), max(int(round(a * W)) + 1, int(round(b * W)))
        ya, yb = int(round(v0 * H)), max(int(round(v0 * H)) + 1, int(round(v1 * H)))
        f.rect(xa, ya, xb - xa, yb - ya, rgb(c))
    for key, want in (('rdec', 'back'), ('ldec', 'front')):
        # One-sided decals: rdec only on the right (+z) side, ldec only on the left.
        for (u0, v0, u1, v1, c) in s.get(key, []):
            if name != want:
                continue
            a, b = (u0, u1) if name == 'back' else (1 - u1, 1 - u0)
            xa, xb = int(round(a * W)), max(int(round(a * W)) + 1, int(round(b * W)))
            ya, yb = int(round(v0 * H)), max(int(round(v0 * H)) + 1, int(round(v1 * H)))
            f.rect(xa, ya, xb - xa, yb - ya, rgb(c))
    if s.get('bore') and name == 'right':
        # Dark bore on the muzzle end face.
        qx, qy = max(1, W // 4), max(1, H // 4)
        f.rect(qx, qy, W - 2 * qx, H - 2 * qy, rgb('#08090c'))
    for (u0, v0, u1, v1, c) in s.get('tdec', []):
        # Top-face decals: u along +x, v across (0 = gun's left side).
        if name != 'top':
            continue
        a, b = 1 - u1, 1 - u0
        xa, xb = int(round(a * W)), max(int(round(a * W)) + 1, int(round(b * W)))
        ya, yb = int(round(v0 * H)), max(int(round(v0 * H)) + 1, int(round(v1 * H)))
        f.rect(xa, ya, xb - xa, yb - ya, rgb(c))
    if s.get('sparkle'):
        for _ in range(max(1, int(W * H * s['sparkle']))):
            put(r.randrange(W), r.randrange(H), np.array([1.0, 1.0, 0.92]), 0.9)


blocky.paint_face = gpaint


def P(c, **k):
    """A gun paint style."""
    d = {'gun': True, 'c': c, 'noise': 0.08, 'hl': 1.28, 'outline': 0.55}
    d.update(k)
    return d


# Shared paints.
BLK = P('#33363f')
BLK2 = P('#252830')
STEEL = P('#5a606e', chrome=True)
CHROME = P('#c9d0da', chrome=True, hl=1.35)
BRASS = P('#e8b440', chrome=True)
GOLD = P('#ffcf3a', chrome=True, sparkle=0.03)
RUBBER = P('#22242a', knurl=True, noise=0.12)
WOOD = P('#a8662e', pat='wood')
DWOOD = P('#7a4220', pat='wood')


def glow(c, **k):
    d = {'hl': 1.5, 'outline': 0.8, 'glowmid': True, 'noise': 0.04}
    d.update(k)
    return P(c, **d)


# ------------------------------------------------------------ builder

# Moving parts (own nodes in the GLB, each with a pivot; see the header):
#   'slide'   pistols: the whole top slide, pivot at its rear. JS moves it -x.
#   'bolt'    bolt carrier / charging knob in the +z ejection port, pivot at its rear. JS moves it -x.
#   'pump'    shotgun forend, pivot at its rear. JS slides it -x and back.
#   'lever'   sniper bolt (body + handle + knob), pivot on the bore axis (z=0) at the
#             bolt's front end: JS rotates it about x (handle up), then slides it -x.
#   'trigger' the trigger blade, pivot at its top. JS rotates it about z.
#   'hammer'  exposed pistol hammers, pivot at the hammer's base.
# Marker 'eject' (ejection port, +z side) is where casings leave the gun.
MOVING = ('slide', 'bolt', 'pump', 'lever', 'trigger', 'hammer')
PORT = P('#121318', hl=1.0, outline=0.85, noise=0.04)


def serr(u0, u1, n, c, v0=0.12, v1=0.88):
    """n vertical serration stripes between u0 and u1 (side decals)."""
    step = (u1 - u0) / n
    return [(u0 + i * step, v0, u0 + i * step + step * 0.5, v1, c) for i in range(n)]


def vents(c, w=2, h=1, gx=2, gy=2, mx=2, my=1):
    return {'c': c, 'w': w, 'h': h, 'gx': gx, 'gy': gy, 'mx': mx, 'my': my}


class G:
    def __init__(self, name, seed=1, res=4, hx=(-20, 24)):
        self.name = name
        self.m = Creature(name, res=res, atlas=ATLAS[0], seed=seed)
        self.hx = hx
        self.mx, self.my = -1e9, 0
        self.extras = {}
        self.sight, self.optic = None, False     # eye-line point for aiming (marker 'sight')
        self.gripPt = None                       # top of the pistol grip, where the hand goes (marker 'grip')
        self.ejectPt = None                      # ejection port, +z side (marker 'eject')

    def b(self, w, h, d, x, y, z, st, rot=(0, 0, 0), part='item', bevel=0.1):
        if part not in MOVING and (x + w / 2 > self.mx and rot == (0, 0, 0) or (x + w / 2 > self.mx and rot[0] in (45,) and rot[1] == rot[2] == 0)):
            self.mx, self.my = x + w / 2, y
        s = dict(st)
        s['_x0'], s['_w'] = x - w / 2, w
        s.setdefault('hx', self.hx)
        o = self.m.box(part, w, h, d, x, y, z, s, rot=rot, bevel=bevel)
        # One bevel segment on small parts keeps the file light; big ones stay round.
        if bevel > 0 and min(w, h, d) < SEG2_MIN and 'bev' in o.modifiers:
            o.modifiers['bev'].segments = 1

    def bx(self, x0, x1, y0, y1, d, st, z=0, part='item', bevel=0.1, rot=(0, 0, 0)):
        """Box by its x/y extents (centred on z)."""
        self.b(x1 - x0, y1 - y0, d, (x0 + x1) / 2, (y0 + y1) / 2, z, st, rot=rot, part=part, bevel=bevel)

    def g(self, w, h, d, x, y, z, st, rot=(0, 0, 0)):
        self.b(w, h, d, x, y, z, st, rot=rot, part='glow', bevel=0.06)

    # Round-ish parts. Thin ones: a square plus a smaller 45-degree square.
    # Thick ones: a true octagon as the union of four slabs (2r x 0.83r) at
    # 0/45/90/135 degrees.
    def cyl_x(self, L, r, x, y, z, st, part='item', bevel=0.12):
        if r < 0.95:
            self.b(L, 2 * r, 2 * r, x, y, z, st, part=part, bevel=bevel)
            self.b(L, 2 * r * 0.8, 2 * r * 0.8, x, y, z, st, rot=(45, 0, 0), part=part, bevel=bevel)
            return
        t = 2 * r * 0.4142 * 1.04
        for a in (0, 45):
            self.b(L, 2 * r, t, x, y, z, st, rot=(a, 0, 0), part=part, bevel=bevel)
            self.b(L, t, 2 * r, x, y, z, st, rot=(a, 0, 0), part=part, bevel=bevel)

    def cyl_z(self, D, t, x, y, z, st, part='item', bevel=0.12):
        w = D * 0.4142 * 1.04
        for a in (0, 45):
            self.b(D, w, t, x, y, z, st, rot=(0, 0, a), part=part, bevel=bevel)
            self.b(w, D, t, x, y, z, st, rot=(0, 0, a), part=part, bevel=bevel)

    def bar(self, x0, y0, x1, y1, t, d, st, z=0, part='item'):
        """A box from point (x0, y0) to (x1, y1), t thick and d deep."""
        L = math.hypot(x1 - x0, y1 - y0)
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        self.b(L + t * 0.6, t, d, (x0 + x1) / 2, (y0 + y1) / 2, z, st, rot=(0, 0, ang), part=part)

    # ---------------------------------------------------- common parts
    def rail(self, x0, x1, y, w=1.7, st=BLK2, teeth=None):
        self.b(x1 - x0, 0.7, w, (x0 + x1) / 2, y, 0, st)
        tc = teeth or P('#34373f')
        x = x0 + 0.8
        while x < x1 - 0.4:
            self.b(0.8, 0.55, w + 0.25, x, y + 0.55, 0, tc, bevel=0.05)
            x += 1.6

    def trigger(self, x, y, st=BLK2, trig=CHROME, L=3.6):
        """Trigger guard (fixed) and a curved trigger blade: part 'trigger', pivot at its top (x, y - 0.2).
        y is the underside of the frame."""
        gy = y - 2.3
        self.b(L, 0.5, 1.2, x - 0.2, gy, 0, st)                                        # guard bottom
        self.b(0.5, 1.9, 1.2, x + L / 2 - 0.5, y - 1.2, 0, st, rot=(0, 0, -10))          # front bow
        self.b(0.9, 0.5, 1.2, x + L / 2 - 0.75, gy + 0.2, 0, st, rot=(0, 0, 40))         # rounded corner
        self.b(0.5, 1.9, 1.1, x - 0.2 - L / 2 + 0.25, y - 1.2, 0, st)                     # rear post
        self.m.pivot('trigger', x, y - 0.2, 0)
        self.b(0.55, 1.0, 0.55, x, y - 0.65, 0, trig, part='trigger', bevel=0.05)
        self.b(0.5, 0.9, 0.55, x + 0.2, y - 1.4, 0, trig, rot=(0, 0, 30), part='trigger', bevel=0.05)

    def grip(self, x, y, st, L=5.6, ang=14, w=2.5, d=2.4, cap=BLK2):
        self.gripPt = self.gripPt or (x, y)
        a = math.radians(ang)
        cx, cy = x - math.sin(a) * L / 2, y - math.cos(a) * L / 2
        self.b(w, L, d, cx, cy, 0, st, rot=(0, 0, -ang))
        ex, ey = x - math.sin(a) * L, y - math.cos(a) * L
        self.b(w + 0.4, 0.7, d + 0.2, ex, ey, 0, cap, rot=(0, 0, -ang))

    def pgrip(self, x, y, st, L=5.4, ang=14, w=2.5, d=2.4, cap=BLK2, tail=None):
        """Pistol grip with a finger swell on the front strap and a beavertail at the top rear."""
        self.grip(x, y, st, L=L, ang=ang, w=w, d=d, cap=cap)
        a = math.radians(ang)
        t = 0.42
        fx = x - math.sin(a) * L * t + math.cos(a) * (w / 2 + 0.1)
        fy = y - math.cos(a) * L * t - math.sin(a) * (w / 2 + 0.1)
        self.b(0.55, 1.1, d - 0.4, fx, fy, 0, st, rot=(0, 0, -ang), bevel=0.25)
        if tail:
            self.b(1.5, 0.7, d - 0.3, x - w / 2 - 0.45, y - 0.3, 0, tail, rot=(0, 0, -10))

    # Magazines are their own part 'mag' (pivot at the top, where it seats) so
    # the first-person reload can drop and swap it. glowmag=True makes the
    # whole mag self-lit (glb.js reads the 'glow' extra).
    def magpart(self, x, y, glowmag=False):
        self.m.pivot('mag', x, y, 0)
        if glowmag:
            self.extras['mag'] = {'glow': 0.7}
        return 'mag'

    def mag(self, x, y, L, st, w=2.3, d=2.0, ang=-6, base=None, glowmag=False):
        part = self.magpart(x, y, glowmag)
        a = math.radians(ang)
        cx, cy = x - math.sin(a) * L / 2, y - math.cos(a) * L / 2
        self.b(w, L, d, cx, cy, 0, st, rot=(0, 0, -ang), part=part)
        ex, ey = x - math.sin(a) * L, y - math.cos(a) * L
        self.b(w + 0.5, 0.8, d + 0.4, ex, ey, 0, base or st, rot=(0, 0, -ang), part=part)

    def curved_mag(self, x, y, st, n=3, seg=2.5, w=2.4, d=2.0, start=-6, bend=-11, base=None):
        """Banana mag: segments hanging from (x, y), curving forward."""
        part = self.magpart(x, y)
        ang = start
        px_, py_ = x, y
        for i in range(n):
            a = math.radians(ang)
            dx, dy = -math.sin(a) * seg, -math.cos(a) * seg
            self.b(w, seg + 0.35, d, px_ + dx / 2, py_ + dy / 2, 0, st, rot=(0, 0, -ang), part=part)
            px_, py_ = px_ + dx, py_ + dy
            ang += bend
        a = math.radians(ang - bend)
        self.b(w + 0.5, 0.8, d + 0.4, px_, py_, 0, base or st, rot=(0, 0, -(ang - bend)), part=part)

    def drum(self, x, y, D, t, st, hub=CHROME, z=0, ring=None):
        part = self.magpart(x, y + D / 2)
        self.cyl_z(D, t, x, y, z, st, part=part)
        self.cyl_z(D * 0.82, t + 0.3, x, y, z, ring or st, part=part)
        self.cyl_z(D * 0.4, t + 0.6, x, y, z, hub, part=part)

    # ---------------------------------------------------- moving parts
    def slide(self, x0, x1, y0, y1, d, st, top=None, nose=None):
        """Pistol slide x0 (rear) .. x1 (front), y0..y1. Part 'slide', pivot at its rear. Paint the
        ejection port into st's rdec; the 'eject' marker goes over it (u 0.45..0.75 of the slide)."""
        self.m.pivot('slide', x0, (y0 + y1) / 2, 0)
        t = top or P(st['c'])
        self.bx(x0, x1, y0, y1, d, st, part='slide')
        self.bx(x0 + 0.25, x1 - 0.35, y1 - 0.1, y1 + 0.35, d - 0.9, t, part='slide')      # rounded top flat
        self.bx(x1 - 0.6, x1 + 0.15, y0 + 0.35, y1 - 0.25, d - 0.5, nose or t, part='slide')  # tapered nose
        self.ejectPt = (x0 + (x1 - x0) * 0.6, y1 - (y1 - y0) * 0.3, d / 2 + 0.25)

    def hammer(self, x, y, st, h=1.6, ang=22):
        """Exposed hammer, cocked back. Part 'hammer', pivot at its base (x, y)."""
        self.m.pivot('hammer', x, y, 0)
        a = math.radians(ang)
        self.b(0.9, h, 0.7, x - math.sin(a) * h / 2, y + math.cos(a) * h / 2, 0, st, rot=(0, 0, ang), part='hammer')
        tx, ty = x - math.sin(a) * h, y + math.cos(a) * h
        self.b(1.3, 0.6, 0.9, tx - 0.35, ty - 0.1, 0, dict(st, knurl=True), rot=(0, 0, ang - 12), part='hammer')

    def port(self, x0, x1, y, zs, h=1.1):
        """Dark ejection port on the +z face (at z = zs) and the 'eject' marker over it."""
        self.bx(x0, x1, y - h / 2, y + h / 2, 0.14, PORT, z=zs + 0.05, bevel=0)
        self.ejectPt = ((x0 + x1) / 2, y, zs + 0.3)

    def bolt(self, x0, x1, y, zs, st=CHROME, h=1.1, knob=None, lknob=None, glowbolt=False):
        """Ejection port x0..x1 on the +z face with the bolt carrier in it: part 'bolt', pivot at its rear.
        knob: style of a charging knob sticking out to +z. lknob=(x, zl, style): a cocking knob on the
        left side (z = -zl face) riding in a slot, seen in first person."""
        self.port(x0, x1, y, zs, h)
        r = x0 + (x1 - x0) * 0.3
        self.m.pivot('bolt', r, y, 0)
        self.bx(r, x1 - 0.12, y - h * 0.34, y + h * 0.34, 0.3, st, z=zs + 0.14, part='bolt', bevel=0.05)
        self.bx(r, r + 0.4, y - h * 0.42, y + h * 0.42, 0.42, st, z=zs + 0.16, part='bolt', bevel=0.05)
        if knob:
            self.b(0.7, 0.7, 1.0, r + 0.6, y, zs + 0.7, knob, part='bolt')
            self.b(1.1, 1.0, 0.55, r + 0.6, y, zs + 1.3, knob, part='bolt')
        if lknob:
            kx, zl, kst = lknob
            self.bx(kx - 2.6, kx + 0.5, y - 0.3, y + 0.3, 0.14, PORT, z=-zl - 0.05, bevel=0)
            self.b(0.7, 0.7, 1.0, kx, y, -zl - 0.5, kst, part='bolt')
            self.b(1.1, 1.0, 0.55, kx, y, -zl - 1.05, kst, part='bolt')
        if glowbolt:
            self.extras['bolt'] = {'glow': 0.75}

    def vent_bolt(self, x0, x1, y, zs, frame, c, h=1.6, n=3):
        """Energy weapons: a glowing vent cover that cycles in the +z port (part 'bolt', self-lit)."""
        self.port(x0, x1, y, zs, h)
        self.m.pivot('bolt', x0, y, 0)
        self.bx(x0, x1 - 0.2, y - h * 0.45, y + h * 0.45, 0.25, frame, z=zs + 0.14, part='bolt', bevel=0.05)
        L = (x1 - x0 - 0.6) / n
        for i in range(n):
            xc = x0 + 0.4 + L * (i + 0.5)
            self.b(L * 0.6, h * 0.7, 0.25, xc, y, zs + 0.3, P(c, hl=1.4, outline=0.85, glowmid=True, noise=0.03), part='bolt', bevel=0.05)
        self.extras['bolt'] = {'glow': 0.75}

    def pump(self, x0, x1, y, h, d, st, groove='#3a2410', n=5, grooves=True):
        """Shotgun forend x0 (rear) .. x1: part 'pump', pivot at its rear."""
        self.m.pivot('pump', x0, y, 0)
        s = dict(st, sdec=serr(0.12, 0.88, n, groove, 0.12, 0.88)) if grooves else st
        self.bx(x0 + 0.55, x1 - 0.55, y - h / 2, y + h / 2, d, s, part='pump')
        self.bx(x0, x0 + 0.7, y - h / 2 - 0.25, y + h / 2 + 0.1, d + 0.3, P(st['c'], pat=st.get('pat')), part='pump')
        self.bx(x1 - 0.7, x1, y - h / 2 - 0.2, y + h / 2 + 0.05, d + 0.25, P(st['c'], pat=st.get('pat')), part='pump')

    def lever(self, x0, x1, yb, zs, st=CHROME, knob=BLK2, shroud=None, ang=35, Lh=2.2):
        """Bolt-action bolt: body x0..x1 showing on the +z face (z = zs), handle at its rear dropping
        down and out to a knob, optional bolt shroud behind (on the bore). Part 'lever', pivot on the
        bore axis (y = yb, z = 0) at the bolt's front end x1."""
        self.m.pivot('lever', x1, yb, 0)
        self.port(x0 - 0.3, x1 + 0.5, yb + 0.15, zs, h=1.5)
        by = yb + 0.15
        self.cyl_x(x1 - x0, 0.55, (x0 + x1) / 2, by, zs - 0.15, st, part='lever')
        a = math.radians(ang)
        rx, rz = x0 + 0.7, zs + 0.1
        self.b(0.6, 0.6, Lh, rx, by - math.sin(a) * Lh / 2, rz + math.cos(a) * Lh / 2, st, rot=(ang, 0, 0), part='lever')
        ky, kz = by - math.sin(a) * Lh, rz + math.cos(a) * Lh
        self.b(1.15, 1.15, 1.15, rx, ky, kz, knob, part='lever', bevel=0.3)
        self.b(0.9, 0.9, 0.9, rx, ky, kz, knob, rot=(45, 0, 45), part='lever')
        if shroud:
            self.cyl_x(1.3, 0.7, x0 - 0.65, yb, 0, shroud, part='lever')
            self.b(0.4, 0.5, 0.5, x0 - 1.4, yb, 0, shroud, part='lever')
        self.ejectPt = ((x0 + x1) / 2, by, zs + 0.4)

    # ---------------------------------------------------- sights / optics
    def iron_front(self, x, y, st=BLK2, h=1.8, part='item'):
        self.b(1.2, 0.6, 1.4, x, y + 0.3, 0, st, part=part)
        self.b(0.5, h, 0.5, x, y + h / 2 + 0.4, 0, st, part=part)

    def iron_rear(self, x, y, st=BLK2, part='item'):
        if not self.optic:
            self.sight = (x, y + 1.6)
        self.b(1.4, 1.4, 1.8, x, y + 0.7, 0, st, part=part)
        self.b(1.0, 0.6, 0.5, x, y + 1.6, 0.6, st, part=part)
        self.b(1.0, 0.6, 0.5, x, y + 1.6, -0.6, st, part=part)

    def red_dot(self, x, y, st=BLK2, lens='#ff4a6a', L=3.2):
        self.optic, self.sight = True, (x, y + 2.0)
        self.b(L, 0.8, 1.8, x, y + 0.4, 0, st)
        self.b(L * 0.85, 2.2, 2.0, x, y + 1.9, 0, st)
        self.b(0.9, 0.7, 0.6, x - 0.2, y + 1.9, 1.25, st)                 # brightness knob
        self.g(0.25, 1.4, 1.3, x + L * 0.43, y + 2.0, 0, glow(lens, lens=('right', 'left')))
        self.g(0.25, 1.4, 1.3, x - L * 0.43, y + 2.0, 0, glow(lens, lens=('right', 'left')))

    def holo(self, x, y, st=BLK2, lens='#3affea', L=4.2):
        # Base, rear battery box, and an open hood you can see through.
        self.b(L, 1.0, 2.2, x, y + 0.5, 0, st)
        self.b(L * 0.35, 1.6, 2.2, x - L * 0.32, y + 1.6, 0, st)
        hx = x + L * 0.18
        self.optic, self.sight = True, (hx, y + 2.4)
        for zz in (-1.05, 1.05):
            self.b(0.7, 3.0, 0.5, hx - 0.9, y + 2.4, zz, st)
            self.b(0.7, 3.0, 0.5, hx + 0.9, y + 2.4, zz, st)
        self.b(2.6, 0.6, 2.6, hx, y + 3.9, 0, st)
        self.g(0.2, 2.4, 1.6, hx + 0.9, y + 2.4, 0, glow(lens, lens=('right', 'left'), noise=0.02, glowmid=False, outline=0.95, hl=1.1))
        self.g(0.15, 0.6, 0.6, hx + 1.0, y + 2.5, 0, P('#ffffff', hl=1.0, outline=1.0))

    def scope(self, x, y, L, D, st, lens='#3ae0ff', ring=BLK2, h=1.6, bell=1.35):
        cy = y + h + D / 2
        self.optic, self.sight = True, (x, cy)
        self.cyl_x(L * 0.62, D / 2, x, cy, 0, st)
        self.cyl_x(L * 0.22, D * bell / 2, x + L * 0.39, cy, 0, st)       # objective bell
        self.cyl_x(L * 0.18, D * 1.12 / 2, x - L * 0.38, cy, 0, st)       # eyepiece
        self.g(0.3, D * bell * 0.82, D * bell * 0.82, x + L * 0.5 + 0.1, cy, 0, glow(lens, lens=('right', 'left')))
        self.g(0.3, D * 0.85, D * 0.85, x - L * 0.47 - 0.1, cy, 0, glow(lens, lens=('right', 'left')))
        self.b(1.6, D * 0.9, 1.4, x + 0.6, cy + D * 0.55, 0, ring)        # turrets
        self.b(1.6, 1.4, D * 0.9, x + 0.6, cy, -D * 0.55, ring)
        for rx in (x - L * 0.22, x + L * 0.2):
            self.b(1.3, h + 0.4, 1.6, rx, y + h / 2, 0, ring)
            self.b(1.5, D + 0.6, D + 0.5, rx, cy, 0, ring, bevel=0.15)

    # ---------------------------------------------------- barrels / muzzles
    def brake(self, x, y, st=BLK2, s=1.0, slots='#0c0d12'):
        self.b(2.6 * s, 2.0 * s, 2.0 * s, x, y, 0, dict(st, bore=True, sdec=[(0.15, 0.3, 0.4, 0.7, slots), (0.6, 0.3, 0.85, 0.7, slots)],
                                                         tdec=[(0.15, 0.3, 0.4, 0.7, slots), (0.6, 0.3, 0.85, 0.7, slots)]))

    def flash_hider(self, x, y, L=2.4, r=0.75, st=BLK2):
        """Slotted (birdcage) flash hider from x (rear) forward."""
        sl = [(0.3, 0.25, 0.48, 0.75, '#0c0d12'), (0.62, 0.25, 0.8, 0.75, '#0c0d12')]
        self.cyl_x(L, r, x + L / 2, y, 0, dict(st, sdec=sl, tdec=sl, bore=True))

    def gas_block(self, x, y, st=BLK2, w=1.4):
        self.bx(x - w / 2, x + w / 2, y - 0.85, y + 0.95, 1.7, st)

    def suppressor(self, x, y, L, r, st, rings=None):
        self.cyl_x(L, r, x, y, 0, st)
        if rings:
            for k in (-0.35, 0.35):
                self.b(0.6, 2 * r + 0.15, 2 * r + 0.15, x + k * L, y, 0, rings)

    def handguard(self, x0, x1, y0, y1, d, st, low=None, cap=None):
        """Handguard: full-width upper with vents (from st) over a narrower, chamfered belly."""
        lo = low or P(st['c'], pat=st.get('pat'), camo=st.get('camo'), camoScale=st.get('camoScale', 2.6))
        self.bx(x0, x1, y0 + 0.75, y1, d, st)
        self.bx(x0 + 0.1, x1 - 0.1, y0, y0 + 0.95, d - 1.0, lo)
        for z in (-1, 1):
            self.b(x1 - x0 - 0.2, 0.75, 0.75, (x0 + x1) / 2, y0 + 0.8, z * (d / 2 - 0.5), lo, rot=(45, 0, 0))
        if cap:
            self.bx(x1 - 0.55, x1, y0 + 0.2, y1 - 0.1, d + 0.15, cap)

    def bipod(self, x, y, st=BLK2, L=5.5, splay=16, fold=0):
        self.b(1.6, 1.2, 1.8, x, y - 0.4, 0, st)
        for sgn in (-1, 1):
            self.b(0.6, L, 0.6, x + fold, y - L / 2 - 0.6, sgn * 1.1, st, rot=(sgn * splay, 0, 18 + fold * 8))
            self.b(1.0, 0.5, 1.0, x + fold + 0.9, y - L - 0.3, sgn * 1.9, BLK2, rot=(sgn * splay, 0, 18))

    # ---------------------------------------------------- receivers / stocks
    def ar_body(self, up, lo, x0=-5.5, x1=6.5, yb=1.2, d=2.9, port=(0.9, 4.5), bolt_st=None, magx=3.8,
                pins=CHROME, ch=BLK2, fa=True, knob=None):
        """AR-style upper (bore yb, top at yb + 1.9) over a narrower lower with a flared magwell,
        T charging handle, pins and selector on the left, forward assist and the bolt port on the right."""
        top = yb + 1.9
        lz = (d - 0.3) / 2
        self.bx(x0, x1, yb - 0.35, top, d, up)                                       # upper receiver
        self.bx(x1 - 0.1, x1 + 0.5, yb - 0.1, top - 0.1, d - 0.4, up)                 # barrel nut collar
        self.bx(x0 + 0.4, x1 - 1.2, yb - 1.9, yb - 0.35, d - 0.3, lo)                # lower receiver
        self.bx(magx - 1.5, magx + 1.5, yb - 2.5, yb - 1.0, d + 0.1, lo)             # magwell flare
        self.bx(x0 - 0.9, x0 + 0.1, top - 0.85, top - 0.2, d - 0.5, ch)              # charging handle
        self.b(0.7, 0.7, 0.3, x0 + 1.4, yb - 1.0, -lz - 0.1, pins)                   # takedown pins (left)
        self.b(0.7, 0.7, 0.3, x1 - 2.0, yb - 0.75, -lz - 0.1, pins)
        self.b(1.3, 0.45, 0.3, x0 + 3.4, yb - 0.9, -lz - 0.1, pins, rot=(0, 0, 25))  # selector
        self.b(0.9, 0.9, 0.3, magx - 1.9, yb - 1.1, lz + 0.1, pins)                  # mag release (right)
        if fa:
            self.b(1.5, 0.9, 0.8, x0 + 1.6, yb + 0.9, d / 2 + 0.3, ch)               # forward assist
        self.bolt(port[0], port[1], yb + 0.75, d / 2, bolt_st or CHROME, knob=knob)

    def ar_stock(self, x0, y, L, st, pad=RUBBER, tube=BLK2):
        """Buffer tube from x0 back along y, collapsible stock with cheek riser and sling slot, butt pad."""
        xb = x0 - L
        self.cyl_x(L * 0.62, 0.8, x0 - L * 0.31, y, 0, tube)
        self.bx(xb + 1.0, x0 - L * 0.38, y - 1.0, y + 1.1, 2.5, dict(st, sdec=[(0.15, 0.35, 0.32, 0.65, '#121318')]))
        self.bar(x0 - L * 0.45, y - 0.6, xb + 1.6, y - 2.9, 1.5, 2.4, st)
        self.bx(xb + 1.0, xb + 2.4, y - 3.3, y - 0.5, 2.4, st)
        self.bx(xb + 1.6, x0 - L * 0.45, y + 1.0, y + 1.6, 2.2, st)
        self.bx(xb, xb + 1.0, y - 3.5, y + 1.7, 2.7, pad)
        self.b(1.6, 0.5, 0.8, x0 - L * 0.42, y - 1.15, 0, tube)

    def fixed_stock(self, x0, y, L, st, pad=RUBBER, h=4.4, d=2.6, comb=None):
        """Solid rifle stock from the receiver (x0, top near y + 1) back L units, deepening to h at the butt."""
        xb = x0 - L
        self.bx(xb + 1.0, x0, y - 1.0, y + 1.0, d, st)
        self.bar(x0 - 0.5, y - 0.8, xb + 1.6, y - h + 1.6, 1.6, d - 0.1, st)
        self.bx(xb + 1.0, xb + 3.4, y - h + 0.9, y - 0.5, d, st)
        if comb:
            self.bx(xb + 1.8, x0 - L * 0.4, y + 0.9, y + 1.5, d - 0.4, comb)
        self.bx(xb, xb + 1.0, y - h + 0.7, y + 1.3, d + 0.2, pad)

    def sporter_stock(self, x0, y, L, st, pad=RUBBER, h=4.6, drop=1.0, d=2.7, comb=None):
        """Classic wooden stock: a wrist from (x0, y) dropping into a butt h deep at x0 - L."""
        xb = x0 - L
        wx, wy = x0 - L * 0.32, y - drop
        self.bar(x0 + 0.2, y, wx, wy, 2.8, d - 0.2, st)                              # wrist
        self.bx(xb + 0.9, wx + 0.6, wy - 1.6, wy + 1.4, d, comb or st)               # butt / comb
        self.bar(wx + 0.4, wy - 1.0, xb + 1.6, wy - h + 1.6, 2.4, d - 0.05, st)      # belly
        self.bx(xb + 0.9, xb + 3.0, wy - h + 0.9, wy - 1.0, d, st)                   # heel
        self.bx(xb, xb + 0.95, wy - h + 0.7, wy + 1.6, d + 0.2, pad)                 # butt pad

    def skeleton_stock(self, x0, y, L, h, st, pad=RUBBER):
        # Frame with a hole: top bar, back plate, and a bottom strut running
        # from the plate's foot up to the front of the stock.
        top, bot = y + h / 2 - 0.5, y - h / 2 + 0.5
        self.b(L, 1.0, 1.6, x0 - L / 2, top, 0, st)
        self.b(1.2, h, 1.8, x0 - L + 0.6, y, 0, st)
        self.bar(x0 - L + 0.6, bot, x0 - 0.2, y - 0.4, 1.0, 1.6, st)
        self.b(1.6, 2.2, 1.8, x0 - 0.4, y, 0, st)
        self.b(1.0, h + 0.6, 2.4, x0 - L - 0.4, y - 0.1, 0, pad)

    def tube_stock(self, x0, y, L, st, pad=RUBBER, h=4.2, body=None):
        self.cyl_x(L, 0.8, x0 - L / 2, y, 0, st)
        self.b(L * 0.45, h * 0.75, 2.2, x0 - L + L * 0.22, y - h * 0.18, 0, body or st)
        self.b(1.1, h, 2.5, x0 - L - 0.3, y - h * 0.2, 0, pad)

ATLAS = [512]
SEG2_MIN = float(os.environ.get('GUNS_SEG2', '2.6'))


# ------------------------------------------------------------ PISTOLS

def pistol_pip():
    """Pipsqueak: compact sidearm, sand frame, dark slide, exposed hammer."""
    m = G('pistol_pip', seed=101, res=5, hx=(-4, 9))
    sand = P('#cfa868', mottle=True)
    sl = P('#3a3e48', sdec=serr(0.03, 0.24, 4, '#22242a') + serr(0.84, 0.95, 2, '#22242a'),
           rdec=[(0.48, 0.1, 0.74, 0.5, '#121318'), (0.51, 0.18, 0.71, 0.42, '#b89a50')])
    m.slide(-3.3, 7.6, 1.0, 3.6, 2.5, sl, top=P('#33363f'))
    m.iron_rear(-2.4, 3.85, part='slide')
    m.iron_front(6.8, 3.85, h=0.9, part='slide')
    m.cyl_x(1.4, 0.62, 8.2, 2.3, 0, dict(STEEL, bore=True))                 # barrel tip
    m.bx(-2.8, 7.3, -0.3, 1.0, 2.4, sand)                                   # frame
    m.bx(3.4, 7.3, -0.9, -0.2, 2.1, P('#2a2d36', sdec=serr(0.1, 0.9, 4, '#16181e')))   # accessory rail
    m.trigger(0.8, -0.2, st=sand)
    m.pgrip(-1.6, -0.2, P('#cfa868', knurl=True), L=5.8, ang=12, w=2.8, d=2.5, cap=BLK2, tail=sand)
    m.hammer(-3.4, 2.0, BLK2, h=1.5)
    m.b(2.4, 0.55, 0.4, 1.6, 1.25, -1.35, P('#f0f0f0'))                     # slide stop (left)
    m.b(0.9, 0.8, 0.4, -1.6, 0.7, -1.3, BLK2)                               # safety (left)
    m.b(0.8, 0.8, 0.3, 3.2, 0.4, -1.3, BLK2)                                # takedown pin
    return m


def pistol_hornet():
    """Hornet: rapid sidearm, yellow-black striped slide, stinger compensator."""
    m = G('pistol_hornet', seed=102, res=5, hx=(-4, 13))
    yel = P('#ffd21f', hazard='#1c1c22', hazStep=4, rdec=[(0.47, 0.08, 0.74, 0.5, '#121318'), (0.5, 0.16, 0.71, 0.42, '#c8c8d0')])
    blk = P('#1c1c22')
    m.slide(-3.2, 8.0, 0.9, 3.9, 2.7, yel, top=blk, nose=blk)
    m.b(1.2, 0.6, 3.2, 4.5, 3.6, 0, BLK2, part='slide')                     # slide wings
    m.b(1.2, 0.8, 3.0, -2.6, 3.0, 0, BLK2, part='slide')                    # rear cocking ears
    m.iron_rear(-1.8, 4.2, st=blk, part='slide')
    m.iron_front(7.2, 4.2, st=P('#ffd21f'), h=0.8, part='slide')
    m.bx(8.0, 11.1, 0.9, 3.9, 3.0, P('#1c1c22', sdec=[(0.2, 0.3, 0.45, 0.7, '#ffd21f'), (0.6, 0.3, 0.85, 0.7, '#ffd21f')],
                                       tdec=[(0.2, 0.3, 0.4, 0.7, '#08090c'), (0.55, 0.3, 0.75, 0.7, '#08090c')]))   # compensator
    m.b(2.4, 1.4, 1.4, 11.8, 2.2, 0, P('#ffd21f', bore=True), rot=(0, 0, -8))   # stinger tip
    m.bx(-2.6, 7.6, -0.6, 0.9, 2.5, BLK)                                    # frame
    m.bx(3.6, 7.6, -1.1, -0.4, 2.1, P('#2a2d36', sdec=serr(0.1, 0.9, 4, '#16181e')))
    m.trigger(0.9, -0.6, st=BLK)
    m.pgrip(-1.4, -0.4, P('#1c1c22', knurl=True), L=5.6, ang=12, w=2.8, d=2.5, cap=BLK2, tail=BLK)
    m.mag(-2.6, -5.6, 2.6, P('#ffd21f', sdec=[(0, 0.5, 1, 0.65, '#1c1c22')]), w=2.4, d=2.1, ang=12)
    m.b(2.4, 0.55, 0.4, 1.8, 1.2, -1.4, P('#ffd21f'))                        # slide stop (left)
    m.b(0.9, 0.8, 0.4, -1.6, 0.6, -1.35, P('#ffd21f'))                      # safety
    return m


def pistol_ironclad():
    """Ironclad Six: purple-steel revolver, gold trim, rosewood grip. (No slide: hammer + trigger.)"""
    m = G('pistol_ironclad', seed=103, res=5, hx=(-6, 13))
    purple = P('#6a48c8', chrome=True, engrave='#b8a0ff')
    dp = P('#4a3490', chrome=True)
    m.cyl_x(8.6, 0.95, 7.4, 2.6, 0, dict(dp, bore=True))                    # barrel
    m.bx(3.0, 11.7, 3.3, 4.0, 1.3, dict(purple, tdec=serr(0.05, 0.95, 8, '#2a1a5a')))   # vent rib
    m.bx(3.0, 11.3, 0.5, 2.2, 1.9, purple)                                  # full under-lug
    m.bx(10.6, 11.6, 4.0, 4.8, 0.5, GOLD)                                   # front blade
    m.bx(-3.4, 3.2, -0.6, 3.9, 2.6, P('#4a3490', chrome=True, sdec=[(0, 0.06, 1, 0.13, '#ffcf3a')]))   # frame
    m.bx(-2.8, 3.2, 3.8, 4.4, 1.9, dict(purple, tdec=[(0.0, 0.42, 0.25, 0.58, '#1a1030')]))           # top strap + rear notch
    m.cyl_x(4.4, 2.05, 0.4, 1.9, 0, P('#8a76e0', chrome=True, sdec=[(0.0, 0.15, 1.0, 0.25, '#2a1a5a'), (0.0, 0.5, 1.0, 0.6, '#2a1a5a'), (0.0, 0.8, 1, 0.88, '#2a1a5a')]))
    m.cyl_x(0.6, 2.2, 2.7, 1.9, 0, GOLD)
    m.cyl_x(0.6, 2.2, -1.9, 1.9, 0, GOLD)
    m.cyl_x(0.5, 0.5, 2.9, 1.9, 0, CHROME)                                  # cylinder pin
    m.b(1.2, 0.7, 0.45, -2.2, 2.7, -1.45, GOLD)                             # cylinder release (left)
    m.hammer(-3.0, 3.0, P('#4a3490', chrome=True), h=1.7, ang=28)
    m.trigger(-1.2, -0.6, st=GOLD, trig=GOLD, L=3.2)
    rose = P('#8a2e3e', pat='wood', sdec=[(0.3, 0.3, 0.7, 0.45, '#ffcf3a')])
    m.b(3.0, 2.4, 2.6, -3.6, 0.2, 0, rose, rot=(0, 0, -30))
    m.grip(-3.8, -0.4, rose, L=5.4, ang=22, w=3.0, d=2.6, cap=GOLD)
    m.b(1.6, 0.3, 2.8, -4.7, -2.4, 0, GOLD, rot=(0, 0, -22))                 # grip band
    m.sight = (-1.6, 4.3)
    m.ejectPt = (2.6, 2.6, 2.3)                                             # casings: cylinder face, right side
    return m


def pistol_sunburst():
    """Sunburst: gold hand cannon with a glowing ported muzzle and a vented rib."""
    m = G('pistol_sunburst', seed=104, res=5, hx=(-5, 15))
    gold = P('#ffc928', chrome=True, engrave='#fff0a0', sparkle=0.02)
    m.slide(-2.9, 9.4, 0.8, 4.5, 3.0, dict(gold, sdec=serr(0.02, 0.2, 3, '#b07a10') + [(0.66, 0.25, 0.86, 0.75, '#ff7a1a'), (0.71, 0.35, 0.81, 0.65, '#ffe08a')],
                                           rdec=[(0.4, 0.1, 0.62, 0.45, '#2a1a08'), (0.43, 0.18, 0.59, 0.38, '#e8b440')]),
            top=P('#e0a020', chrome=True))
    m.bx(-0.6, 9.0, 4.7, 5.3, 1.6, P('#e0a020', vents={'c': '#5a3a08', 'w': 2, 'h': 1, 'gx': 1, 'my': 0}), part='slide')   # vent rib
    m.iron_rear(-2.0, 4.8, st=P('#2a2420'), part='slide')
    m.iron_front(8.4, 5.0, st=P('#ff7a1a'), h=0.8, part='slide')
    m.bx(9.4, 12.8, 0.9, 4.3, 3.4, P('#2a2420', sdec=[(0.15, 0.3, 0.4, 0.7, '#ff8a1a'), (0.6, 0.3, 0.85, 0.7, '#ff8a1a')],
                                         tdec=[(0.15, 0.3, 0.4, 0.7, '#ff8a1a'), (0.6, 0.3, 0.85, 0.7, '#ff8a1a')]))   # ported comp
    m.g(0.4, 2.2, 2.2, 13.0, 2.6, 0, glow('#ffb21a', lens=('right', 'left')))
    m.bx(-2.4, 8.8, -1.0, 0.9, 2.8, P('#d89a16', chrome=True))              # frame
    m.bx(4.4, 8.8, -1.6, -0.8, 2.3, P('#2a2420', sdec=serr(0.1, 0.9, 4, '#120e0a')))
    m.trigger(1.2, -1.0, st=P('#d89a16'), trig=BLK2)
    m.pgrip(-1.6, -0.6, P('#2a2420', knurl=True, sdec=[(0.35, 0.3, 0.65, 0.5, '#ffcf3a')]), L=6.0, ang=14, w=3.1, d=2.8, cap=GOLD, tail=P('#d89a16'))
    m.hammer(-3.2, 2.8, P('#2a2420'), h=1.6)
    m.b(2.6, 0.6, 0.4, 2.0, 1.1, -1.55, P('#2a2420'))                       # slide stop
    m.b(1.0, 0.9, 0.4, -1.4, 0.4, -1.5, P('#2a2420'))                       # safety
    return m


# ------------------------------------------------------------ SMGS

def smg_buzz():
    """Buzzsaw: olive drab bullet hose, long straight mag, wire stock, left-side cocking knob."""
    m = G('smg_buzz', seed=111, res=4, hx=(-14, 14))
    od = P('#6f7d3c', mottle=True)
    odd = P('#56622e', mottle=True)
    m.bx(-5.0, 7.0, 0.5, 3.3, 2.9, od)                                      # receiver
    m.bx(-5.7, -4.8, 0.7, 3.1, 2.7, odd)                                    # end cap
    m.bx(-3.8, 2.4, -0.5, 0.6, 2.5, odd)                                    # trigger housing
    m.bx(2.9, 5.5, -1.5, 0.6, 2.7, od)                                      # mag housing
    m.cyl_x(5.0, 1.45, 9.4, 1.6, 0, P('#3a3e2a', vents=vents('#11130c', w=1, h=1, gx=1, gy=1, mx=1, my=1)))   # barrel shroud
    m.cyl_x(0.6, 1.55, 11.9, 1.6, 0, odd)
    m.cyl_x(2.4, 0.6, 13.0, 1.6, 0, STEEL)
    m.cyl_x(1.0, 0.85, 14.1, 1.6, 0, dict(BLK2, bore=True))                 # muzzle nut
    m.mag(4.2, -0.4, 8.5, P('#2a2d26', sdec=[(0, 0.3, 1, 0.36, '#4a5032')] + serr(0.1, 0.9, 3, '#3a3e30', 0.5, 0.56)), w=2.2, d=1.8, ang=-4)
    m.trigger(0.0, -0.5, st=od)
    m.pgrip(-2.0, -0.5, P('#3a3020', knurl=True), L=5.4, ang=13)
    m.iron_rear(-3.8, 3.3)
    m.iron_front(11.0, 2.9, h=1.0)
    for z in (-0.7, 0.7):
        m.b(0.9, 1.4, 0.3, 11.0, 3.8, z, BLK2)                              # front sight ears
    m.bolt(0.4, 4.4, 2.1, 1.45, st=CHROME, h=1.2, lknob=(3.6, 1.45, CHROME))
    m.b(1.0, 2.2, 2.2, -6.1, 1.0, 0, BLK2)                                  # stock hinge
    m.cyl_x(7.6, 0.45, -10.2, 2.4, 0, BLK2)                                 # folding wire stock
    m.cyl_x(7.4, 0.45, -10.0, -0.3, 0, BLK2)
    m.b(1.0, 5.0, 2.2, -13.8, 0.9, 0, RUBBER)
    return m


def smg_viper():
    """Neon Viper: black with neon scales, long suppressor, green dot."""
    m = G('smg_viper', seed=112, res=4, hx=(-14, 20))
    body = P('#1e2428', scales='#123a22', scalesL='#3dff7a')
    m.bx(-5.0, 7.0, 1.0, 3.1, 2.9, dict(body, sdec=[(0, 0.78, 1, 0.9, '#3dff7a')]))   # upper
    m.bx(-4.6, 4.9, -0.3, 1.0, 2.6, body)                                   # lower
    m.bx(2.0, 4.9, -1.0, 0.3, 2.8, P('#1e2428'))                            # magwell
    m.bx(-5.6, -4.9, 1.6, 2.7, 2.4, BLK2)                                   # charging handle
    m.handguard(7.0, 12.6, -0.3, 3.0, 2.8, P('#2a3034', vents=vents('#3dff7a', w=2, h=1, gx=2, gy=1)), cap=BLK2)
    m.cyl_x(0.8, 0.6, 12.9, 1.2, 0, STEEL)
    m.suppressor(17.0, 1.2, 8.0, 1.35, P('#1a1e22'), rings=P('#3dff7a', hl=1.5))
    m.b(0.3, 1.8, 1.8, 21.1, 1.2, 0, P('#121418', bore=True))
    m.rail(-4.6, 12.4, 3.3)
    m.red_dot(2.2, 3.6, lens='#3dff7a')
    m.mag(3.4, -0.3, 6.2, P('#1e2428', sdec=[(0, 0.75, 1, 0.82, '#3dff7a')]), ang=-10, base=P('#3dff7a'))
    m.trigger(-0.6, -0.3, st=BLK)
    m.pgrip(-2.6, -0.3, P('#1e2428', knurl=True), L=5.4, ang=13)
    m.b(3.0, 2.2, 2.2, 9.6, -1.6, 0, P('#1e2428'), rot=(0, 0, 30))         # angled grip
    m.b(1.3, 0.45, 0.3, -1.8, 0.4, -1.4, P('#3dff7a'), rot=(0, 0, 25))     # selector
    m.bolt(0.6, 4.4, 2.0, 1.45, st=CHROME, knob=P('#3dff7a'))
    m.tube_stock(-5.0, 1.4, 6.5, BLK2, pad=P('#3dff7a', knurl=True), h=4.0, body=body)
    return m


def smg_stingray():
    """Stingray: flat magenta body, drum mag, cyan glow strip, side fins."""
    m = G('smg_stingray', seed=113, res=4, hx=(-12, 15))
    purp = P('#8a3ae0', tiger='#5a1ea8', tigerStep=6)
    dk = P('#5a1ea8')
    m.bx(-5.1, 7.9, -0.2, 3.0, 3.6, purp)                                   # body
    m.bx(-4.6, 7.4, 3.0, 4.2, 3.0, dk)                                      # top deck
    m.bx(6.6, 7.9, 3.0, 3.8, 2.6, dk, rot=(0, 0, 0))
    m.g(10, 0.5, 3.1, 1.6, 3.0, 0, glow('#3affea'))
    for sgn in (-1, 1):
        m.b(5.0, 0.7, 2.4, -1.4, 2.2, sgn * 2.4, P('#ff4ad8'), rot=(sgn * 18, 0, 0))   # fins
    m.bx(7.9, 9.8, 0.1, 2.7, 2.8, P('#3a1a6a', vents=vents('#3affea', w=1, h=1, gx=1, gy=1, mx=1, my=1)))   # shroud
    m.cyl_x(1.6, 0.8, 10.4, 1.4, 0, STEEL)
    m.b(2.2, 2.2, 2.2, 11.8, 1.4, 0, P('#3affea', bore=True, sdec=[(0.2, 0.3, 0.8, 0.7, '#106a6a')]))
    m.drum(2.6, -2.8, 6.4, 3.2, P('#ff4ad8'), hub=glow('#3affea'), ring=P('#b01e98', tiger='#ff4ad8', tigerStep=3))
    m.bx(1.3, 3.9, -0.9, 0.0, 2.8, BLK)                                     # drum well
    m.trigger(-1.6, -0.2, st=dk)
    m.pgrip(-3.6, -0.2, P('#2a1a3a', knurl=True), L=5.3, ang=14)
    m.skeleton_stock(-5.0, 1.0, 6.0, 4.2, dk, pad=P('#ff4ad8', knurl=True))
    m.iron_front(7.0, 4.2, st=P('#3affea'), h=0.9)
    m.iron_rear(-3.5, 4.2, st=P('#2a1a3a'))
    m.bolt(2.6, 6.2, 1.5, 1.8, st=CHROME, knob=P('#3affea'))
    return m


def smg_hypernova():
    """Hypernova: white-gold sci-fi bullpup with a glowing top mag and coils."""
    m = G('smg_hypernova', seed=114, res=4, hx=(-12, 17))
    white = P('#f4f1e8', hl=1.2)
    dark = P('#2a2d36')
    m.b(17, 3.0, 3.4, 1.0, 2.0, 0, dict(white, sdec=[(0.08, 0.15, 0.1, 0.9, '#bdb8aa'), (0.56, 0.15, 0.58, 0.9, '#bdb8aa'),
                                                    (0.84, 0.2, 0.97, 0.45, '#ffcf3a'), (0.84, 0.55, 0.97, 0.62, '#ffcf3a')]))
    m.b(14.5, 2.2, 3.2, -0.2, -0.4, 0, dict(dark, vents=vents('#14161c', w=2, h=1, gx=1, gy=1, mx=2, my=1)))
    m.b(17.3, 0.45, 3.55, 1.0, 0.55, 0, GOLD)                               # gold seam
    m.b(3.0, 0.8, 3.6, -6.0, 3.6, 0, white)                                 # cheek rise
    for z in (-1.76, 1.76):
        m.b(6.2, 2.2, 0.25, -2.6, 2.05, z, GOLD)
        m.g(5.2, 1.4, 0.3, -2.6, 2.05, z, glow('#ff8a1a', sdec=[(0.1, 0.3, 0.9, 0.5, '#ffe0a0')]))
    m.b(12, 0.9, 3.0, 2.0, 3.85, 0, GOLD)                                   # mag rails
    m.g(11, 1.2, 2.2, 2.0, 4.85, 0, glow('#ff8a1a', sdec=[(0, 0.35, 1, 0.55, '#ffd27a')]))   # top mag
    m.b(1.2, 1.7, 3.0, -4.0, 4.7, 0, GOLD)
    m.b(1.2, 1.7, 3.0, 8.0, 4.7, 0, GOLD)
    m.b(1.4, 2.4, 1.6, 9.2, 4.6, 0, dark)                                   # front sight post
    m.b(2.0, 3.6, 3.6, 10.0, 1.6, 0, white)
    m.cyl_x(7.0, 0.7, 14.0, 1.6, 0, STEEL)
    for i in range(4):
        x = 11.6 + i * 1.3
        m.g(0.7, 2.7, 2.7, x, 1.6, 0, glow('#ff8a1a'))
        m.b(0.5, 2.0, 2.0, x + 0.62, 1.6, 0, GOLD, bevel=0.05)
    m.b(1.8, 3.2, 3.2, 17.0, 1.6, 0, dict(white, sdec=[(0.2, 0.4, 0.8, 0.6, '#ffcf3a')]))
    m.g(0.3, 1.6, 1.6, 18.0, 1.6, 0, glow('#ffd27a', lens=('right', 'left')))
    m.b(4.0, 1.0, 3.0, 13.8, -0.2, 0, dark)                                 # under-rail
    m.b(2.0, 3.6, 2.2, 13.4, -2.2, 0, dict(dark, knurl=True), rot=(0, 0, 8))   # fore grip
    m.b(2.4, 0.6, 2.4, 13.1, -4.0, 0, GOLD, rot=(0, 0, 8))
    m.trigger(4.2, -1.5, st=GOLD, trig=BLK2)
    m.pgrip(2.2, -1.5, P('#2a2d36', knurl=True), L=4.8, ang=16, cap=GOLD)
    m.b(1.4, 5.6, 3.6, -8.2, 0.9, 0, dict(dark, knurl=True))                # butt
    m.b(0.5, 4.6, 3.7, -7.3, 1.0, 0, GOLD)
    m.bolt(1.6, 5.4, 2.3, 1.7, st=GOLD, knob=dark)
    m.sight = (2.0, 5.5)
    return m


# ------------------------------------------------------------ ASSAULT RIFLES

def ar_trailblazer():
    """Trailblazer: woodland camo rifle, carry handle, A-frame front sight, banana mag."""
    m = G('ar_trailblazer', seed=121, res=4, hx=(-16, 22))
    camo = P('#6a7a3a', pat='camo', camo=['#3e4a22', '#8a6a3a', '#22261a', '#9aa060'])
    dk = P('#2a2d26')
    m.ar_body(camo, camo, bolt_st=P('#8a8f9a', chrome=True))
    m.handguard(7.0, 15.0, -0.1, 3.0, 3.2, dict(camo, vents=vents('#14160e', w=2, h=1, gx=2, gy=2)), cap=BLK2)
    m.cyl_x(6.6, 0.6, 18.3, 1.2, 0, STEEL)                                  # barrel 15..21.6
    m.gas_block(16.1, 1.2)
    m.bar(15.5, 1.9, 16.1, 4.5, 0.7, 1.2, BLK2)                             # A-frame front sight
    m.bar(16.8, 1.9, 16.1, 4.5, 0.7, 1.2, BLK2)
    m.b(0.4, 1.0, 0.4, 16.1, 5.0, 0, BLK2)
    m.flash_hider(20.8, 1.2, L=2.4)
    m.bx(-3.0, 4.6, 4.2, 5.2, 1.4, BLK2)                                    # carry handle
    m.bx(-3.0, -1.8, 3.0, 4.4, 1.4, BLK2)
    m.bx(3.4, 4.6, 3.0, 4.4, 1.4, BLK2)
    m.bx(-2.8, -1.2, 5.1, 6.0, 1.6, BLK2)                                   # rear sight drum
    m.curved_mag(3.8, -0.6, P('#2a2d26', sdec=[(0, 0.4, 1, 0.48, '#3a3e30')]), n=3, seg=2.6, start=-6, bend=-12)
    m.trigger(-0.6, -0.7, st=BLK)
    m.pgrip(-2.6, -0.6, P('#2a2d26', knurl=True), L=5.4, ang=14)
    m.fixed_stock(-6.0, 1.6, 9.5, camo, pad=RUBBER, h=4.4, comb=dk)
    m.sight, m.optic = (-2.0, 6.0), True
    return m


def ar_bulldog():
    """Tumbleweed (id ar_bulldog): desert digital bullpup with a holo sight."""
    m = G('ar_bulldog', seed=122, res=4, hx=(-14, 20))
    dig = P('#c8a86a', pat='digital', camo=['#8a6a3a', '#e0c890', '#5a4a2a', '#a8884a'], cell=2)
    dk = P('#3a3428')
    m.bx(-11.2, 5.5, 0.6, 3.4, 3.4, dig)                                    # upper body
    m.bx(-11.2, 1.0, -1.8, 0.7, 3.2, dig)                                   # rear lower (action + magwell)
    m.bx(1.0, 6.6, -1.8, 0.7, 3.0, dig)                                     # front lower (trigger housing)
    m.bx(-7.5, -4.5, -2.5, -1.2, 3.4, dig)                                  # magwell flare
    m.bx(-10.6, -5.2, 3.4, 4.0, 2.6, dk)                                    # cheek rest
    m.bx(-12.6, -11.2, -2.4, 3.4, 3.6, RUBBER)                              # butt pad
    m.b(0.7, 0.7, 0.3, -9.4, -0.6, -1.7, CHROME)                            # takedown pin
    m.handguard(5.3, 12.3, -0.6, 3.0, 3.2, P('#3a3428', vents=vents('#14120c', w=2, h=1, gx=1, gy=2)))
    m.cyl_x(3.4, 0.65, 13.9, 1.3, 0, STEEL)
    m.flash_hider(15.4, 1.3, L=2.2, r=0.85)
    m.rail(-8, 10, 3.75)
    m.holo(0.6, 4.1, lens='#3ab8ff', st=dk)
    m.trigger(5.6, -1.8, st=P('#a8884a'))
    m.pgrip(3.6, -1.8, P('#3a3428', knurl=True), L=5.2, ang=14)
    m.curved_mag(-6.0, -1.8, P('#2a2418', sdec=[(0, 0.3, 1, 0.38, '#5a4a2a')]), n=2, seg=2.8, start=-8, bend=-12)
    m.b(3.2, 2.4, 2.6, 9.0, -1.4, 0, dk)                                    # stubby foregrip
    m.b(3.0, 1.2, 1.2, 9.0, -2.8, 0, dk)
    m.bolt(-6.6, -2.6, 2.1, 1.7, st=CHROME, h=1.2, lknob=(3.4, 1.7, BLK2))
    return m


def ar_tempest():
    """Tempest: urban blue camo, glowing handguard strips, holo + angled grip."""
    m = G('ar_tempest', seed=123, res=4, hx=(-18, 24))
    urb = P('#4a5a7a', pat='camo', camo=['#2a3450', '#7a8aaa', '#1c2236', '#a8b8d0'], camoScale=2.2)
    m.ar_body(urb, urb, ch=P('#1c2236'))
    m.handguard(7.0, 19.0, -0.3, 3.0, 3.2, P('#2a3044', vents=vents('#10141e', w=3, h=1, gx=1, gy=2)))
    for z in (-1.65, 1.65):
        m.g(10.5, 0.45, 0.2, 13.0, 1.55, z, glow('#3affff'))
    m.cyl_x(3.4, 0.6, 20.7, 1.2, 0, STEEL)
    m.b(3.0, 2.2, 2.2, 23.5, 1.2, 0, P('#2a3044', bore=True, sdec=[(0.15, 0.3, 0.35, 0.7, '#3affff'), (0.55, 0.3, 0.75, 0.7, '#3affff')]))
    m.rail(-5.3, 18.8, 3.1)
    m.holo(1.0, 3.5, st=P('#2a3044'), lens='#3affff')
    m.iron_front(17.6, 3.5, h=1.2)
    m.curved_mag(3.8, -0.6, P('#1c2236', sdec=[(0, 0.3, 1, 0.38, '#3affff')]), n=3, seg=2.5, start=-6, bend=-10, base=P('#3affff'))
    m.trigger(-0.6, -0.7, st=BLK)
    m.pgrip(-2.6, -0.6, P('#1c2236', knurl=True), L=5.4, ang=14)
    m.b(3.4, 2.4, 2.2, 11.0, -1.5, 0, P('#1c2236'), rot=(0, 0, -35))        # angled foregrip
    m.cyl_x(5.0, 0.8, -8.0, 1.6, 0, BLK2)
    m.skeleton_stock(-8.4, 0.7, 6.4, 4.6, urb, pad=RUBBER)
    return m


def ar_aurora():
    """Aurora: gold rifle with white furniture and a pink-lens red dot."""
    m = G('ar_aurora', seed=124, res=4, hx=(-16, 23))
    gold = P('#ffc928', chrome=True, engrave='#fff3b0', sparkle=0.02)
    white = P('#f4f1ea')
    m.ar_body(gold, white, pins=GOLD, ch=P('#d89a16'), bolt_st=CHROME)
    m.handguard(7.0, 17.8, -0.2, 3.0, 3.3, dict(white, vents=vents('#e0a020', w=2, h=2, gx=2, gy=1)), cap=GOLD)
    m.cyl_x(3.4, 0.6, 19.5, 1.2, 0, CHROME)
    m.b(2.8, 2.0, 2.0, 22.3, 1.2, 0, dict(gold, bore=True, sdec=[(0.2, 0.3, 0.4, 0.7, '#7a5a10'), (0.6, 0.3, 0.8, 0.7, '#7a5a10')]))
    m.rail(-5.3, 17.6, 3.15, st=P('#d89a16'), teeth=GOLD)
    m.red_dot(1.2, 3.5, st=white, lens='#ff4ab8', L=3.6)
    m.iron_front(16.4, 3.5, st=GOLD, h=1.2)
    m.curved_mag(3.8, -0.6, gold, n=3, seg=2.5, start=-5, bend=-10, base=white)
    m.trigger(-0.6, -0.7, st=GOLD, trig=BLK2)
    m.pgrip(-2.6, -0.6, P('#f4f1ea', knurl=True), L=5.4, ang=14, cap=GOLD)
    m.fixed_stock(-6.0, 1.7, 9.5, dict(white, sdec=[(0, 0.3, 1, 0.42, '#ffc928')]), pad=GOLD, h=4.4, comb=gold)
    return m


def ar_prism():
    """Prism: chrome-rainbow rifle studded with glowing crystals."""
    m = G('ar_prism', seed=125, res=4, hx=(-16, 24))
    rb = P('#ffffff', pat='rainbow', hue0=0.0, span=0.85, sat=0.55, chrome=True)
    dk = P('#2a1a4a')
    m.ar_body(rb, rb, ch=dk, bolt_st=CHROME)
    m.handguard(7.0, 17.6, -0.2, 3.0, 3.2, dict(rb, vents=vents('#2a1a4a', w=2, h=1, gx=2, gy=2)), cap=dk)
    m.cyl_x(4.0, 0.62, 19.6, 1.2, 0, CHROME)
    m.b(2.4, 2.6, 2.6, 22.0, 1.2, 0, dk, rot=(45, 0, 0))
    m.g(0.4, 1.6, 1.6, 23.3, 1.2, 0, glow('#ff4ad8', lens=('right', 'left')))
    for x, h, c, a in ((-2.0, 2.8, '#ff4ad8', 12), (0.2, 3.8, '#3affff', -6), (2.4, 2.6, '#b07aff', 16), (8.0, 2.2, '#ffe14a', -10), (10.4, 3.0, '#3affb0', 8)):
        m.g(1.6, h, 1.6, x, 3.0 + h / 2, 0, glow(c), rot=(0, 45, a))
    m.bx(-4.8, 16.8, 3.0, 3.8, 2.2, dk)                                     # crystal bed
    m.mag(3.6, -0.6, 6.4, glow('#b07aff', sdec=[(0, 0.2, 1, 0.3, '#ffffff')]), ang=-12, base=P('#5a3a9a'), glowmag=True)
    m.trigger(-0.6, -0.7, st=CHROME)
    m.pgrip(-2.6, -0.6, P('#2a1a4a', knurl=True), L=5.4, ang=14, cap=CHROME)
    m.fixed_stock(-6.0, 1.7, 9.5, rb, pad=dk, h=4.4, comb=dk)
    m.sight = (1.0, 4.0)
    return m


# ------------------------------------------------------------ DMRS

def dmr_longhorn():
    """Longhorn: walnut stock, blued receiver, brass-ringed scope, brass charging knob."""
    m = G('dmr_longhorn', seed=131, res=4, hx=(-18, 26))
    blue = P('#34446a', chrome=True)
    m.bx(-5.0, 6.2, 1.0, 3.5, 2.6, blue)                                    # receiver
    m.bx(-5.6, -4.9, 1.2, 3.0, 2.0, blue)                                   # rear tang
    m.bx(-5.4, 6.4, -1.2, 1.1, 2.8, WOOD)                                   # stock under receiver
    m.handguard(6.2, 16.6, -0.4, 1.9, 2.9, WOOD, low=WOOD)                  # forend
    m.bx(16.4, 17.3, -0.2, 1.7, 2.6, DWOOD)                                 # forend tip
    m.cyl_x(16, 0.6, 18.0, 2.0, 0, blue)
    m.brake(26.4, 2.0, st=blue, s=0.9)
    m.scope(1.5, 3.6, 12, 2.0, P('#1c1e25'), lens='#ffb02a', ring=BRASS, h=1.0)
    m.bx(1.0, 4.2, -1.5, -0.9, 2.6, blue)                                   # magwell plate
    m.mag(2.6, -1.0, 3.6, blue, w=2.6, d=2.0, ang=0)
    m.trigger(-1.4, -1.2, st=BRASS, trig=BRASS)
    m.bar(-5.4, 0.2, -8.8, -1.6, 3.0, 2.6, WOOD)                            # wrist
    m.b(1.6, 0.6, 2.4, -9.0, -3.0, 0, DWOOD, rot=(0, 0, -20))               # grip cap
    m.bx(-17.2, -8.2, -1.6, 1.8, 2.8, WOOD)                                 # comb
    m.bar(-8.8, -1.0, -16.6, -2.4, 2.2, 2.8, WOOD)                          # belly
    m.bx(-17.2, -14.6, -3.4, -0.5, 2.8, WOOD)                               # heel
    m.bx(-15.2, -9.4, 1.7, 2.5, 2.3, DWOOD)                                 # cheek riser
    m.bx(-18.1, -17.1, -3.6, 2.2, 3.0, RUBBER)                              # butt pad
    m.b(0.9, 0.9, 0.9, 14.0, -0.9, 0, BRASS)                                # sling stud
    m.bolt(0.2, 4.6, 2.3, 1.3, st=CHROME, knob=BRASS)
    return m


def dmr_peregrine():
    """Peregrine: black carbon and gold marksman rifle."""
    m = G('dmr_peregrine', seed=132, res=4, hx=(-18, 26))
    carb = P('#2a2c34', pat='carbon')
    m.ar_body(dict(carb, sdec=[(0, 0.85, 1, 0.92, '#ffcf3a')]), carb, pins=GOLD, bolt_st=GOLD)
    m.handguard(7.0, 20.6, -0.3, 3.0, 3.1, dict(carb, vents=vents('#ffcf3a', w=3, h=1, gx=2, gy=3)), cap=GOLD)
    m.cyl_x(5.6, 0.6, 23.4, 1.2, 0, P('#1c1e25', chrome=True))
    m.brake(27.4, 1.2, st=GOLD, s=1.0, slots='#5a3a08')
    m.rail(-5.3, 20.4, 3.1)
    m.scope(2.0, 3.45, 11, 2.0, P('#1c1e25'), lens='#3a9aff', ring=GOLD, h=1.0)
    m.mag(3.4, -0.6, 4.2, GOLD, w=2.6, d=2.0, ang=-4, base=BLK2)
    m.trigger(-0.6, -0.7, st=GOLD, trig=BLK2)
    m.pgrip(-2.6, -0.6, P('#2a2c34', knurl=True), L=5.4, ang=14, cap=GOLD)
    m.cyl_x(5.0, 0.8, -8.0, 1.6, 0, GOLD)
    m.skeleton_stock(-8.4, 0.6, 7.6, 4.8, carb, pad=RUBBER)
    m.b(4.5, 1.0, 2.0, -11.7, 3.3, 0, GOLD)                                 # cheek rest
    m.b(0.5, 1.0, 0.5, -10.4, 2.6, 0, GOLD)
    m.b(0.5, 1.0, 0.5, -13.0, 2.6, 0, GOLD)
    return m


# ------------------------------------------------------------ SNIPERS

def sniper_nightjar():
    """Nightjar: purple tiger-striped bolt rifle with a big violet scope."""
    m = G('sniper_nightjar', seed=141, res=4, hx=(-20, 32))
    purp = P('#6a34b0', tiger='#2a1450', tigerStep=5)
    gun = P('#2a2c34')
    m.bx(-3.4, 6.2, 1.0, 3.4, 2.6, gun)                                     # receiver
    m.bx(-5.5, 6.5, -1.1, 1.3, 3.0, purp)                                   # chassis
    m.handguard(6.5, 18.0, -0.9, 2.2, 3.2, purp)                            # forend
    m.cyl_x(18, 0.75, 22.0, 2.0, 0, P('#2a2c34', vents=vents('#14141c', w=3, h=1, gx=1, gy=3, my=1)))
    m.b(3.4, 2.4, 2.4, 31.6, 2.0, 0, P('#2a2c34', bore=True, sdec=[(0.12, 0.25, 0.32, 0.75, '#c08aff'), (0.42, 0.25, 0.62, 0.75, '#c08aff'), (0.72, 0.25, 0.9, 0.75, '#c08aff')]))
    m.scope(2.6, 3.6, 15, 2.6, P('#4a3470', sdec=[(0, 0.08, 1, 0.16, '#c08aff')]), lens='#b84aff', ring=P('#2a1450'), h=1.2, bell=1.45)
    m.b(4.0, 2.4, 2.4, 12.2, 6.1, 0, P('#3a2a5a'))                           # sunshade
    m.mag(3.0, -1.0, 3.4, P('#2a2c34'), w=2.8, d=2.0, ang=0)
    m.trigger(-1.2, -1.1, st=BLK, trig=CHROME)
    m.pgrip(-3.0, -1.0, P('#2a1450', knurl=True), L=5.0, ang=12)
    m.b(4.0, 1.6, 2.6, -6.6, 2.2, 0, purp)                                  # thumbhole stock
    m.b(9.0, 1.8, 2.6, -11.0, 2.4, 0, purp)
    m.b(9.0, 2.2, 2.6, -11.4, -2.4, 0, purp, rot=(0, 0, 6))
    m.b(2.0, 6.2, 2.8, -15.6, 0.0, 0, purp)
    m.b(1.2, 7.2, 3.2, -17.0, -0.2, 0, RUBBER)
    m.b(4.5, 1.2, 2.0, -11.0, 4.0, 0, P('#2a1450'))                          # adjustable cheek rest
    m.b(0.5, 0.9, 0.5, -9.6, 3.2, 0, CHROME)
    m.b(0.5, 0.9, 0.5, -12.4, 3.2, 0, CHROME)
    m.bipod(16.0, -0.9, st=BLK2, L=5.4)
    m.lever(-2.8, 1.6, 2.0, 1.3, st=CHROME, knob=P('#c08aff', hl=1.4), shroud=gun)
    return m


def sniper_starpiercer():
    """Starpiercer: galaxy-paint rail rifle with glowing coils and a pink scope."""
    m = G('sniper_starpiercer', seed=142, res=4, hx=(-20, 32))
    gal = P('#0c0f2a', pat='galaxy', c2='#3a1a6a', stars=0.06)
    dk = P('#3a1a6a')
    m.bx(-4.4, 8.0, -0.7, 3.5, 3.2, gal)                                    # receiver
    m.bx(-6.4, -4.2, -0.7, 0.6, 2.6, gal)                                   # stock neck
    m.b(20, 1.2, 2.6, 18.0, 3.0, 0, gal)                                    # twin rails
    m.b(20, 1.2, 2.6, 18.0, -0.2, 0, gal)
    m.g(20, 1.4, 1.2, 18.0, 1.4, 0, glow('#3affff'))
    for i in range(5):
        m.g(0.8, 4.6, 3.0, 11.0 + i * 3.2, 1.4, 0, glow('#ff4ad8'))
    m.b(2.6, 4.6, 3.2, 29.0, 1.4, 0, gal)
    m.g(0.4, 2.0, 1.4, 30.4, 1.4, 0, glow('#3affff', lens=('right', 'left')))
    m.bx(8.0, 9.0, -0.5, 3.3, 3.4, dk)                                      # rail block
    m.scope(2.0, 3.5, 15, 2.6, gal, lens='#ff4ad8', ring=dk, h=1.2, bell=1.45)
    part = m.magpart(2.8, 0.1, glowmag=True)
    m.b(2.2, 4.2, 2.2, 2.8, -2.0, 0, glow('#3affff', sdec=[(0, 0.2, 1, 0.3, '#ffffff')]), part=part, bevel=0.06)     # power cell
    m.b(2.8, 0.8, 2.6, 2.8, -4.4, 0, dk, part=part)
    m.trigger(-1.6, -0.7, st=dk, trig=CHROME)
    m.pgrip(-3.4, -0.8, P('#0c0f2a', knurl=True), L=5.2, ang=12)
    m.b(10, 4.4, 2.8, -11.0, 0.8, 0, gal, rot=(0, 0, 3))
    m.b(4.0, 1.4, 2.4, -10.5, 3.4, 0, dk)
    m.b(1.2, 6.0, 3.2, -16.4, 0.4, 0, P('#3a1a6a', knurl=True))
    m.g(8.0, 0.4, 0.2, -10.6, 0.6, 1.5, glow('#ff4ad8'))
    m.g(8.0, 0.4, 0.2, -10.6, 0.6, -1.5, glow('#ff4ad8'))
    m.lever(-3.6, 0.6, 1.4, 1.6, st=CHROME, knob=P('#ff4ad8', hl=1.5), shroud=dk)
    return m


# ------------------------------------------------------------ SHOTGUNS

def sg_barnstormer():
    """Barnstormer: barn-red pump shotgun with wood furniture."""
    m = G('sg_barnstormer', seed=151, res=4, hx=(-18, 24))
    red = P('#c8382a', mottle=True, sdec=[(0.1, 0.2, 0.9, 0.3, '#f0e6d0')])
    dk = P('#3a3d46')
    m.bx(-4.5, 5.5, -0.5, 3.0, 3.0, red)                                    # receiver
    m.bx(-4.2, 5.2, 2.9, 3.4, 2.4, P('#c8382a', mottle=True))               # rounded top
    m.bx(0.0, 4.2, -0.65, -0.4, 2.0, PORT, bevel=0)                         # loading port
    m.port(0.6, 4.2, 2.0, 1.5, h=1.3)
    m.cyl_x(19.5, 0.85, 15.25, 2.4, 0, dict(STEEL, bore=True))              # barrel 5.5..25
    m.cyl_x(14.0, 0.75, 12.5, 0.6, 0, dk)                                   # tube mag
    m.bx(19.4, 20.4, 0.0, 3.0, 1.9, dk)                                     # barrel clamp
    m.pump(6.4, 13.6, 0.7, 2.6, 3.2, WOOD, groove='#5a3418')
    m.b(0.8, 0.8, 0.8, 24.4, 3.4, 0, BRASS)                                 # bead
    m.trigger(-1.0, -0.5, st=dk)
    for i in range(4):                                                       # side saddle shells (left side)
        m.b(0.9, 2.2, 0.8, -2.6 + i * 1.15, 1.6, -1.8, P('#d83a2a', sdec=[(0, 0.68, 1, 1, '#e8b440')]), bevel=0.15)
    m.b(0.9, 0.9, 0.4, 1.4, 0.2, -1.6, BLK2)                                # action release
    m.sporter_stock(-4.5, 1.2, 12.4, WOOD, pad=RUBBER, h=4.6, drop=1.0)
    m.sight = (0.0, 3.5)
    return m


def sg_twinfang():
    """Twin Fang: blued side-by-side with bone furniture and fang decals (sliding forend)."""
    m = G('sg_twinfang', seed=152, res=4, hx=(-16, 22))
    blue = P('#3a5ab8', chrome=True)
    bone = P('#efe6cc', mottle=True)
    for z in (-0.95, 0.95):
        m.cyl_x(17.4, 0.95, 12.6, 2.2, z, blue)
        m.b(1.4, 2.1, 2.1, 21.3, 2.2, z, P('#24346a', bore=True), rot=(45, 0, 0))
    m.b(18, 0.6, 0.9, 12.5, 3.3, 0, P('#24346a'))                            # top rib
    m.b(14, 0.6, 0.9, 11.5, 1.1, 0, P('#24346a'))                            # bottom rib
    m.bx(-3.3, 3.4, -0.4, 3.0, 3.6, dict(blue, engrave='#9ab8ff'))          # action
    m.bx(3.2, 4.0, -0.2, 1.4, 3.4, dict(blue, engrave='#9ab8ff'))           # knuckle
    m.bx(-3.0, 3.2, 3.0, 3.5, 3.0, blue)                                    # breech top
    m.b(1.0, 1.4, 1.0, -2.8, 4.0, 0, CHROME, rot=(0, 0, 25))                 # top lever
    m.b(1.2, 0.5, 0.8, -1.6, 3.6, 0, CHROME)                                 # safety
    fangs = []
    for i in range(3):
        u = 0.18 + i * 0.26
        fangs += [(u, 0.0, u + 0.16, 0.3, '#ffffff'), (u + 0.03, 0.3, u + 0.13, 0.6, '#ffffff'), (u + 0.06, 0.6, u + 0.1, 0.85, '#f0e0c0')]
    m.pump(4.2, 12.0, 0.6, 2.4, 3.6, dict(P('#2a2420', pat='wood'), sdec=fangs), grooves=False)
    m.trigger(-0.6, -0.4, st=P('#24346a'), trig=CHROME)
    m.b(5.0, 3.2, 2.8, -5.6, 0.0, 0, bone, rot=(0, 0, 16))
    m.b(8.5, 4.8, 3.0, -10.6, -0.5, 0, dict(bone, sdec=[(0.0, 0.12, 1.0, 0.2, '#3a5ab8')]), rot=(0, 0, 6))
    m.b(1.0, 5.4, 3.2, -15.2, -1.0, 0, P('#24346a', knurl=True), rot=(0, 0, 6))
    m.sight = (0.0, 3.8)
    m.ejectPt = (3.6, 2.2, 0.95)                                            # shells pop from the breech
    return m


def sg_thunderclap():
    """Thunderclap: combat shotgun, black with lightning bolts, a big drum and a slide forend."""
    m = G('sg_thunderclap', seed=153, res=4, hx=(-16, 22))
    blk = P('#24262e', zig='#ffe11a')
    m.bx(-5.5, 7.5, 0.2, 3.6, 3.4, dict(blk, sdec=[(0.6, 0.12, 0.85, 0.3, '#ffe11a')]))   # upper receiver
    m.bx(-5.0, 7.0, -0.8, 0.3, 3.1, blk)                                    # lower
    m.port(1.6, 5.4, 2.1, 1.7, h=1.5)
    m.bx(7.5, 17.0, 1.4, 3.5, 2.9, P('#2e3038', vents=vents('#ffe11a', w=2, h=1, gx=2, gy=1, my=0)))   # heat shield
    m.cyl_x(13.6, 0.9, 15.2, 1.6, 0, STEEL)                                 # barrel 8.4..22
    m.b(3.0, 3.0, 3.0, 21.6, 1.6, 0, P('#ffe11a', bore=True, sdec=[(0.15, 0.25, 0.4, 0.75, '#24262e'), (0.6, 0.25, 0.85, 0.75, '#24262e')]))
    m.bx(7.5, 9.0, -0.4, 1.5, 3.0, blk)                                     # forend base
    m.pump(9.2, 16.6, 0.5, 1.9, 3.0, P('#2e3038'), groove='#ffe11a', n=4)
    m.b(3.0, 2.8, 2.6, 13.0, -1.6, 0, P('#24262e'), part='pump')            # fore grip rides the pump
    m.rail(-4, 16, 3.95)
    m.red_dot(2.0, 4.3, lens='#ffe11a')
    m.drum(5.2, -3.0, 7.0, 3.6, P('#2e3038'), hub=P('#ffe11a', chrome=True), ring=P('#24262e', hazard='#ffe11a', hazStep=2))
    m.trigger(-1.6, -0.8, st=BLK)
    m.pgrip(-3.6, -0.8, P('#24262e', knurl=True), L=5.4, ang=14, cap=P('#ffe11a'))
    m.tube_stock(-5.5, 1.8, 7.5, BLK2, pad=P('#ffe11a', knurl=True), h=4.6, body=blk)
    return m


# ------------------------------------------------------------ LMGS

def lmg_bricklayer():
    """Bricklayer: construction-orange LMG with hazard stripes, box mag, bipod."""
    m = G('lmg_bricklayer', seed=161, res=4, hx=(-18, 26))
    orange = P('#ff8a1a', mottle=True)
    haz = P('#ffd21f', hazard='#24262e', hazStep=3)
    dk = P('#24262e')
    m.bx(-7.0, 7.0, 1.0, 3.9, 3.6, dict(orange, sdec=[(0.0, 0.85, 1, 0.95, '#c86a10')]))   # upper receiver
    m.bx(-6.4, 3.4, -1.1, 1.1, 3.2, orange)                                 # trigger group
    m.bx(-1.6, 5.8, 3.8, 4.8, 3.4, dk)                                      # feed cover
    m.bx(-2.4, -1.4, 3.9, 5.0, 2.4, BLK2)                                   # cover latch
    m.b(0.7, 0.7, 3.8, 5.6, 4.2, 0, CHROME)                                  # cover hinge
    m.handguard(7.0, 17.0, -0.6, 3.6, 3.6, haz, low=dk)
    m.cyl_x(5.5, 1.0, 19.75, 1.6, 0, P('#3a3d46', vents=vents('#11131a', w=1, h=1, gx=1, gy=1, mx=1, my=1)))
    m.cyl_x(3.2, 0.62, 23.6, 1.6, 0, STEEL)
    m.brake(26.0, 1.6, st=P('#ff8a1a'), s=1.1)
    m.bx(9.0, 15.0, 5.0, 6.1, 1.4, BLK2)                                    # carry handle
    m.bx(9.0, 10.2, 3.5, 5.3, 1.4, BLK2)
    m.bx(13.8, 15.0, 3.5, 5.3, 1.4, BLK2)
    m.iron_front(18.0, 2.6, h=2.0)
    m.iron_rear(-4.0, 3.9)
    m.b(5.0, 5.0, 4.2, 3.0, -3.0, -0.6, P('#5a6a3a', sdec=[(0.1, 0.15, 0.9, 0.28, '#ffd21f')]), part=m.magpart(3.0, -0.5))
    for k in range(4):
        m.b(0.9, 1.6, 0.9, 1.0 + k * 0.7, 0.6 + k * 0.25, -1.9, BRASS, rot=(0, 0, 25))
    m.trigger(-2.6, -1.1, st=BLK)
    m.pgrip(-4.6, -1.1, P('#24262e', knurl=True), L=5.2, ang=14)
    m.fixed_stock(-7.0, 2.0, 10.4, orange, pad=RUBBER, h=4.8, d=3.0, comb=dk)
    m.bipod(19.0, 0.6, st=BLK2, L=5.6)
    m.bolt(0.0, 4.6, 2.4, 1.8, st=CHROME, h=1.4, knob=dk)
    return m


def lmg_avalanche():
    """Avalanche: arctic camo heavy LMG with a big drum and gold trim."""
    m = G('lmg_avalanche', seed=162, res=4, hx=(-18, 26))
    snow = P('#e8eef4', pat='camo', camo=['#a8c8e0', '#ffffff', '#7a98b8', '#cfdce8'], camoScale=2.4)
    navy = P('#2a3a50')
    m.bx(-7.0, 7.0, 0.8, 4.0, 3.8, dict(snow, sdec=[(0, 0.86, 1, 0.94, '#ffcf3a')]))   # upper receiver
    m.bx(-6.4, 3.6, -1.2, 0.9, 3.4, snow)                                   # lower
    m.bx(-2.0, 3.0, 3.9, 5.0, 4.0, GOLD)                                    # feed cover
    m.b(0.7, 0.7, 4.0, 2.8, 4.5, 0, CHROME)                                  # hinge
    m.cyl_x(13, 2.0, 13.5, 1.8, 0, P('#7a98b8', vents=vents('#1a2636', w=2, h=2, gx=2, gy=1, mx=1, my=1)))   # shroud
    m.cyl_x(0.7, 2.1, 7.35, 1.8, 0, navy)
    m.cyl_x(0.7, 2.1, 19.65, 1.8, 0, navy)
    m.cyl_x(4.6, 0.8, 22.3, 1.8, 0, STEEL)
    m.b(3.2, 2.6, 2.6, 25.8, 1.8, 0, dict(GOLD, bore=True, sdec=[(0.2, 0.3, 0.4, 0.7, '#5a3a08'), (0.6, 0.3, 0.8, 0.7, '#5a3a08')]))
    m.scope(1.0, 4.0, 8, 2.0, navy, lens='#3ad8ff', ring=GOLD, h=1.0)
    m.drum(3.2, -3.4, 7.6, 4.0, snow, hub=GOLD, ring=glow('#3ad8ff'))
    m.trigger(-2.6, -1.2, st=GOLD, trig=BLK2)
    m.pgrip(-4.6, -1.1, P('#2a3a50', knurl=True), L=5.2, ang=14, cap=GOLD)
    m.b(3.4, 2.6, 2.6, 13.0, -1.4, 0, navy)
    m.b(3.8, 0.6, 2.9, 13.0, -2.9, 0, GOLD)
    m.fixed_stock(-7.0, 2.0, 10.4, snow, pad=GOLD, h=4.9, d=3.0, comb=navy)
    m.bipod(19.0, -0.2, st=navy, L=5.4)
    m.bolt(-0.4, 4.4, 2.3, 1.9, st=CHROME, h=1.4, knob=GOLD)
    return m


# ------------------------------------------------------------ CLASSIC IDS (remastered)

def rifle():
    """Block Rifle: the starter rifle, two-tone with a collapsible stock."""
    m = G('rifle', seed=171, res=4, hx=(-16, 23))
    body = P('#3a4250')
    blue = P('#4a6a8a')
    m.ar_body(body, body, bolt_st=CHROME)
    m.handguard(7.0, 16.0, -0.3, 3.0, 3.2, dict(blue, vents=vents('#1c2430', w=2, h=1, gx=2, gy=2)), cap=BLK2)
    m.cyl_x(5.1, 0.6, 18.55, 1.2, 0, STEEL)
    m.brake(22.4, 1.2)
    m.rail(-5.3, 15.8, 3.1)
    m.red_dot(1.0, 3.5, lens='#3ae0ff')
    m.iron_front(14.6, 3.5, h=1.2)
    m.mag(3.6, -0.6, 6.0, P('#24262e', sdec=[(0, 0.3, 1, 0.38, '#4a6a8a')]), ang=-10)
    m.trigger(-0.6, -0.7)
    m.pgrip(-2.6, -0.6, RUBBER, L=5.4, ang=14)
    m.b(2.4, 3.0, 2.2, 10.2, -1.6, 0, P('#24262e'))                          # vertical foregrip
    m.ar_stock(-6.0, 1.6, 8.6, blue, pad=RUBBER)
    return m


def shotgun():
    """Boom Shotgun: wood and steel pump gun."""
    m = G('shotgun', seed=172, res=4, hx=(-16, 22))
    steel = P('#4a4e58', chrome=True, sdec=[(0.1, 0.2, 0.9, 0.28, '#c8ccd4')])
    m.bx(-4.5, 4.5, -0.5, 3.0, 3.0, steel)                                  # receiver
    m.bx(-4.2, 4.2, 2.9, 3.4, 2.4, P('#4a4e58', chrome=True))
    m.bx(-0.6, 3.6, -0.65, -0.4, 2.0, PORT, bevel=0)                        # loading port
    m.port(0.0, 3.6, 2.0, 1.5, h=1.3)
    m.cyl_x(16.5, 0.9, 12.75, 2.4, 0, dict(STEEL, bore=True))               # barrel 4.5..21
    m.cyl_x(12.0, 0.75, 10.5, 0.6, 0, P('#3a3d46'))
    m.bx(16.0, 16.9, 0.0, 3.0, 2.0, P('#3a3d46'))                           # barrel clamp
    m.pump(5.6, 12.4, 0.7, 2.6, 3.2, WOOD, groove='#5a3418')
    m.b(0.8, 0.8, 0.8, 20.4, 3.5, 0, CHROME)                                # bead
    m.trigger(-1.2, -0.5)
    for i in range(3):
        m.b(0.9, 2.2, 0.8, -2.4 + i * 1.15, 1.6, -1.8, P('#3a8ad8', sdec=[(0, 0.68, 1, 1, '#e8b440')]), bevel=0.15)
    m.pgrip(-3.2, -0.4, DWOOD, L=5.0, ang=14)
    m.fixed_stock(-4.5, 1.4, 10.4, WOOD, pad=RUBBER, h=4.2, d=2.7)
    m.sight = (0.0, 3.5)
    return m


def sniper():
    """Laser Sniper: green chassis bolt rifle with a cyan scope."""
    m = G('sniper', seed=173, res=4, hx=(-18, 30))
    grn = P('#2e6a4a', sdec=[(0.1, 0.75, 0.9, 0.83, '#5ae09a')])
    m.bx(-3.6, 6.5, -0.4, 2.8, 2.8, grn)                                    # receiver
    m.bx(-5.6, -3.4, -0.4, 0.8, 2.6, grn)                                   # tang
    m.handguard(6.5, 16.0, -0.6, 2.2, 3.0, P('#24503a', vents=vents('#10241a', w=3, h=1, gx=1, gy=2)))
    m.cyl_x(13.2, 0.6, 22.4, 1.4, 0, BLK2)                                  # barrel 15.8..29
    m.brake(29.6, 1.4)
    m.scope(1.5, 2.8, 13, 2.3, P('#1c1e25'), lens='#3ae0ff', h=1.0)
    m.mag(2.8, -0.4, 3.4, BLK, w=2.6, ang=0)
    m.trigger(-1.4, -0.5)
    m.pgrip(-3.4, -0.4, RUBBER, L=5.0, ang=12)
    m.fixed_stock(-5.4, 1.0, 9.6, grn, pad=RUBBER, h=4.2, comb=P('#24503a'))
    m.bipod(14.0, -0.6, L=5.0)
    m.lever(-3.0, 1.2, 1.4, 1.4, st=CHROME, knob=BLK2, shroud=BLK2)
    return m


def blaster():
    """Goo Blaster: bubbly water-gun style blaster with a goo tank."""
    m = G('blaster', seed=174, res=4, hx=(-12, 16))
    blue = P('#3fb8ff', sdec=[(0.1, 0.15, 0.9, 0.25, '#bff4ff'), (0.1, 0.75, 0.9, 0.82, '#1f5ab0')])
    dk = P('#1f5ab0')
    m.bx(-6.0, 7.0, -1.1, 3.1, 3.4, blue)                                   # body
    m.bx(-5.6, 6.6, 3.0, 3.5, 2.8, P('#3fb8ff'))                            # top edge
    m.cyl_x(5.0, 1.3, 9.0, 1.4, 0, P('#e6eaf0'))
    for x in (7.4, 9.2, 11.0):
        m.cyl_x(0.7, 1.55, x, 1.4, 0, P('#3fb8ff'))
    m.cyl_x(1.6, 1.7, 12.4, 1.4, 0, P('#1f5ab0', bore=True))
    m.g(0.3, 1.8, 1.8, 13.3, 1.4, 0, glow('#7cff6a', lens=('right', 'left')))
    m.g(4.0, 4.0, 3.6, 0.0, 5.3, 0, glow('#6ad83a', sdec=[(0.15, 0.15, 0.3, 0.7, '#e0ffc8')]))   # goo tank
    m.b(4.6, 0.8, 4.2, 0.0, 3.3, 0, P('#e6eaf0'))
    m.b(4.6, 0.8, 4.2, 0.0, 7.5, 0, P('#e6eaf0'))
    for x in (-1.9, 1.9):
        m.b(0.5, 3.6, 0.5, x, 5.4, -1.9, P('#e6eaf0'))                       # tank cage
    m.trigger(-1.6, -1.1, st=dk)
    m.pgrip(-3.6, -1.1, P('#1f5ab0', knurl=True), L=5.4, ang=14)
    m.bx(-9.5, -5.8, -0.9, 2.3, 2.8, dk)                                    # stub stock
    m.bx(-9.9, -9.0, -1.2, 2.6, 3.0, P('#e6eaf0'))
    m.vent_bolt(2.4, 6.2, 1.0, 1.7, dk, '#7cff6a', h=1.6)
    return m


def heavy_blaster():
    """Heavy Blaster: chunky goo cannon."""
    m = G('heavy_blaster', seed=175, res=4, hx=(-12, 16))
    grn = P('#4fbf3a', sdec=[(0.1, 0.15, 0.9, 0.24, '#c8ff9a'), (0.1, 0.75, 0.9, 0.82, '#2e8a1d')])
    dk = P('#2e8a1d')
    m.bx(-6.0, 6.0, -2.0, 4.0, 5.0, grn)                                    # body
    m.bx(-5.6, 5.6, 3.9, 4.4, 4.2, P('#4fbf3a'))
    m.bx(-6.6, -5.8, -1.6, 3.6, 4.4, P('#e6eaf0'))                          # rear plate
    m.cyl_x(6.0, 2.3, 8.8, 1.2, 0, dk)
    for x in (7.0, 9.0, 11.0):
        m.cyl_x(0.8, 2.6, x, 1.2, 0, P('#4fbf3a'))
    m.cyl_x(1.8, 2.8, 12.4, 1.2, 0, P('#e6eaf0', bore=True))
    m.g(0.3, 3.2, 3.2, 13.4, 1.2, 0, glow('#7cff6a', lens=('right', 'left')))
    m.g(5.0, 5.0, 5.0, -1.0, 6.4, 0, glow('#6ad83a', sdec=[(0.15, 0.15, 0.3, 0.7, '#e8ffd0')]))
    m.b(5.6, 1.0, 5.6, -1.0, 3.9, 0, P('#e6eaf0'))
    m.b(5.6, 1.0, 5.6, -1.0, 9.0, 0, P('#e6eaf0'))
    for x in (-3.4, 1.4):
        m.b(0.6, 4.4, 0.6, x, 6.4, -2.5, P('#e6eaf0'))                       # tank cage
    m.trigger(-3.0, -2.0, st=dk)
    m.pgrip(-5.0, -2.0, P('#2e8a1d', knurl=True), L=5.4, ang=14)
    m.b(3.6, 3.0, 3.2, 8.0, -2.0, 0, dk)
    m.b(4.0, 0.6, 3.5, 8.0, -3.6, 0, P('#e6eaf0'))
    m.vent_bolt(1.0, 5.4, 1.4, 2.5, dk, '#7cff6a', h=2.2)
    return m


def minigun():
    """Last-stand minigun: spinning barrel cluster, hazard orange body."""
    m = G('minigun', seed=176, res=4, hx=(-10, 22))
    org = P('#ff8a2a', sdec=[(0.05, 0.12, 0.95, 0.2, '#ffd23f'), (0.05, 0.8, 0.95, 0.88, '#a8401a')])
    m.b(10, 7.0, 6.0, -3.0, 0.5, 0, org)
    m.cyl_x(3.0, 2.6, 3.0, 0.8, 0, P('#3a3d46', vents={'c': '#14161c', 'w': 1, 'h': 1, 'gx': 1, 'gy': 1, 'mx': 1, 'my': 1}))
    for i in range(6):
        a = i / 6 * math.pi * 2
        m.cyl_x(14, 0.6, 11.5, 0.8 + math.cos(a) * 1.7, math.sin(a) * 1.7, STEEL, part='barrels')
    for x in (5.0, 10.0, 15.0):
        m.cyl_x(1.2, 2.6, x, 0.8, 0, BLK2, part='barrels')
    m.cyl_x(1.6, 2.7, 18.6, 0.8, 0, P('#ff8a2a'), part='barrels')
    m.m.pivot('barrels', 0, 0.8, 0)
    m.b(6, 6, 4, -3.0, -5.0, 3.5, P('#5a6a3a', sdec=[(0.1, 0.15, 0.9, 0.3, '#ffd23f')]))
    for k in range(5):
        m.b(1, 2, 1, -1 + k * 0.4, -1.6 + k * 0.5, 2.6, BRASS, rot=(0, 0, 30))
    m.grip(-6.5, -2.8, RUBBER, L=5.0, ang=10)
    m.b(6, 1.2, 1.2, -3.0, 4.6, 0, BLK2)
    for x in (-5.5, -0.5):
        m.b(1.2, 1.6, 1.2, x, 3.8, 0, BLK2)
    return m


GUNS = {
    'pistol_pip': pistol_pip, 'pistol_hornet': pistol_hornet, 'pistol_ironclad': pistol_ironclad, 'pistol_sunburst': pistol_sunburst,
    'smg_buzz': smg_buzz, 'smg_viper': smg_viper, 'smg_stingray': smg_stingray, 'smg_hypernova': smg_hypernova,
    'ar_trailblazer': ar_trailblazer, 'ar_bulldog': ar_bulldog, 'ar_tempest': ar_tempest, 'ar_aurora': ar_aurora, 'ar_prism': ar_prism,
    'dmr_longhorn': dmr_longhorn, 'dmr_peregrine': dmr_peregrine,
    'sniper_nightjar': sniper_nightjar, 'sniper_starpiercer': sniper_starpiercer,
    'sg_barnstormer': sg_barnstormer, 'sg_twinfang': sg_twinfang, 'sg_thunderclap': sg_thunderclap,
    'lmg_bricklayer': lmg_bricklayer, 'lmg_avalanche': lmg_avalanche,
    'rifle': rifle, 'shotgun': shotgun, 'sniper': sniper, 'blaster': blaster, 'heavy_blaster': heavy_blaster, 'minigun': minigun,
}


# ------------------------------------------------------------ preview renders

def snap(objs, path, side=1, ortho=None, size=(560, 300)):
    """Orthographic 3/4 view. side=+1 shows the right (+z) side with the muzzle
    to the right; side=-1 the left side (what first person sees)."""
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for v in o.bound_box:
            w = o.matrix_world @ Vector(v)
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
    c = (mn + mx) / 2
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = ortho or max(mx.x - mn.x, (mx.z - mn.z) * size[0] / size[1]) * 1.12
    d = 10
    # three +z = Blender -Y. Camera on the -Y side (gun's right) or +Y (left).
    cam.location = c + Vector((d * 0.28 * side, -d * side, d * 0.38))
    tgt = bpy.data.objects.new('t', None)
    sc.collection.objects.link(tgt)
    tgt.location = c
    con = cam.constraints.new('TRACK_TO')
    con.target = tgt
    sc.camera = cam
    for rot, e in [((50, 10, 30), 3.0), ((65, 0, -150), 1.2), ((-40, 0, 90), 0.6)]:
        li = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
        li.data.energy = e
        li.rotation_euler = tuple(math.radians(a) for a in rot)
        sc.collection.objects.link(li)
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.22, 0.3, 0.45, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def export(path, objs):
    # Lossless WebP textures (three's GLTFLoader reads EXT_texture_webp).
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_animations=False, export_cameras=False, export_lights=False,
                              export_image_format=IMG_FORMAT, export_image_quality=100, export_extras=True)


IMG_FORMAT = os.environ.get('GUNS_IMG', 'WEBP')


def build_one(k, fn):
    for atlas in (512, 1024):
        ATLAS[0] = atlas
        try:
            g = fn()
            break
        except RuntimeError as e:
            if 'atlas full' not in str(e):
                raise
    objs = g.m.build()
    for o in objs:
        for key, val in g.extras.get(o.name, {}).items():
            o[key] = val
    if g.mx > -1e8:
        e = bpy.data.objects.new('muzzle', None)
        e.location = blocky.tb(g.mx, g.my, 0)
        bpy.context.scene.collection.objects.link(e)
        objs.append(e)
    for name, pt in (('sight', g.sight), ('grip', g.gripPt), ('eject', g.ejectPt)):
        if pt:
            e = bpy.data.objects.new(name, None)
            e.location = blocky.tb(pt[0], pt[1], pt[2] if len(pt) > 2 else 0)
            bpy.context.scene.collection.objects.link(e)
            objs.append(e)
    return g, objs


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    want = [a for a in argv if not a.startswith('--')]
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(PREV, exist_ok=True)
    for k, fn in GUNS.items():
        if want and k not in want:
            continue
        g, objs = build_one(k, fn)
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == 'MESH')
        print(f'GUN {k}: atlas={ATLAS[0]} tris={tris} parts={sorted(o.name for o in objs)}')
        export(os.path.join(OUT, f'{k}.glb'), objs)
        if '--noprev' not in argv:
            orth = None if '--zoom' in argv else 3.1        # --zoom: fit each gun to the frame
            snap(objs, os.path.join(PREV, f'{k}_R.png'), side=1, ortho=orth, size=(560, 300))
            if '--left' in argv:
                snap(objs, os.path.join(PREV, f'{k}_L.png'), side=-1, ortho=orth, size=(560, 300))
