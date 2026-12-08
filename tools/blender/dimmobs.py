# Survival dimension creatures, same painted-block style as survival.py:
#   Ember Depths: ember_wisp (fire spirit with orbiting rods), charred (burnt
#   bone warrior), lava_slime (crusted molten blob), magma_golem (striding
#   basalt brute with lava seams).
#   Far Isles: void_dragon (the boss), heart_crystal, shellbox, void_walker.
# Run: Blender -b --python tools/blender/dimmobs.py -- [kind ...]
#
# Boxes made with glow=True get a second material whose emission is the
# texture itself, so they shine in the dark (bright pixels glow, dark pixels
# stay dark). The game keeps that as an emissive map (glb.js prep).
#
# Parts: the usual contract (head, jaw, tail, wingL/R, legFL/FR/BL/BR,
# armL/armR) plus a few of our own that dimensions.js animates by name:
# core, rods (wisp), lid, inner (shellbox), shell1, shell2 (crystal),
# neck, tail2, wingL2/wingR2 (dragon). The creature faces -z; armL is at +x.
import os
import sys

import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(__file__))
from blocky import Creature, run, tb  # noqa: E402
from survival import sty, on, chain, C, eye, seg, hline, speckle, strokes, OUT  # noqa: E402

PREV = os.environ.get('BP_PREV', '/tmp/bpt/dimmobs/blender')


