# Smooth stylised melee weapons and tools (not box stacks): swords with a
# tapered diamond-section blade and point, curved crossguard, wrapped grip and
# gem pommel; pickaxes, axes and shovels with shaped, bevelled heads.
#   Blender -b --python tools/blender/blades.py -- [ids...]
# Writes assets/items/<id>.glb (same names the game already loads) and
# preview PNGs to PREV. Authored with the blade/handle along +Z (three +Y),
# then tilted 45 degrees like the old item models.
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'items')
PREV = os.environ.get('BP_PREV', '/tmp/bp-blades')

TIERS = {
    'wood': ('#c9965a', '#8a5a2a'), 'stone': ('#a3a9b4', '#6c7380'), 'iron': ('#eef2f7', '#aab3c0'),
    'gold': ('#ffd84a', '#d89a16'), 'diamond': ('#63f2ff', '#1aa6c6'), 'seeker': ('#b77bff', '#6b34c8'),
}
GEMS = {'wood': '#5ad65a', 'stone': '#ff8a3a', 'iron': '#ff4b6b', 'gold': '#3fa2ff', 'diamond': '#ffd23f', 'seeker': '#ffd23f'}
GUARD = {'wood': '#6a4018', 'stone': '#4a505a', 'iron': '#ffcf3a', 'gold': '#fff1a8', 'diamond': '#24427a', 'seeker': '#2a1450'}


def hexcol(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x ** 2.2 for x in c] + [1.0]


_mats = {}
def mat(name, color, metal=0.0, rough=0.55, emit=0.0):
    key = (name, color, metal, rough, emit)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = hexcol(color)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if emit:
        p.inputs['Emission Color'].default_value = hexcol(color)
        p.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


