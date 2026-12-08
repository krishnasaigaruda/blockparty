# Held items (tools, melee weapons, bow) in the painted-block style.
# Run: Blender -b --python tools/blender/items.py -- [id ...]
#
# Item space: 16 units = the item's square. x right, y up, z toward the
# viewer. Tools point to the top-right (handle bottom-left) like the 2D
# sprites. The game scales each model to fit a 1x1 square, so it drops into
# the existing hand poses. Guns are built by guns2.py.
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from blocky import Creature  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'items')
PREV = '/tmp/bpt/items'

TIERS = {
    'wood': ('#c88a4a', '#8a5a2a'), 'stone': ('#9aa0aa', '#6a707a'), 'iron': ('#e6eaf0', '#a8b0bc'),
    'gold': ('#ffd23f', '#d89a16'), 'diamond': ('#5ef0ff', '#1fa8c4'),
}
WOOD = {'c': '#8a5a2a', 'pattern': 'bands', 'patC': '#6a4018', 'patStep': 3, 'noise': 0.1}
GRIP = {'c': '#3a2a2a', 'pattern': 'bands', 'patC': '#5a4040', 'patStep': 2}


def metal(c, edge=None, **k):
    d = {'c': c, 'noise': 0.06, 'hl': 1.3, 'outline': 0.55}
    if edge:
        d['decals'] = [('front', 0, 0, 1, 99, edge), ('back', -1, 0, 1, 99, edge)]
    d.update(k)
    return d


class Item(Creature):
    """A Creature whose units map to (x, y, z) directly with +z toward the viewer."""
    # blocky.tb maps three (x, y, z) -> Blender (x, -z, y). Items are authored
    # in three space too, so the glTF comes back the same way round.

    def rotate_all(self, deg):
        """Rotate every box about the item centre (z axis, three space)."""
        a = math.radians(deg)
        rot = Matrix.Rotation(a, 4, 'Z')   # Blender Z = three Y... see note below
        self._rot = deg


def tool_frame(m, deg=-45):
    m._tool_rot = deg