class GlowCreature(Creature):
    """Creature whose boxes can glow (emission = their own painted texture)."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.glowing = set()

    def box(self, part, w, h, d, x, y, z, style, rot=(0, 0, 0), bevel=0.1, inflate=0.0, glow=False):
        o = super().box(part, w, h, d, x, y, z, style, rot=rot, bevel=bevel, inflate=inflate)
        if glow:
            self.glowing.add(o.name)
        return o

    def build(self):
        mat = self.material()
        gmat = mat.copy()
        gmat.name = f'{self.name}_glow'
        nt = gmat.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
        emit = bsdf.inputs.get('Emission Color') or bsdf.inputs.get('Emission')
        nt.links.new(tex.outputs['Color'], emit)
        if bsdf.inputs.get('Emission Strength'):
            bsdf.inputs['Emission Strength'].default_value = 1.0
        dg = bpy.context.evaluated_depsgraph_get()
        parts = {}
        for part, o in self.boxes:
            glow = o.name in self.glowing
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            o.modifiers.clear()
            old = o.data
            o.data = me
            bpy.data.meshes.remove(old)
            for p in o.data.polygons:
                p.use_smooth = True
            o.data.materials.clear()
            o.data.materials.append(gmat if glow else mat)
            parts.setdefault(part, []).append(o)
        objs = []
        for part, lst in parts.items():
            bpy.ops.object.select_all(action='DESELECT')
            for o in lst:
                o.select_set(True)
            bpy.context.view_layer.objects.active = lst[0]
            if len(lst) > 1:
                bpy.ops.object.join()
            o = bpy.context.view_layer.objects.active
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            p = tb(*self.pivots.get(part, (0, 0, 0)), self.k)
            o.data.transform(Matrix.Translation(-p))
            o.location = p
            o.name = part
            o.data.name = f'{self.name}_{part}'
            objs.append(o)
        return objs


# ------------------------------------------------------------ paint helpers

def cracks(c, n=None, k=1.0):
    """Branching glowing cracks over a dark crust."""
    col = C(c)

    def p(f, base):
        cnt = n or max(2, (f.W * f.H) // 50)
        for _ in range(cnt):
            x, y = f.r.randrange(f.W), f.r.randrange(f.H)
            for _ in range(f.r.randrange(3, 8)):
                f.set(x, y, col, k)
                f.set(x + 1, y, col * 0.75, 0.5 * k)
                x += f.r.choice([-1, 0, 1])
                y += f.r.choice([0, 1, 1])
    return p


def stars(n=14, c='#e8d8ff'):
    def p(f, base):
        for _ in range(max(2, (f.W * f.H) // n)):
            x, y = f.r.randrange(f.W), f.r.randrange(f.H)
            f.set(x, y, C(c), 0.7 if f.r.random() < 0.7 else 1.0)
    return p


def flame(f, base):
    """Flame tongue: bright core going up, darker orange edges."""
    W, H = f.W, f.H
    for y in range(H):
        t = y / max(1, H - 1)
        for x in range(W):
            e = abs(x - (W - 1) / 2) / max(1, W / 2)
            if e > 0.55 + 0.3 * t:
                f.mul(x, y, 0.82)
    f.rect(W // 2 - max(1, W // 6), H // 3, max(2, W // 3), H - H // 3, C('#fff6b0'), 0.7)


def scales(k=0.82, step=3):
    def p(f, base):
        for y in range(0, f.H, step):
            off = (y // step) % 2 * 2
            for x in range(off, f.W, 4):
                f.mul(x, y + 1, k)
                f.mul(x + 1, y + 2, k)
                f.mul(x + 2, y + 2, k)
                f.mul(x + 3, y + 1, k)
                f.mul(x + 1, y, 1.1)
    return p


def plates(c, step=3):
    """Belly plates: horizontal light bands with a dark seam."""
    def p(f, base):
        if f.name in ('bottom', 'front'):
            for y in range(0, f.H, step):
                hline(f, 0, f.W, y, C(c) * 0.75)
    return p


# ------------------------------------------------------------ Ember Depths

def ember_wisp():
    m = GlowCreature('ember_wisp', res=3, atlas=1024, seed=901)
    rock, dark = '#5a2a1a', '#2a1410'

    def face(f, base):
        if f.name == 'front':
            W, H = f.W, f.H
            f.rect(3, 8, 6, 3, C('#1a0806'))
            f.rect(W - 9, 8, 6, 3, C('#1a0806'))
            f.rect(4, 9, 4, 2, C('#fff2a0'))
            f.rect(W - 8, 9, 4, 2, C('#fff2a0'))
            f.rect(W // 2 - 4, H - 7, 8, 2, C('#1a0806'))
            for x in range(W // 2 - 3, W // 2 + 4, 2):
                f.set(x, H - 6, C('#ffb43a'))
    # Head: a molten rock skull split by glowing cracks.
    m.box('head', 8, 8, 8, 0, 17, 0, sty(rock, mottle=True, paint=chain(cracks('#ffa040', k=0.95), face), outline=0.7))
    m.box('head', 9, 2, 9, 0, 13.6, 0, sty(dark, paint=cracks('#ff7a2a', 3)))
    # Flame crown (glows).
    for (x, z, w, h) in ((0, 0, 5, 6), (-2.6, 1.5, 2.6, 4), (2.6, -1, 2.6, 4.6), (0.5, 2.6, 2.4, 3.6), (-1.2, -2.6, 2.2, 3.4)):
        m.box('head', w, h, w, x, 21 + h / 2 - 0.4, z, sty('#ff9a2a', noise=0.05, paint=flame), glow=True, bevel=0.2)
    m.box('head', 2.2, 2.6, 2.2, 0.4, 27.4, 0.2, sty('#ffe26a', noise=0.03), glow=True, bevel=0.2)
    m.pivot('head', 0, 13, 0)
    # Glowing core under the head, in a cage of dark ribs.
    m.box('core', 5.5, 5.5, 5.5, 0, 9.5, 0, sty('#ffd04a', noise=0.06, paint=lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#fff4b8'), 0.6)), glow=True, bevel=0.25)
    m.pivot('core', 0, 9.5, 0)
    for s in (-1, 1):
        m.box('body', 1.2, 7, 1.2, s * 3.4, 9.6, -3.4, sty(dark, paint=cracks('#ff6a1a', 1)))
        m.box('body', 1.2, 7, 1.2, s * 3.4, 9.6, 3.4, sty(dark, paint=cracks('#ff6a1a', 1)))
    m.box('body', 8, 1.2, 8, 0, 6.2, 0, sty(dark, paint=cracks('#ff6a1a', 2)))
    # Flame tail below the core (glows, sways).
    m.box('tail', 4.5, 4, 4.5, 0, 4.4, 0, sty('#ff7a1a', noise=0.06, paint=flame), glow=True, bevel=0.25)
    m.box('tail', 3, 3.5, 3, 0.6, 1.8, 0.4, sty('#ff5a12', noise=0.06, paint=flame), glow=True, bevel=0.25)
    m.box('tail', 1.6, 2, 1.6, -0.4, 0.2, -0.3, sty('#e8400e', noise=0.06), glow=True, bevel=0.25)
    m.pivot('tail', 0, 6.5, 0)
    # Six floating rods around the core: dark iron with glowing ends.
    import math
    for i in range(6):
        a = i / 6 * math.tau
        x, z = math.cos(a) * 7.5, math.sin(a) * 7.5
        y = 9 if i % 2 == 0 else 13
        m.box('rods', 1.6, 7, 1.6, x, y, z, sty('#3a2a26', mottle=True, paint=on('front', 'back', 'left', 'right')(lambda f, b: [f.rect(0, yy, f.W, 1, b * 1.5) for yy in range(2, f.H, 5)])))
        m.box('rods', 1.9, 1.4, 1.9, x, y + 4, z, sty('#ffb43a', noise=0.04), glow=True, bevel=0)
        m.box('rods', 1.9, 1.2, 1.9, x, y - 3.9, z, sty('#ff7a1a', noise=0.04), glow=True, bevel=0)
    m.pivot('rods', 0, 11, 0)
    return m


def charred():
    m = GlowCreature('charred', res=3, atlas=1024, seed=911)
    BN, BD, EM = '#3c3432', '#2a2422', '#ff7a1a'
    bone = sty(BN, mottle=True, noise=0.1, outline=0.7, paint=cracks('#c8501a', 1, 0.7))
    knob = sty(BD, noise=0.08)
    s16 = 1.06     # a bit taller than the Overworld skeleton (2.1 blocks)
    for part, s in (('legFL', 1), ('legFR', -1)):
        x = s * 2.2
        m.box(part, 2.8, 2.6, 2.8, x, 12.4 * s16, 0, knob)
        seg(m, part, (x, 12.3 * s16, 0), (x, 7 * s16, 0), 2.1, bone, over=0.6)
        m.box(part, 2.8, 2.2, 2.8, x, 6.8 * s16, 0, knob)
        seg(m, part, (x, 6.8 * s16, 0), (x, 1.7, 0), 1.9, bone, over=0.6)
        m.box(part, 3, 1.5, 4.4, x, 0.75, -0.6, sty(BD, paint=on('front')(lambda f, b: [f.rect(xx, 0, 1, f.H, C('#141010')) for xx in range(2, f.W - 1, 3)])))
        m.pivot(part, x, 12.8 * s16, 0)
    # Pelvis, spine, ribs around a glowing ember heart.
    m.box('body', 7.4, 2.8, 3.8, 0, 13.6 * s16, 0.2, sty(BN, mottle=True))
    m.box('body', 1.9, 11.5, 1.9, 0, 19.4 * s16, 1.3, sty(BN, mottle=True, paint=lambda f, b: [hline(f, 0, f.W, y, C(BD)) for y in range(1, f.H, 3)]))
    m.box('body', 3.2, 3.2, 2.4, 0, 19.6 * s16, 0, sty('#ffb43a', noise=0.06, paint=lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#fff0a0'), 0.7)), glow=True, bevel=0.3)
    for i, y in enumerate((16.6, 18.6, 20.6, 22.4)):
        w = 6.4 + i * 0.6
        rib = sty(BN, noise=0.08, outline=0.68)
        y *= s16
        m.box('body', w / 2 - 0.6, 1.2, 1.2, -w / 4 - 0.6, y, -2, rib)
        m.box('body', w / 2 - 0.6, 1.2, 1.2, w / 4 + 0.6, y, -2, rib)
        for s in (-1, 1):
            m.box('body', 1.2, 1.2, 4.2, s * w / 2, y, 0, rib)
        m.box('body', w, 1.2, 1.2, 0, y, 2, rib)
    m.box('body', 11, 1.8, 2.6, 0, 24.4 * s16, 0.3, sty(BN, mottle=True))
    # Scorched shoulder plate on the left.
    m.box('body', 4.2, 2.2, 4.6, 5.4, 25.4 * s16, 0.3, sty('#4a3a34', mottle=True, paint=lambda f, b: f.rect(0, f.H - 1, f.W, 1, C(EM) * 0.8)), rot=(0, 0, -12))

    def skull(f, base):
        if f.name == 'front':
            W, H = f.W, f.H
            f.rect(2, 7, 8, 7, C('#141010'))
            f.rect(W - 10, 7, 8, 7, C('#141010'))
            f.rect(4, 9, 4, 3, C(EM))
            f.rect(W - 8, 9, 4, 3, C(EM))
            f.rect(5, 9, 2, 2, C('#fff0a0'))
            f.rect(W - 7, 9, 2, 2, C('#fff0a0'))
            f.rect(W // 2 - 1, 15, 2, 3, C('#141010'))
            for x in range(4, W - 4, 2):
                f.rect(x, H - 3, 1, 3, C('#d8c8a0') * 0.55)
    m.box('head', 8.4, 7.6, 8.4, 0, 30.4 * s16, 0, sty('#4a403c', mottle=True, noise=0.1, paint=chain(cracks('#e0601a', 2, 0.8), skull), outline=0.7))
    m.box('head', 7, 2.3, 6.8, 0, 26 * s16, -0.6, sty('#3a3230', paint=on('front')(lambda f, b: [f.rect(x, 0, 1, 2, C('#d8c8a0') * 0.5) for x in range(2, f.W - 2, 2)])))
    # Glowing eye embers poke out of the sockets.
    for s in (-1, 1):
        m.box('head', 1.6, 1.2, 0.5, s * 2.2, 30.6 * s16, -4.3, sty('#ffb43a', noise=0.02), glow=True, bevel=0)
    # Ember horns.
    for s in (-1, 1):
        m.box('head', 1.4, 3.6, 1.4, s * 3.2, 34.2 * s16, 0.6, sty('#2a2220', paint=lambda f, b: f.rect(0, 0, f.W, 2, C(EM))), rot=(-15, 0, s * -18))
    m.pivot('head', 0, 26.4 * s16, 0)
    for part, s in (('armL', 1), ('armR', -1)):
        x = s * 5.8
        m.box(part, 2.8, 2.6, 2.8, x, 24 * s16, 0.3, knob)
        seg(m, part, (x, 24 * s16, 0.3), (x, 18 * s16, 0.3), 2, bone, over=0.6)
        m.box(part, 2.6, 2.2, 2.6, x, 18 * s16, 0.3, knob)
        seg(m, part, (x, 17.8 * s16, 0.3), (x, 12.6 * s16, 0.3), 1.8, bone, over=0.6)
        m.box(part, 2.8, 2.8, 2.8, x, 11.4 * s16, 0.3, sty(BD, paint=on('front', 'left', 'right')(lambda f, b: [f.rect(xx, f.H - 3, 1, 3, C('#141010')) for xx in range(1, f.W, 2)])))
        m.pivot(part, x, 24 * s16, 0.3)
    # Obsidian cleaver in the right hand, glowing edge. Hangs down along the
    # arm; the attack pose swings the arm forward.
    x = -5.8
    m.box('armR', 1.6, 3.2, 1.6, x, 11.4 * s16, -1.6, sty('#4a3020', paint=lambda f, b: [f.rect(0, y, f.W, 1, b * 1.4) for y in range(0, f.H, 2)]))
    m.box('armR', 1.0, 3, 5.4, x, 11.2 * s16, -4.6, sty('#1e1626', mottle=True, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#7a5aa8'))))
    m.box('armR', 1.2, 12, 4, x, 4.6 * s16, -4.8, sty('#1e1626', mottle=True, paint=on('left', 'right')(lambda f, b: [f.rect(1, y, 1, 1, C('#5a3a8a')) for y in range(2, f.H, 4)])))
    m.box('armR', 1.3, 12, 0.8, x, 4.6 * s16, -7.1, sty('#ff9a3a', noise=0.04), glow=True, bevel=0)
    return m


def lava_slime():
    m = GlowCreature('lava_slime', res=2.5, atlas=1024, seed=921)
    # Molten core (glows) wrapped in loose crust plates with gaps between them.
    m.box('body', 13.5, 13.5, 13.5, 0, 7, 0, sty('#ff8a1a', noise=0.08, paint=lambda f, b: [f.rect(f.r.randrange(f.W), f.r.randrange(f.H), 2, 2, C('#ffe27a'), 0.8) for _ in range(f.W * f.H // 18)]), glow=True, bevel=0.2)
    crust = sty('#3a2420', mottle=True, outline=0.66, paint=cracks('#ff6a1a', None, 0.55))

    def face(f, base):
        if f.name == 'front':
            W, H = f.W, f.H
            eye(f, 4, 6, 6, 5, '#ffe23a', glow=True, out='#140806')
            eye(f, W - 10, 6, 6, 5, '#ffe23a', glow=True, out='#140806')
            f.rect(W // 2 - 6, 15, 12, 3, C('#140806'))
            for x in range(W // 2 - 5, W // 2 + 6, 2):
                f.set(x, 15, C('#ff9a3a'))
    # Top cap, a front face plate and broken side plates.
    m.box('body', 15, 3.5, 15, 0, 13, 0, crust, bevel=0.2)
    m.box('body', 14.6, 9, 1.6, 0, 8.5, -7.2, sty('#3a2420', mottle=True, outline=0.66, paint=chain(cracks('#ff6a1a', 3, 0.5), face)), bevel=0.15)
    for (x, z, w, d, y, h) in ((7.2, -2, 1.6, 8, 9, 7), (-7.2, 2.5, 1.6, 7, 8, 8), (7.2, 5, 1.6, 4, 4, 5), (-7.2, -4.5, 1.6, 4, 4.5, 6),
                               (0, 7.2, 10, 1.6, 9, 6), (-4.5, 7.2, 5, 1.6, 3.5, 4), (4, 7.2, 5, 1.6, 3, 4)):
        m.box('body', w, h, d, x, y, z, crust, bevel=0.15)
    m.box('body', 15, 1.6, 15, 0, 0.8, 0, sty('#2a1a16', paint=cracks('#ff6a1a', 4, 0.5)), bevel=0.2)
    # Molten drips on the sides.
    for (x, z, h) in ((-4, -7.6, 2.6), (5, -7.6, 1.8), (7.6, 1.5, 2.2), (-7.6, -1, 2.4)):
        m.box('body', 1.3 if abs(z) > 7 else 0.7, h, 0.7 if abs(z) > 7 else 1.3, x, 3.6 - h / 2, z, sty('#ffb43a', noise=0.04), glow=True, bevel=0)
    return m


def magma_golem():
    m = GlowCreature('magma_golem', res=2.4, atlas=1024, seed=931)
    rock = sty('#3e3230', mottle=True, outline=0.66, paint=cracks('#ff6a1a', None, 0.85))
    rock2 = sty('#4a3a34', mottle=True, outline=0.66, paint=cracks('#ff7a2a', None, 0.7))
    lava = sty('#ff8a1a', noise=0.06, paint=lambda f, b: [f.rect(f.r.randrange(f.W), f.r.randrange(f.H), 2, 1, C('#ffe27a'), 0.8) for _ in range(f.W * f.H // 10)])
    # Legs: thick stone pillars with a glowing knee seam.
    for part, s in (('legFL', 1), ('legFR', -1)):
        x = s * 4.2
        m.box(part, 6, 8, 6.4, x, 13, 0, rock)
        m.box(part, 5.2, 1.4, 5.6, x, 8.6, 0, lava, glow=True, bevel=0)
        m.box(part, 6.6, 7.5, 7, x, 4.2, -0.3, rock2)
        m.box(part, 7, 1.6, 8.4, x, 0.8, -0.8, sty('#2a2220', paint=on('front')(lambda f, b: [f.rect(xx, 0, 2, f.H, C('#141010')) for xx in range(1, f.W - 1, 4)])))
        m.pivot(part, x, 17, 0)
    # Torso: hips, a glowing lava belly and a huge boulder chest.
    m.box('body', 13, 4, 8, 0, 18.5, 0, rock2)
    m.box('body', 10, 6, 6.6, 0, 22.5, -0.4, lava, glow=True)
    m.box('body', 18, 10, 11, 0, 30, 0.6, rock)
    m.box('body', 9, 4, 1.2, 0, 31, -5.2, sty('#ffb43a', noise=0.05, paint=cracks('#fff2a0', 4, 0.9)), glow=True, bevel=0)
    for (x, y, z, w, h, d) in ((-5, 36, 2.5, 6, 3.5, 6), (4.5, 36.4, 1.5, 5, 4, 6), (0, 35.6, 5, 7, 3, 4)):
        m.box('body', w, h, d, x, y, z, rock2, bevel=0.2)
    # Small head sunk between the shoulders, eyes glowing.

    def face(f, base):
        if f.name == 'front':
            W, H = f.W, f.H
            f.rect(1, 3, W - 2, 5, C('#140c0a'))
            f.rect(2, 4, 4, 3, C('#ffd04a'))
            f.rect(W - 6, 4, 4, 3, C('#ffd04a'))
            f.rect(3, 4, 2, 1, C('#fff8c0'))
            f.rect(W - 5, 4, 2, 1, C('#fff8c0'))
            f.rect(W // 2 - 3, H - 4, 6, 2, C('#ff7a1a'))
    m.box('head', 8, 7, 7, 0, 38.6, -2.6, sty('#4a3c36', mottle=True, outline=0.66, paint=face))
    m.box('head', 9, 2.2, 8, 0, 42.4, -2.4, sty('#2e2624', paint=cracks('#ff6a1a', 2, 0.8)))
    m.box('head', 5.6, 1.2, 0.6, 0, 39.8, -6.2, sty('#ffcf4a', noise=0.02), glow=True, bevel=0)
    m.pivot('head', 0, 35.5, -1)
    # Arms: long and heavy, knuckles almost to the ground.
    for part, s in (('armL', 1), ('armR', -1)):
        x = s * 11.4
        m.box(part, 7, 7, 7, x, 33, 0.6, rock2)
        m.box(part, 5.6, 9, 5.6, x, 25, 0.6, rock)
        m.box(part, 4.8, 1.4, 4.8, x, 20, 0.6, lava, glow=True, bevel=0)
        m.box(part, 7, 8, 7, x, 15, 0.3, rock2)
        m.box(part, 7.4, 3, 7.6, x, 10, 0, sty('#2e2624', paint=chain(cracks('#ff6a1a', 2, 0.8), on('front')(lambda f, b: [f.rect(xx, f.H - 2, 1, 2, C('#ff8a2a')) for xx in range(1, f.W, 3)]))))
        m.pivot(part, x, 34, 0.6)
    return m


# ------------------------------------------------------------ Far Isles

def shellbox():
    m = GlowCreature('shellbox', res=2.6, atlas=1024, seed=941)
    V1, V2, V3 = '#6a3a8a', '#8a56b0', '#4a2a62'
    shell = sty(V1, mottle=True, outline=0.7, paint=lambda f, b: [hline(f, 1, f.W - 1, y, C(V2), 0.6) for y in range(2, f.H, 4)] if f.name != 'top' else
                [f.rect(2, 2, f.W - 4, f.H - 4, C(V2), 0.6), f.rect(4, 4, f.W - 8, f.H - 8, C(V1), 0.8)])
    # Base half.
    m.box('body', 16, 7, 16, 0, 3.5, 0, shell, bevel=0.12)
    m.box('body', 14.4, 1, 14.4, 0, 7.3, 0, sty(V3))
    for s in (-1, 1):
        for t in (-1, 1):
            m.box('body', 2.2, 2.2, 2.2, s * 7.2, 7.4, t * 7.2, sty('#e8dcf4', noise=0.04), bevel=0.2)
    # The soft creature inside: a pale blob with one big glowing eye.

    def blobface(f, base):
        if f.name == 'front':
            W = f.W
            f.rect(W // 2 - 4, 3, 8, 7, C('#1a2a1e'))
            f.rect(W // 2 - 3, 4, 6, 5, C('#4af08a'))
            f.rect(W // 2 - 1, 5, 2, 3, C('#0a1a10'))
            f.rect(W // 2 - 3, 4, 2, 1, C('#e8fff0'))
    m.box('inner', 9, 7, 9, 0, 8.5, 0, sty('#efe6d6', noise=0.05, paint=blobface), bevel=0.25)
    m.box('inner', 3, 2.4, 0.5, 0, 9.6, -4.6, sty('#6affa8', noise=0.02), glow=True, bevel=0)
    m.pivot('inner', 0, 8, 0)
    # Lid.
    m.box('lid', 16, 7, 16, 0, 11, 0, sty(V2, mottle=True, outline=0.7, paint=lambda f, b: [hline(f, 1, f.W - 1, y, C(V1), 0.6) for y in range(2, f.H, 4)] if f.name != 'top' else
                                         [f.rect(2, 2, f.W - 4, f.H - 4, C('#9a66c0'), 0.7), f.rect(f.W // 2 - 2, f.H // 2 - 2, 4, 4, C('#d8b0ff'))]), bevel=0.12)
    m.box('lid', 14.4, 1, 14.4, 0, 7.7, 0, sty(V3))
    m.box('lid', 6, 1.4, 6, 0, 15.1, 0, sty('#a878d0', paint=lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#d8b0ff'), 0.6)), bevel=0.2)
    m.box('lid', 2.4, 1.2, 2.4, 0, 16.2, 0, sty('#e8c8ff', noise=0.03), glow=True, bevel=0.2)
    m.pivot('lid', 0, 7.5, 6)
    return m


def heart_crystal():
    m = GlowCreature('heart_crystal', res=3, atlas=512, seed=951)
    # Built around the origin; the game floats and spins it over its pillar.
    m.box('core', 7, 7, 7, 0, 0, 0, sty('#ff5ad8', noise=0.05, paint=lambda f, b: [f.rect(1, 1, f.W - 2, f.H - 2, C('#ff9ae8'), 0.7), f.rect(2, 2, 2, 2, C('#ffffff'))]), glow=True, bevel=0.3)
    m.pivot('core', 0, 0, 0)
    # Inner cage: twelve bars on the edges of a cube.
    bar = sty('#e8c8ff', noise=0.04, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#ffffff')))
    E = 6.2
    for a in (-1, 1):
        for b in (-1, 1):
            m.box('shell1', 1.1, 2 * E + 1.1, 1.1, a * E, 0, b * E, bar, glow=True, bevel=0)
            m.box('shell1', 2 * E + 1.1, 1.1, 1.1, 0, a * E, b * E, bar, glow=True, bevel=0)
            m.box('shell1', 1.1, 1.1, 2 * E + 1.1, a * E, b * E, 0, bar, glow=True, bevel=0)
    m.pivot('shell1', 0, 0, 0)
    # Outer ring of shard points.
    shard = sty('#b070ff', noise=0.05, paint=lambda f, b: f.rect(f.W // 2 - 1, 0, 2, f.H, C('#e8c8ff'), 0.8))
    F = 10.5
    for (x, y, z, w, h, d) in ((0, F, 0, 2.4, 4.5, 2.4), (0, -F, 0, 2.4, 4.5, 2.4), (F, 0, 0, 4.5, 2.4, 2.4), (-F, 0, 0, 4.5, 2.4, 2.4), (0, 0, F, 2.4, 2.4, 4.5), (0, 0, -F, 2.4, 2.4, 4.5)):
        m.box('shell2', w, h, d, x, y, z, shard, glow=True, bevel=0.2)
    for (x, y, z) in ((1, 1, 1), (-1, 1, -1), (1, -1, -1), (-1, -1, 1)):
        m.box('shell2', 1.6, 1.6, 1.6, x * 7.6, y * 7.6, z * 7.6, sty('#ffb0f0', noise=0.03), glow=True, bevel=0)
    m.pivot('shell2', 0, 0, 0)
    return m


def void_walker():
    m = GlowCreature('void_walker', res=2.6, atlas=1024, seed=961)
    cloth = sty('#241a3a', mottle=True, outline=0.7, paint=stars(16))
    limb = sty('#2e2246', mottle=True, outline=0.7)
    # Long thin legs with pale bone shins and wrapped feet.
    for part, s in (('legFL', 1), ('legFR', -1)):
        x = s * 2.1
        m.box(part, 2.4, 11, 2.4, x, 17.5, 0, limb)
        m.box(part, 2.2, 2.2, 2.2, x, 12, 0, sty('#8a7aa8'))
        m.box(part, 2, 10, 2, x, 6.6, 0, sty('#c8bce0', noise=0.05, paint=lambda f, b: [f.rect(0, y, f.W, 1, b * 0.8) for y in range(1, f.H, 3)]))
        m.box(part, 2.6, 1.6, 4, x, 0.8, -0.8, sty('#1a1228'))
        m.pivot(part, x, 23, 0)
    # Narrow body with a hooded cowl and a glowing chest rune.
    m.box('body', 7, 4, 4, 0, 24.5, 0, cloth)
    m.box('body', 6, 11, 3.6, 0, 31, 0, cloth)
    m.box('body', 2.2, 3, 0.5, 0, 31.5, -2, sty('#7ae8ff', noise=0.03, paint=lambda f, b: [f.rect(f.W // 2, 0, 1, f.H, C('#e8ffff')), f.rect(0, f.H // 2, f.W, 1, C('#e8ffff'))]), glow=True, bevel=0)
    m.box('body', 9, 2.4, 5, 0, 36.8, 0.2, sty('#1a1228', mottle=True))
    # Tattered cloak strips down the back.
    for i, x in enumerate((-2.4, 0, 2.4)):
        m.box('body', 2, 10 + (i % 2) * 3, 0.8, x, 30 - (i % 2) * 1.5, 2.4, sty('#1a1228', paint=lambda f, b: [f.set(f.r.randrange(f.W), f.H - 1, b * 0.5) for _ in range(3)]))

    def mask(f, base):
        if f.name == 'front':
            W, H = f.W, f.H
            f.rect(1, H // 2 - 2, W - 2, 3, C('#0a0614'))
            f.rect(2, H // 2 - 1, W - 4, 1, C('#d08aff'))
            for y in range(H // 2 + 3, H - 1, 2):
                f.set(W // 2, y, C('#4a3a6a'))
    # Tall narrow head: a pale mask in a dark hood, a glowing visor slit.
    m.box('head', 6, 9, 6, 0, 42.6, 0, sty('#d8d0e8', noise=0.04, paint=mask, outline=0.75))
    m.box('head', 7, 10, 3.4, 0, 43.4, 1.8, sty('#1a1228', mottle=True))
    m.box('head', 7, 1.6, 7, 0, 48, 0.6, sty('#1a1228'))
    m.box('head', 5.2, 0.9, 0.5, 0, 42.6, -3.2, sty('#e0a0ff', noise=0.02), glow=True, bevel=0)
    # Shard halo hovering just above the hood (close enough to read as one creature).
    for (x, z, h) in ((-3.2, 0.8, 2.6), (0, -0.6, 3.4), (3.2, 0.8, 2.6)):
        m.box('head', 1.2, h, 1.2, x, 49.6 + h / 2, z, sty('#b070ff', noise=0.04, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#f0d8ff'))), glow=True, bevel=0)
    m.pivot('head', 0, 38, 0)
    # Very long arms with three long fingers.
    for part, s in (('armL', 1), ('armR', -1)):
        x = s * 4.6
        m.box(part, 2.4, 11, 2.4, x, 31.5, 0, limb)
        m.box(part, 2.1, 2.1, 2.1, x, 25.6, 0, sty('#8a7aa8'))
        m.box(part, 2, 10, 2, x, 20, 0, sty('#c8bce0', noise=0.05))
        for dz in (-0.7, 0.7):
            m.box(part, 0.7, 4, 0.7, x + s * 0.3, 13.2, dz, sty('#e8e0f4'), bevel=0)
        m.box(part, 0.7, 3.4, 0.7, x - s * 0.7, 13.5, 0, sty('#e8e0f4'), bevel=0)
        m.pivot(part, x, 36, 0)
    return m


def void_dragon():
    # Units here are 1/4 block (scale 4): the dragon is about 9 blocks long
    # with a 19-block wingspan.
    m = GlowCreature('void_dragon', res=3, atlas=1024, scale=4, seed=971)
    D1, D2, D3, BELLY, HORN = '#4a3478', '#36255c', '#5e4494', '#a888d8', '#e8dcf8'
    hide = sty(D1, mottle=True, outline=0.66, paint=scales(0.8))
    hide2 = sty(D2, mottle=True, outline=0.66, paint=scales(0.78))
    under = sty(D1, belly=BELLY, bellyFace='bottom', mottle=True, outline=0.66, paint=chain(scales(0.8), plates('#b89ae0')))
    spine = sty('#c080ff', noise=0.05, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#f0d8ff')))
    # Torso: chest, belly, hips.
    m.box('body', 11, 9, 8, 0, 5.4, -4.5, under)
    m.box('body', 10, 8, 9, 0, 5, 3.5, under)
    m.box('body', 8, 6, 2, 0, 5.2, 8.6, hide)
    for z in (-7, -3.5, 0, 3.5, 7):
        m.box('body', 1.2, 2.6, 2, 0, 10.4, z, spine, glow=True, bevel=0.2)
    # Neck (pivots at the chest), head and jaw follow it (the game parents
    # head to neck and jaw to head).
    m.box('neck', 6, 6, 6, 0, 7, -10, hide, rot=(18, 0, 0))
    m.box('neck', 5, 5, 6, 0, 8.6, -15, hide, rot=(10, 0, 0))
    m.box('neck', 4.4, 1.8, 10, 0, 5.4, -12.5, sty(BELLY, paint=plates('#7a5aa8')))
    for z in (-10, -14.6):
        m.box('neck', 1, 2, 1.8, 0, 11.2 + (z + 10) * -0.2, z, spine, glow=True, bevel=0.2)
    m.pivot('neck', 0, 7, -8)

    def skull(f, base):
        if f.name in ('left', 'right'):
            W, H = f.W, f.H
            fx = 1 if f.name == 'left' else W - 7
            f.rect(fx, 2, 6, 2, C(D2) * 0.6)
        if f.name == 'top':
            for y in range(1, f.H, 3):
                hline(f, 2, f.W - 2, y, C(D2), 0.6)
    m.box('head', 7, 6, 7, 0, 9.6, -21, sty(D1, mottle=True, outline=0.66, paint=chain(scales(0.8), skull)))
    m.box('head', 7.6, 1.6, 4, 0, 13, -22, sty(D2, mottle=True))               # brow ridge
    m.box('head', 5, 3.4, 7, 0, 9, -27.5, sty(D3, mottle=True, outline=0.66, paint=on('front')(lambda f, b: [f.rect(1, 1, 2, 1, C('#1a1028')), f.rect(f.W - 3, 1, 2, 1, C('#1a1028'))])))
    m.box('head', 4.6, 0.8, 6.4, 0, 7.1, -27.6, sty('#efe8f8', paint=lambda f, b: [f.rect(x, 0, 1, f.H, C('#9a8ab0')) for x in range(0, f.W, 2)] if f.name in ('front', 'left', 'right') else None))
    # Glowing eyes and nostrils.
    for s in (-1, 1):
        m.box('head', 0.6, 1.2, 2.4, s * 3.55, 11, -23.6, sty('#ff5ae0', noise=0.02, paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#ffe0ff'))), glow=True, bevel=0)
        m.box('head', 0.8, 0.6, 0.4, s * 1.4, 10.4, -31.1, sty('#c080ff'), glow=True, bevel=0)
    # Swept horns and cheek spikes.
    for s in (-1, 1):
        m.box('head', 1.4, 1.4, 7, s * 2.6, 13.6, -16.6, sty(HORN, noise=0.05, paint=lambda f, b: [f.rect(x, 0, 1, f.H, b * 0.8) for x in range(0, f.W, 3)]), rot=(-22, s * -8, 0))
        m.box('head', 1, 1, 4, s * 2.8, 15.4, -12.8, sty(HORN, noise=0.05), rot=(-38, s * -8, 0), bevel=0)
        m.box('head', 0.8, 0.8, 3, s * 3.9, 8.2, -18.6, sty(HORN, noise=0.05), rot=(0, s * 30, 0), bevel=0)
    m.pivot('head', 0, 8.6, -17.5)
    # Lower jaw with teeth.
    m.box('jaw', 4.4, 1.6, 7.6, 0, 6, -25, sty(D2, mottle=True, paint=on('top')(lambda f, b: f.rect(1, 1, f.W - 2, f.H - 2, C('#6a1a4a')))))
    m.box('jaw', 4.2, 0.7, 6, 0, 7.1, -25.8, sty('#efe8f8', paint=lambda f, b: [f.rect(x, 0, 1, f.H, C('#9a8ab0')) for x in range(1, f.W, 2)] if f.name in ('front', 'left', 'right') else None), bevel=0)
    m.pivot('jaw', 0, 6.6, -20.5)
    # Tail in two halves (tail2 hangs off tail), ending in a glowing spade.
    m.box('tail', 6.4, 6, 8, 0, 5, 13, hide2)
    m.box('tail', 4.8, 4.8, 8, 0, 5, 20, hide2)
    for z in (12, 19):
        m.box('tail', 1, 2, 1.8, 0, 8.6 - (z - 12) * 0.12, z, spine, glow=True, bevel=0.2)
    m.pivot('tail', 0, 5, 9)
    m.box('tail2', 3.6, 3.6, 8, 0, 5, 27, hide2)
    m.box('tail2', 2.6, 2.6, 7, 0, 5, 34, hide2)
    m.box('tail2', 0.8, 1.6, 1.6, 0, 7, 27, spine, glow=True, bevel=0)
    m.box('tail2', 0.8, 5, 5, 0, 5, 39, sty('#a060f0', noise=0.05, paint=lambda f, b: [f.rect(f.W // 2 - 1, 0, 2, f.H, C('#f0d8ff')), f.rect(0, f.H // 2, f.W, 1, C('#f0d8ff'))]), rot=(45, 0, 0), glow=True)
    m.box('tail2', 6, 0.8, 4, 0, 5, 38.4, sty('#7a48c0', paint=lambda f, b: f.rect(0, 0, f.W, 1, C('#c080ff'))), bevel=0)
    m.pivot('tail2', 0, 5, 23.5)
    # Legs with claws (tucked up while flying).
    for part, sx, z in (('legFL', 1, -5), ('legFR', -1, -5), ('legBL', 1, 5), ('legBR', -1, 5)):
        x = sx * 4.6
        m.box(part, 3.4, 4.4, 3.6, x, 1.6, z, hide2)
        m.box(part, 2.6, 3.4, 2.8, x, -1.6, z - 0.4, hide2)
        m.box(part, 3.4, 1.2, 4, x, -3.6, z - 1, sty(D2, claws=True, clawC=HORN))
        m.pivot(part, x, 3.4, z)
    # Wings: inner arm with membrane, outer hand (wingL2) with finger spars.
    memb = sty('#6e46b0', noise=0.06, paint=lambda f, b: [f.rect(x, 0, 1, f.H, C('#52348a')) for x in range(2, f.W, 7)] + [f.rect(0, f.H - 1, f.W, 1, C('#a070e8'))] if f.name in ('top', 'bottom') else None)
    bone = sty(D2, mottle=True, outline=0.7)
    for part, outer, s in (('wingL', 'wingL2', 1), ('wingR', 'wingR2', -1)):
        m.box(part, 17, 1.8, 2.2, s * 13, 9.2, -4, bone)
        m.box(part, 17, 0.5, 13, s * 13, 8.8, 2.5, memb, bevel=0)
        m.box(part, 2.4, 2.4, 2.4, s * 21.6, 9.2, -4, sty(D3), bevel=0.2)
        m.pivot(part, s * 5, 9.2, -3)
        m.box(outer, 18, 1.4, 1.8, s * 30.4, 9.4, -3.4, bone)
        m.box(outer, 1.4, 1.4, 1.4, s * 39.8, 9.6, -3.4, sty('#ff7ae8', noise=0.02), glow=True, bevel=0)
        for i, (dx, dz, ln) in enumerate(((4, 5.5, 11), (11, 4.5, 11), (17, 3, 9))):
            m.box(outer, 1, 1, ln, s * (21.6 + dx), 9.2, -3.4 + ln / 2 + 0.2, bone, rot=(0, s * -12 * (i + 1) * 0.6, 0), bevel=0)
        m.box(outer, 18, 0.45, 11, s * 30.6, 8.9, 2.2, memb, bevel=0)
        m.box(outer, 10, 0.45, 4, s * 27, 8.9, 9.2, memb, bevel=0)
        m.pivot(outer, s * 21.6, 9.2, -3.5)
    return m


MODELS = {
    'ember_wisp': ember_wisp, 'charred': charred, 'lava_slime': lava_slime, 'magma_golem': magma_golem,
    'shellbox': shellbox, 'heart_crystal': heart_crystal, 'void_walker': void_walker, 'void_dragon': void_dragon,
}

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    run(MODELS, OUT, PREV, only=argv or None)
