# Shared modeling helpers for BlockParty creatures.
#
# Models are described in "units" (1 unit = 1/16 block) in three.js-style
# coordinates: x right, y up, z back (the creature FACES -z). Converted to
# Blender (Z up) so that after glTF export (+Y up) the front faces three -Z.
#
# Each primitive belongs to a named part ('body', 'head', 'tail', 'wingL',
# 'wingR', 'legFL', 'legFR', 'legBL', 'legBR'). Parts are joined into one
# object each, with the origin at the part's pivot (joint), so the game can
# rotate them.
import bpy
import math
import os
from mathutils import Matrix, Vector

U = 1 / 16


def tb(x, y, z):
    """three-style units -> Blender metres."""
    return Vector((x * U, -z * U, y * U))


def hexcol(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # sRGB -> linear for the material color.
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c) + (1.0,)


class Model:
    def __init__(self, name):
        self.name = name
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.parts = {}
        self.pivots = {}
        self.mats = {}

    # ------------------------------------------------------------ materials

    def mat(self, color, rough=0.55, emit=0.0, alpha=1.0, metal=0.0):
        key = (color, rough, emit, alpha, metal)
        if key in self.mats:
            return self.mats[key]
        m = bpy.data.materials.new(f'{self.name}_{color.strip("#")}_{len(self.mats)}')
        m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = hexcol(color)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        if emit > 0:
            b.inputs['Emission Color'].default_value = hexcol(color)
            b.inputs['Emission Strength'].default_value = emit
        if alpha < 1:
            b.inputs['Alpha'].default_value = alpha
            m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
            try:
                m.surface_render_method = 'BLENDED'
            except Exception:
                pass
        self.mats[key] = m
        return m

    # ------------------------------------------------------------ primitives

    def _finish(self, o, part, color, smooth=True, angle=40, rot=(0, 0, 0), loc=(0, 0, 0), **mat):
        # three-style rotation (degrees) -> Blender axes.
        rx, ry, rz = rot
        o.rotation_euler = (math.radians(rx), math.radians(-rz), math.radians(ry))
        o.location = tb(*loc)
        if o.modifiers:
            dg = bpy.context.evaluated_depsgraph_get()
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear()
            old = o.data
            o.data = me
            bpy.data.meshes.remove(old)
        me = o.data
        for p in me.polygons:
            p.use_smooth = smooth
        if smooth and angle < 180:
            me.set_sharp_from_angle(angle=math.radians(angle))
        me.materials.clear()
        me.materials.append(self.mat(color, **mat))
        self.parts.setdefault(part, []).append(o)
        return o

    def _active(self):
        return bpy.context.view_layer.objects.active

    def box(self, part, w, h, d, x, y, z, color, r=0.3, seg=3, rot=(0, 0, 0), smooth=True, **mat):
        """Rounded box. r = bevel as a fraction of the smallest side (0..0.5)."""
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = self._active()
        o.scale = (w * U, d * U, h * U)
        bpy.ops.object.transform_apply(scale=True)
        if r > 0:
            m = o.modifiers.new('bev', 'BEVEL')
            m.width = min(w, h, d) * U * r
            m.segments = seg
            m.limit_method = 'NONE'
        return self._finish(o, part, color, smooth, 50, rot, (x, y, z), **mat)

    def ball(self, part, rx, ry, rz, x, y, z, color, seg=16, rot=(0, 0, 0), smooth=True, **mat):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(6, seg // 2), radius=1)
        o = self._active()
        o.scale = (rx * U, rz * U, ry * U)
        bpy.ops.object.transform_apply(scale=True)
        return self._finish(o, part, color, smooth, 180, rot, (x, y, z), **mat)

    def cyl(self, part, r, h, x, y, z, color, r2=None, seg=14, rot=(0, 0, 0), bevel=0.0, smooth=True, **mat):
        """Cylinder/cone along +y (three up). r2 = top radius (cone if 0)."""
        bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r * U, radius2=(r if r2 is None else r2) * U, depth=h * U)
        o = self._active()
        if bevel > 0:
            m = o.modifiers.new('bev', 'BEVEL')
            m.width = min(r, h) * U * bevel
            m.segments = 2
            m.limit_method = 'ANGLE'
        return self._finish(o, part, color, smooth, 45, rot, (x, y, z), **mat)

    def torus(self, part, R, r, x, y, z, color, rot=(0, 0, 0), seg=20, **mat):
        bpy.ops.mesh.primitive_torus_add(major_radius=R * U, minor_radius=r * U, major_segments=seg, minor_segments=8)
        o = self._active()
        return self._finish(o, part, color, True, 180, rot, (x, y, z), **mat)

    def eye(self, part, x, y, z, s=1.5, iris=None, look=(0, 0, -1), sclera=False, lid=None):
        """Big glossy toy eye facing `look` (three axes). s = radius in units."""
        lx, ly, lz = look
        if sclera:
            self.ball(part, s * 1.25, s * 1.25, s * 0.55, x - lx * 0.1, y, z - lz * 0.1, '#ffffff', seg=14, rough=0.3)
            x, y, z = x + lx * s * 0.35, y, z + lz * s * 0.35
        dark = '#1a1424'
        self.ball(part, s, s * 1.12, s * 0.6, x, y, z, iris or dark, seg=14, rough=0.15)
        if iris:
            self.ball(part, s * 0.55, s * 0.62, s * 0.4, x + lx * s * 0.28, y, z + lz * s * 0.28, dark, seg=12, rough=0.15)
        # Two catchlights on the front surface: one big up-outside, one small low-inside.
        px, pz = -lz, lx                     # horizontal perpendicular to the look direction
        side = -1   # same side on both eyes, like one light source
        fx, fz = x + lx * s * 0.5, z + lz * s * 0.5
        self.ball(part, s * 0.34, s * 0.34, s * 0.2, fx + px * side * s * 0.32, y + s * 0.4, fz + pz * side * s * 0.32, '#ffffff', seg=10, rough=0.1, emit=0.5)
        self.ball(part, s * 0.16, s * 0.16, s * 0.1, fx - px * side * s * 0.3, y - s * 0.38, fz - pz * side * s * 0.3, '#ffffff', seg=8, rough=0.1, emit=0.5)
        if lid:
            self.ball(part, s * 1.1, s * 0.6, s * 0.7, x, y + s * 0.65, z, lid, seg=12)

    def pivot(self, part, x, y, z):
        self.pivots[part] = (x, y, z)

    # ------------------------------------------------------------ output

    def build(self):
        objs = []
        for part, lst in self.parts.items():
            bpy.ops.object.select_all(action='DESELECT')
            for o in lst:
                o.select_set(True)
            bpy.context.view_layer.objects.active = lst[0]
            if len(lst) > 1:
                bpy.ops.object.join()
            o = bpy.context.view_layer.objects.active
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            p = tb(*self.pivots.get(part, (0, 0, 0)))
            o.data.transform(Matrix.Translation(-p))
            o.location = p
            o.name = part
            o.data.name = f'{self.name}_{part}'
            objs.append(o)
        return objs

    def tris(self, objs):
        return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)

    def export(self, path, objs):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                                  export_animations=False, export_cameras=False, export_lights=False)

    def render(self, path, objs, size=360):
        # Frame the model from the front-right, a little above.
        mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
        for o in objs:
            for v in o.bound_box:
                w = o.matrix_world @ Vector(v)
                mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
        c = (mn + mx) / 2
        rad = (mx - mn).length / 2
        sc = bpy.context.scene
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        sc.collection.objects.link(cam)
        cam.data.lens = 50
        d = rad * 2.35
        cam.location = c + Vector((d * 0.55, d * 0.82, d * 0.42))
        con = cam.constraints.new('TRACK_TO'); tgt = bpy.data.objects.new('t', None); sc.collection.objects.link(tgt); tgt.location = c
        con.target = tgt
        sc.camera = cam
        for rot, e in [((50, 0, 140), 3.5), ((60, 0, -40), 1.2)]:
            l = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
            l.data.energy = e
            l.rotation_euler = tuple(math.radians(a) for a in rot)
            sc.collection.objects.link(l)
        world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
        world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.7, 0.85, 1)
        world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
        sc.render.engine = 'BLENDER_EEVEE'
        sc.render.resolution_x = sc.render.resolution_y = size
        sc.render.film_transparent = False
        sc.view_settings.view_transform = 'Standard'
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)


def run(models, out_dir, prev_dir, only=None):
    """models: {kind: build_fn(Model)}"""
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(prev_dir, exist_ok=True)
    for kind, fn in models.items():
        if only and kind not in only:
            continue
        m = Model(kind)
        fn(m)
        objs = m.build()
        print(f'MODEL {kind}: {m.tris(objs)} tris, parts={[o.name for o in objs]}')
        m.export(os.path.join(out_dir, f'{kind}.glb'), objs)
        m.render(os.path.join(prev_dir, f'{kind}.png'), objs)