def sword(tier, name=None, blade=None):
    """Chunky hand-painted sword: tapered blade with a pointed tip, fuller
    groove and bright edges, curved crossguard with a gem, wrapped grip, gem
    pommel. Each tier adds its own detail."""
    c, d = TIERS[tier]
    m = Creature(name or f'{tier}_sword', res=4, seed=hash(tier) % 100)
    b = blade or c
    edge = '#ffffff' if tier != 'wood' else '#e8b878'
    gem = {'wood': '#5ad65a', 'stone': '#ff7a3a', 'iron': '#ff4b6b', 'gold': '#3fa2ff', 'diamond': '#ffd23f'}.get(tier, '#ff4b6b')
    if blade:
        gem = '#ffd23f'
    guard = {'wood': '#6a4018', 'stone': '#4a4f58', 'iron': '#ffd23f', 'gold': '#ffefa0', 'diamond': '#1f3a6a'}.get(tier, '#ffd23f')
    fuller = [('front', 1, 1, 1, 9, d), ('back', 1, 1, 1, 9, d)]
    # Blade: wide base, narrower upper section, two-step pointed tip.
    m.box('item', 3.0, 7.0, 1.0, 0, 3.0, 0, metal(b, edge=edge, decals=fuller + [('front', 0, 0, 1, 99, edge), ('front', -1, 0, 1, 99, edge)]))
    m.box('item', 2.5, 5.0, 0.95, 0, 9.0, 0, metal(b, edge=edge, decals=[('front', 1, 0, 1, 99, d), ('front', 0, 0, 1, 99, edge), ('front', -1, 0, 1, 99, edge)]))
    m.box('item', 1.7, 1.6, 0.9, 0, 12.3, 0, metal(b, edge=edge))
    m.box('item', 0.9, 1.2, 0.85, 0, 13.6, 0, metal(edge))
    # Crossguard with upturned ends and a centre gem.
    m.box('item', 6.6, 1.4, 1.9, 0, -0.9, 0, metal(guard))
    for sx in (-1, 1):
        m.box('item', 1.3, 2.0, 1.7, sx * 3.5, -0.2, 0, metal(guard), rot=(0, 0, sx * -18))
    m.box('item', 1.3, 1.3, 2.2, 0, -0.9, 0, {'c': gem, 'hl': 1.5, 'outline': 0.5, 'noise': 0.02})
    # Wrapped grip and gem pommel.
    m.box('item', 1.6, 4.6, 1.6, 0, -3.9, 0, {'c': '#3a2a2a', 'pattern': 'bands', 'patC': '#c89a5a' if tier in ('gold', 'diamond') else '#6a4a3a', 'patStep': 2})
    m.box('item', 2.4, 1.5, 2.4, 0, -6.8, 0, metal(guard))
    m.box('item', 1.2, 1.0, 2.6, 0, -6.8, 0, {'c': gem, 'hl': 1.5, 'outline': 0.5, 'noise': 0.02})
    # Tier details.
    if tier == 'wood':
        for y in (2.0, 6.5):
            m.box('item', 3.1, 0.5, 1.1, 0, y, 0, {'c': '#5a3a1a', 'noise': 0.1})          # binding straps
    elif tier == 'stone':
        m.box('item', 0.9, 1.2, 1.05, 1.35, 5.0, 0, metal(d))                                # chipped notch
        m.box('item', 0.8, 0.9, 1.0, -1.15, 9.6, 0, metal(d))
    elif tier == 'iron':
        m.box('item', 0.7, 2.6, 1.05, 0, 1.4, 0, metal('#c8d0dc'))                           # ricasso plate
    elif tier == 'diamond':
        for sx, y in ((-1, 4.0), (1, 7.5), (-1, 10.2)):
            m.box('item', 0.8, 1.4, 1.2, sx * 1.35, y, 0, {'c': '#bffaff', 'hl': 1.6, 'outline': 0.5, 'noise': 0.02})   # crystal studs
    m.tilt = -45
    return m


def pickaxe(tier):
    c, d = TIERS[tier]
    m = Creature(f'{tier}_pickaxe', res=3, seed=7)
    m.box('item', 1.5, 15, 1.5, 0, -1, 0, WOOD)
    m.box('item', 4, 2.6, 2.2, 0, 6.2, 0, metal(c))
    for s in (-1, 1):
        m.box('item', 5.5, 2.2, 1.9, s * 4.4, 5.4, 0, metal(c, decals=[('bottom', 0, 0, 99, 1, d)]), rot=(0, 0, s * -18))
        m.box('item', 2, 2, 1.7, s * 7.4, 3.8, 0, metal(d), rot=(0, 0, s * -35))
    m.tilt = -45
    return m


def axe(tier):
    c, d = TIERS[tier]
    m = Creature(f'{tier}_axe', res=3, seed=9)
    m.box('item', 1.5, 15, 1.5, 0, -1, 0, WOOD)
    m.box('item', 5.5, 6, 1.8, 2.6, 4.2, 0, metal(c, decals=[('front', -1, 0, 1, 99, '#ffffff')]))
    m.box('item', 2, 4, 1.6, -1.4, 4.2, 0, metal(d))
    m.tilt = -45
    return m


def shovel(tier):
    c, d = TIERS[tier]
    m = Creature(f'{tier}_shovel', res=3, seed=11)
    m.box('item', 1.5, 13, 1.5, 0, -2, 0, WOOD)
    m.box('item', 4.8, 5.6, 1.2, 0, 6.6, 0, metal(c, decals=[('front', 0, -1, 99, 1, '#ffffff')]))
    m.box('item', 3, 2, 2.2, 0, -8.8, 0, GRIP)
    m.tilt = -45
    return m


# Guns live in guns2.py (the whole arsenal, including the classic blaster,
# rifle, shotgun, sniper, heavy_blaster and minigun ids).