def new_obj(name, bm, material, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    if bevel:
        mod = ob.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
    for poly in me.polygons:
        poly.use_smooth = smooth
    return ob


def loft(name, rings, material, bevel=0.0, cap_start=True, cap_end=True, smooth=False):
    """rings: list of lists of (x, y, z) with equal vertex counts, or a single
    point (x, y, z) tuple for a pointed end."""
    bm = bmesh.new()
    vrings = []
    for r in rings:
        if isinstance(r[0], (int, float)):
            vrings.append([bm.verts.new(r)])
        else:
            vrings.append([bm.verts.new(p) for p in r])
    for a, b in zip(vrings, vrings[1:]):
        if len(a) == 1 or len(b) == 1:
            ring, tip = (b, a[0]) if len(a) == 1 else (a, b[0])
            n = len(ring)
            for i in range(n):
                f = [ring[i], ring[(i + 1) % n], tip] if len(a) != 1 else [tip, ring[(i + 1) % n], ring[i]]
                bm.faces.new(f)
        else:
            n = len(a)
            for i in range(n):
                bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    if cap_start and len(vrings[0]) > 2:
        bm.faces.new(list(reversed(vrings[0])))
    if cap_end and len(vrings[-1]) > 2:
        bm.faces.new(vrings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, material, bevel, smooth)


def cylinder(name, r, z0, z1, material, n=10, x=0.0, y=0.0, smooth=True):
    ring = lambda z: [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    return loft(name, [ring(z0), ring(z1)], material, smooth=smooth)


def gem(name, r, pos, material):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(pos))
    return new_obj(name, bm, material)


def slab(name, outline, thick, material, bevel=0.03, y0=0.0):
    """A flat shape: outline is (x, z) points (convex-ish), extruded along y."""
    bm = bmesh.new()
    front = [bm.verts.new((x, y0 - thick / 2, z)) for x, z in outline]
    back = [bm.verts.new((x, y0 + thick / 2, z)) for x, z in outline]
    n = len(outline)
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(n):
        bm.faces.new([front[i], back[i], back[(i + 1) % n], front[(i + 1) % n]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, material, bevel)


def diamond(w, t, z, x=0.0):
    return [(x + w / 2, 0, z), (x, t / 2, z), (x - w / 2, 0, z), (x, -t / 2, z)]


def grip(objs, z0, z1, tier, r=0.13):
    wrap = '#3a2418' if tier not in ('gold', 'diamond', 'seeker') else '#2a1a40'
    band = '#c89a5a' if tier in ('gold', 'diamond', 'seeker') else '#7a5032'
    objs.append(cylinder('grip', r, z0, z1, mat('wrap', wrap, rough=0.8), n=10))
    k = 0
    z = z0 + 0.08
    while z < z1 - 0.05:
        objs.append(cylinder(f'band{k}', r + 0.025, z, z + 0.045, mat('band', band, rough=0.6), n=10))
        z += 0.17
        k += 1


def sword(tier):
    c, d = TIERS[tier]
    metal = 0.0 if tier == 'wood' else 0.6
    blade = mat(f'{tier}_blade', c, metal, 0.35)
    edge = mat(f'{tier}_edge', '#ffffff' if tier != 'wood' else '#e9c48e', metal, 0.25)
    dark = mat(f'{tier}_fuller', d, metal, 0.4)
    objs = []
    # Blade: diamond section, slight leaf taper, then a sharp point.
    W, T = 0.42, 0.11
    objs.append(loft('blade', [diamond(W, T, 0.0), diamond(W * 1.04, T, 0.8), diamond(W * 0.96, T * 0.95, 1.6), diamond(W * 0.62, T * 0.85, 2.05), (0, 0, 2.42)], blade, smooth=False))
    # Bright edge bevel strips and a dark fuller down the middle.
    for s in (-1, 1):
        objs.append(loft(f'edge{s}', [[(s * W / 2, -0.012, 0.05), (s * (W / 2 + 0.03), 0, 0.05), (s * W / 2, 0.012, 0.05)],
                                      [(s * W * 0.52, -0.012, 1.6), (s * (W * 0.52 + 0.03), 0, 1.6), (s * W * 0.52, 0.012, 1.6)],
                                      (s * 0.0, 0, 2.43)], edge))
        objs.append(slab(f'fuller{s}', [(-0.045, 0.12), (0.045, 0.12), (0.03, 1.55), (-0.03, 1.55)], 0.012, dark, bevel=0.004, y0=s * T * 0.48))
    # Crossguard: a curved bar whose ends sweep up toward the blade.
    gm = mat(f'{tier}_guard', GUARD[tier], 0.5 if tier != 'wood' else 0, 0.45)
    pts = []
    for i in range(9):
        u = (i / 8) * 2 - 1
        pts.append((u * 0.62, (abs(u) ** 2) * 0.16 - 0.06))
    rings = []
    for x, z in pts:
        h = 0.11 if abs(x) < 0.5 else 0.08
        rings.append([(x, -0.1, z - h), (x, 0.1, z - h), (x, 0.1, z + h), (x, -0.1, z + h)])
    objs.append(loft('guard', rings, gm, bevel=0.025))
    objs.append(gem('guardgem', 0.1, (0, 0, -0.06), mat(f'{tier}_gem', GEMS[tier], 0.1, 0.15, emit=0.6)))
    grip(objs, -0.75, -0.12, tier)
    objs.append(gem('pommel', 0.15, (0, 0, -0.86), gm))
    objs.append(gem('pommelgem', 0.07, (0, 0.11, -0.86), mat(f'{tier}_gem', GEMS[tier], 0.1, 0.15, emit=0.6)))
    if tier == 'diamond':
        for k, z in enumerate((0.5, 1.1)):
            objs.append(gem(f'stud{k}', 0.05, (0, T * 0.5, z), mat('stud', '#e8fdff', 0.2, 0.1, emit=0.8)))
    return objs


def handle(objs, z0, z1, tier):
    objs.append(cylinder('handle', 0.085, z0, z1, mat('handle', '#8a5a2a', rough=0.8), n=8))
    objs.append(cylinder('wrapA', 0.1, z0 + 0.05, z0 + 0.42, mat('wrap', '#3a2418', rough=0.8), n=8))
    objs.append(cylinder('cap', 0.11, z0 - 0.05, z0 + 0.05, mat(f'{tier}_cap', TIERS[tier][1], 0.4, 0.5), n=8))


def pickaxe(tier):
    c, d = TIERS[tier]
    m = mat(f'{tier}_head', c, 0.0 if tier == 'wood' else 0.55, 0.4)
    objs = []
    handle(objs, -1.1, 1.05, tier)
    # Curved head tapering to points on both sides.
    rings = []
    for i in range(11):
        u = (i / 10) * 2 - 1
        x, z = u * 0.95, 1.0 - (u * u) * 0.32
        s = 1 - abs(u) * 0.82
        h, t = 0.16 * s + 0.02, 0.12 * s + 0.02
        rings.append([(x, -t, z - h), (x, t, z - h), (x, t, z + h), (x, -t, z + h)])
    objs.append(loft('head', rings, m, bevel=0.02))
    objs.append(loft('socket', [[(-0.15, -0.15, 0.82), (0.15, -0.15, 0.82), (0.15, 0.15, 0.82), (-0.15, 0.15, 0.82)],
                                [(-0.15, -0.15, 1.16), (0.15, -0.15, 1.16), (0.15, 0.15, 1.16), (-0.15, 0.15, 1.16)]], mat(f'{tier}_sock', d, 0.5, 0.5), bevel=0.03))
    return objs


def axe(tier):
    c, d = TIERS[tier]
    m = mat(f'{tier}_head', c, 0.0 if tier == 'wood' else 0.55, 0.4)
    objs = []
    handle(objs, -1.1, 1.0, tier)
    # Bearded axe blade: wide curved cutting edge, narrowing to the socket.
    out = [(0.12, 0.62), (0.45, 0.48), (0.78, 0.36), (0.9, 0.62), (0.94, 0.9), (0.88, 1.16), (0.72, 1.3), (0.45, 1.12), (0.12, 1.02)]
    objs.append(slab('blade', out, 0.09, m, bevel=0.025))
    objs.append(slab('edge', [(0.86, 0.42), (0.95, 0.62), (0.99, 0.9), (0.93, 1.18), (0.85, 1.22), (0.9, 0.9), (0.86, 0.6)], 0.095, mat('edge', '#ffffff' if tier != 'wood' else '#e9c48e', 0.5, 0.25), bevel=0.01))
    objs.append(loft('socket', [[(-0.14, -0.14, 0.6), (0.16, -0.14, 0.6), (0.16, 0.14, 0.6), (-0.14, 0.14, 0.6)],
                                [(-0.14, -0.14, 1.06), (0.16, -0.14, 1.06), (0.16, 0.14, 1.06), (-0.14, 0.14, 1.06)]], mat(f'{tier}_sock', d, 0.5, 0.5), bevel=0.03))
    return objs


def shovel(tier):
    c, d = TIERS[tier]
    m = mat(f'{tier}_head', c, 0.0 if tier == 'wood' else 0.55, 0.4)
    objs = []
    handle(objs, -1.15, 0.75, tier)
    objs.append(cylinder('grip', 0.12, 0.9 - 2.15, 0.98 - 2.15, mat(f'{tier}_cap', d, 0.4, 0.5), n=8))
    spade = [(-0.32, 0.72), (0.32, 0.72), (0.36, 1.05), (0.3, 1.32), (0.14, 1.5), (0, 1.56), (-0.14, 1.5), (-0.3, 1.32), (-0.36, 1.05)]
    objs.append(slab('spade', spade, 0.07, m, bevel=0.02))
    objs.append(loft('neck', [[(-0.1, -0.06, 0.6), (0.1, -0.06, 0.6), (0.1, 0.06, 0.6), (-0.1, 0.06, 0.6)],
                              [(-0.14, -0.06, 0.78), (0.14, -0.06, 0.78), (0.14, 0.06, 0.78), (-0.14, 0.06, 0.78)]], mat(f'{tier}_sock', d, 0.5, 0.5), bevel=0.02))
    return objs


ITEMS = {}
for t in ('wood', 'stone', 'iron', 'diamond'):
    ITEMS[f'{t}_sword'] = (lambda t=t: sword(t))
    ITEMS[f'{t}_axe'] = (lambda t=t: axe(t))
    ITEMS[f'{t}_shovel'] = (lambda t=t: shovel(t))
for t in ('wood', 'stone', 'iron', 'gold', 'diamond'):
    ITEMS[f'{t}_pickaxe'] = (lambda t=t: pickaxe(t))
ITEMS['seeker_sword'] = lambda: sword('seeker')


def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def finish(objs):
    # Join into one mesh, tilt 45 degrees like the old item models.
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = 'item'
    ob.matrix_world = Matrix.Rotation(math.radians(45), 4, 'Y') @ ob.matrix_world
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return ob


def render(path, ob):
    scn = bpy.context.scene
    scn.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    scn.render.resolution_x = scn.render.resolution_y = 300
    scn.render.film_transparent = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 3.6
    cam.location = (0.6, -6, 0.2)
    cam.rotation_euler = (math.radians(90), 0, math.radians(6))
    scn.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), math.radians(20), math.radians(30))
    sun.data.energy = 4
    if scn.world is None:
        scn.world = bpy.data.worlds.new('w')
    scn.world.use_nodes = True
    scn.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.2
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    bpy.data.objects.remove(sun)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(PREV, exist_ok=True)
    for k, fn in ITEMS.items():
        if argv and k not in argv:
            continue
        clear()
        _mats.clear()
        ob = finish(fn())
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'{k}.glb'), use_selection=True, export_format='GLB', export_apply=True)
        render(os.path.join(PREV, f'{k}.png'), ob)
        print(f'BLADE {k}')