def bow():
    m = Creature('bow', res=3, seed=33)
    # Symmetric arc: grip at the back (x = -6.4), tips at x = -3, y = +-7, with
    # the last bit flicking back out (recurve). The string runs tip to tip.
    TX, TY, DEPTH = -3.0, 7.0, 3.4
    ys = [-7, -5.6, -3.6, -1.2, 1.2, 3.6, 5.6, 7]
    pts = [(TX - DEPTH * math.cos(math.pi * y / (2 * TY)) - (0.5 if abs(y) == TY else 0), y) for y in ys]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        L = math.hypot(x1 - x0, y1 - y0)
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0)) - 90
        m.box('item', 1.6, L + 0.8, 1.6, (x0 + x1) / 2, (y0 + y1) / 2, 0, WOOD, rot=(0, 0, ang))
    tip_x = pts[0][0]
    for y in (-TY, TY):                       # pale nocks where the string ties on
        m.box('item', 1.8, 1.2, 1.8, tip_x, y, 0, {'c': '#e6d6a8'})
    m.box('item', 0.3, 2 * TY, 0.3, tip_x + 0.2, 0, 0, {'c': '#f2f2f2'})
    m.box('item', 2, 2.8, 2, pts[3][0] - 0.1, 0, 0, GRIP)
    m.tilt = -45
    return m


def claws():
    m = Creature('claws', res=3, seed=35)
    m.box('item', 7, 6, 4, 0, -2, 0, {'c': '#6ad83a', 'mottle': True})
    for i, x in enumerate((-2.4, -0.8, 0.8, 2.4)):
        m.box('item', 1.3, 5, 1.3, x, 3, 0, {'c': '#e8f0d0', 'decals': [('front', 0, 0, 99, 3, '#2a3a1a')]}, rot=(0, 0, (x) * -6))
    m.tilt = -20
    return m


def bone_club():
    m = Creature('bone_club', res=3, seed=37)
    m.box('item', 2, 13, 2, 0, 0, 0, {'c': '#f0ead8', 'noise': 0.08})
    m.box('item', 4.5, 4, 3.5, 0, 6.5, 0, {'c': '#f0ead8', 'mottle': True})
    m.box('item', 3.4, 2.4, 2.6, 0, -6.8, 0, {'c': '#e0d8c0'})
    m.tilt = -45
    return m


ITEMS = {
    **{f'{t}_sword': (lambda t=t: sword(t)) for t in ('wood', 'stone', 'iron', 'diamond')},
    'seeker_sword': lambda: sword('diamond', 'seeker_sword', blade='#b06bff'),
    **{f'{t}_pickaxe': (lambda t=t: pickaxe(t)) for t in ('wood', 'stone', 'iron', 'gold', 'diamond')},
    **{f'{t}_axe': (lambda t=t: axe(t)) for t in ('wood', 'stone', 'iron', 'diamond')},
    **{f'{t}_shovel': (lambda t=t: shovel(t)) for t in ('wood', 'stone', 'iron', 'diamond')},
    'bow': bow, 'claws': claws, 'bone_club': bone_club,
}


def finish(m):
    """Build, rotate the whole item by its tilt (about the view axis), centre in a 1-unit square."""
    objs = m.build()
    tilt = math.radians(getattr(m, 'tilt', 0))
    # three Z (toward viewer) is Blender -Y; rotating about it by `tilt` in three = about Blender Y by -tilt.
    R = Matrix.Rotation(-tilt, 4, 'Y')
    for o in objs:
        o.matrix_world = R @ o.matrix_world
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return objs


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(PREV, exist_ok=True)
    for k, fn in ITEMS.items():
        if argv and k not in argv:
            continue
        m = fn()
        objs = finish(m)
        print(f'ITEM {k}: parts={[o.name for o in objs]}')
        m.export(os.path.join(OUT, f'{k}.glb'), objs)
        m.render(os.path.join(PREV, f'{k}.png'), objs, size=300, yaw=0.35)
