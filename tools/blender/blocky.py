# BlockParty "painted block" style: chunky blocks with softly bevelled
# edges, each face carrying a hand-painted pixel texture (shading, rim
# outline, highlights, stripes/spots, eyes, teeth, claws). One texture atlas
# per model, nearest-filtered, exported to glTF.
#
# Units: 1 unit = 1/16 block, three.js axes (x right, y up, z back; the
# creature FACES -z). Parts with pivots animate in the game (head, jaw,
# tail, tail2, wingL/R, legFL/FR/BL/BR, armL/armR).
import bpy
import bmesh
import math
import os
import random
import numpy as np
from mathutils import Matrix, Vector

U = 1 / 16


def tb(x, y, z, k=1.0):
    return Vector((x * U * k, -z * U * k, y * U * k))


def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def mix(a, b, t):
    return a + (b - a) * t


# ------------------------------------------------------------ painting

class Atlas:
    def __init__(self, size=512):
        self.N = size
        self.img = np.zeros((size, size, 4))
        self.x = 1
        self.y = 1
        self.row = 0

    def alloc(self, w, h):
        if self.x + w + 1 > self.N:
            self.x = 1
            self.y += self.row + 1
            self.row = 0
        if self.y + h + 1 > self.N:
            raise RuntimeError('atlas full')
        r = (self.x, self.y)
        self.x += w + 1
        self.row = max(self.row, h)
        return r


class Face:
    """A painted face: pixel buffer of W x H, (0,0) = top-left as seen from outside."""

    def __init__(self, W, H, name, rnd):
        self.W, self.H, self.name, self.r = W, H, name, rnd
        self.px = np.zeros((H, W, 3))

    def fill(self, c):
        self.px[:, :] = c

    def set(self, x, y, c, a=1.0):
        if 0 <= x < self.W and 0 <= y < self.H:
            self.px[y, x] = mix(self.px[y, x], c, a)

    def rect(self, x, y, w, h, c, a=1.0):
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                self.set(xx, yy, c, a)

    def mul(self, x, y, f):
        if 0 <= x < self.W and 0 <= y < self.H:
            self.px[y, x] = np.clip(self.px[y, x] * f, 0, 1)


def paint_face(f, s, part_box):
    """Paint one face from a style dict s."""
    base = rgb(s['c'])
    W, H, name, r = f.W, f.H, f.name, f.r
    f.fill(base)
    # Dither noise + vertical shading (top lighter, bottom darker) on sides.
    for y in range(H):
        for x in range(W):
            n = 1 + (r.random() - 0.5) * s.get('noise', 0.12)
            if name in ('front', 'back', 'left', 'right'):
                n *= 1.08 - 0.22 * (y / max(1, H - 1)) * s.get('grad', 1)
            elif name == 'bottom':
                n *= 0.78
            else:
                n *= 1.08
            f.px[y, x] = np.clip(f.px[y, x] * n, 0, 1)
    # Patterns.
    pat = s.get('pattern')
    pc = rgb(s.get('patC', '#2a1a3a'))
    if pat == 'stripes' and name != 'bottom':
        step = s.get('patStep', 5)
        for x0 in range(int(r.random() * 3), W + H, step):
            for k in range(H if name != 'top' else H):
                xx = x0 + int(math.sin(k * 0.6 + x0) * 1.2) - (k // 3 if name == 'top' else 0)
                if r.random() < 0.85:
                    f.set(xx, k, pc, 0.9)
                    f.set(xx + 1, k, pc, 0.5)
    if pat == 'bands' and name not in ('bottom',):
        # Bold, blotchy tiger bands: 2-3 px wide, wobbling, fading down the sides.
        step = s.get('patStep', 6)
        span = H if name == 'top' else int(H * s.get('bandDepth', 0.7))
        for x0 in range(r.randrange(0, max(1, step)), W + 2, max(2, step)):
            wob = 0.0
            width = r.choice([2, 2, 3])
            for k in range(span):
                wob += (r.random() - 0.5) * 0.9
                ww = width - (1 if k > span * 0.7 else 0)
                for i in range(ww):
                    f.set(int(x0 + wob) + i, k, pc, 0.95)
                if r.random() < 0.15:
                    f.set(int(x0 + wob) + ww, k, pc, 0.6)
    if s.get('mottle'):
        # Light colours get gentler mottling so whites don't look dirty.
        lum = float(base @ np.array([0.3, 0.59, 0.11]))
        k = 0.18 if lum < 0.75 else 0.07
        lite, dark = np.clip(base * (1 + k), 0, 1), base * (1 - k)
        for _ in range((W * H) // 12):
            x, y = r.randrange(W), r.randrange(H)
            c = lite if r.random() < 0.5 else dark
            f.rect(x, y, r.choice([1, 2]), r.choice([1, 2]), c, 0.6)
    if pat == 'spots' and name != 'bottom':
        for _ in range(max(1, (W * H) // 26)):
            cx, cy = r.randrange(W), r.randrange(H)
            sz = r.choice([1, 2, 2, 3])
            f.rect(cx, cy, sz, sz, pc, 0.95)
    if pat == 'scales' and name != 'bottom':
        for y in range(0, H, 3):
            for x in range((y // 3) % 2 * 2, W, 4):
                f.set(x, y, pc, 0.5)
                f.set(x + 1, y, pc, 0.35)
    if pat == 'fur' and name != 'bottom':
        for _ in range((W * H) // 6):
            x, y = r.randrange(W), r.randrange(H)
            f.set(x, y, base * (0.82 if r.random() < 0.6 else 1.15))
            f.set(x, y + 1, base * 0.9)
    if pat == 'wrap' and name != 'bottom':   # mummy bandages
        for y in range(0, H, 3):
            off = r.randrange(3)
            for x in range(W):
                f.set(x, y + (1 if (x + off) % 7 == 0 else 0), base * 0.72)
        for _ in range((W * H) // 40):
            f.rect(r.randrange(W), r.randrange(H), 1, 2, rgb('#8a2a1a'), 0.8)
    if pat == 'bricks' and name != 'bottom':
        for y in range(0, H, 3):
            for x in range(W):
                if y % 3 == 0 or (x + (y // 3) * 2) % 5 == 0:
                    f.set(x, y, base * 0.7)
    if pat == 'bones' and name in ('front', 'back'):
        for y in range(1, H - 1, 3):
            f.rect(2, y, W - 4, 1, rgb('#efe9da'))
        f.rect(W // 2, 0, 1, H, rgb('#efe9da'))
    # Belly: lighter colour on the bottom and the lower front.
    if s.get('belly'):
        bc = rgb(s['belly'])
        if name == 'bottom':
            f.rect(1, 1, W - 2, H - 2, bc)
        if name == s.get('bellyFace', 'front'):
            h0 = int(H * s.get('bellyFrom', 0.45))
            f.rect(1, h0, W - 2, H - h0, bc)
            for x in range(1, W - 1):
                f.set(x, h0, mix(base, bc, 0.5))
    # Highlights on the top-left edges, outline on the rim (soft toon edge).
    hl = s.get('hl', 1.18)
    for x in range(W):
        f.mul(x, 0, hl)
    for y in range(H):
        f.mul(0, y, (hl + 1) / 2)
    ol = s.get('outline', 0.62)
    for x in range(W):
        f.mul(x, H - 1, ol)
    for y in range(H):
        f.mul(W - 1, y, (ol + 1) / 2 if name != 'top' else ol)
    # Claws / toes: dark tips at the bottom of the sides.
    if s.get('claws') and name in ('front', 'left', 'right', 'back'):
        cc = rgb(s.get('clawC', '#2a2430'))
        n = max(2, W // 3)
        for i in range(n):
            x = int((i + 0.5) * W / n)
            f.rect(x - 1 if W > 6 else x, H - 2, 2 if W > 6 else 1, 2, cc)
            f.set(x, H - 3, cc, 0.5)
        if name == 'front':
            f.rect(0, H - 2, W, 1, cc, 0.35)
    # Fronts with a face.
    face = s.get('face')
    if face and name == face.get('side', 'front'):
        draw_face(f, face, base)
    eye = s.get('sideEye')
    if eye and name in ('left', 'right'):
        draw_side_eye(f, eye, base, front_at_left=(name == 'left'))
    # Extra decals: [(face, x, y, w, h, colour)]
    for (fn, x, y, w, h, c) in s.get('decals', []):
        if fn == name:
            f.rect(x if x >= 0 else W + x, y if y >= 0 else H + y, w, h, rgb(c))
    # Free-form painter: paint(face, base_rgb) runs last (eyes, patches, ...).
    cb = s.get('paint')
    if cb:
        cb(f, base)


def draw_side_eye(f, e, base, front_at_left):
    W, H = f.W, f.H
    ew, eh = e.get('w', 5), e.get('h', 5)
    ex = e.get('x', 1) if front_at_left else W - e.get('x', 1) - ew
    ey = int(H * e.get('y', 0.2))
    iris = rgb(e.get('iris', '#a8f03a'))
    dark = rgb('#16101e')
    f.rect(ex - 1, ey - 1, ew + 2, eh + 2, dark)                 # outline
    f.rect(ex, ey, ew, eh, rgb('#ffffff'))                       # sclera
    ix = ex + (1 if front_at_left else 0)
    f.rect(ix, ey, ew - 1, eh, iris)                             # big iris toward the front
    f.rect(ix, ey + eh - 1, ew - 1, 1, iris * 0.7)
    px = ix + (ew - 1) // 2
    f.rect(px, ey + 1, 1, eh - 1, dark)                          # slit pupil
    f.rect(ix + (0 if front_at_left else ew - 3), ey, 2, 2, rgb('#ffffff'))   # catchlight
    if e.get('brow', True):
        f.rect(ex - 1, ey - 2, ew + 2, 1, base * 0.4)
        f.set(ex + (ew if front_at_left else -1), ey - 1, base * 0.4)


def draw_face(f, face, base):
    W, H = f.W, f.H
    ey = int(H * face.get('y', 0.35))
    sep = face.get('sep', 0.25)
    ew, eh = face.get('w', 3), face.get('h', 3)
    iris = rgb(face.get('iris', '#7ae03a'))
    style = face.get('style', 'big')
    for side in ((-1, 1) if style != 'none' else ()):
        cx = int(W / 2 + side * W * sep) - ew // 2
        if style == 'dot':
            f.rect(cx + ew // 2 - 1, ey, 2, 2, rgb('#16101e'))
            f.set(cx + ew // 2 - 1, ey, rgb('#ffffff'))
            continue
        # Dark socket ring, white sclera, coloured iris, slit/round pupil, catchlight.
        f.rect(cx - 1, ey - 1, ew + 2, eh + 2, base * 0.45)
        f.rect(cx, ey, ew, eh, rgb('#ffffff'))
        ix = cx + (ew - 2) // 2 + (1 if side < 0 else 0) * (1 if ew > 3 else 0)
        f.rect(ix, ey, 2, eh, iris)
        if face.get('slit'):
            f.rect(ix + (0 if side > 0 else 1), ey, 1, eh, rgb('#120a10'))
        else:
            f.rect(ix, ey + eh // 2, 2, eh - eh // 2, rgb('#120a10'))
        f.set(ix, ey, rgb('#ffffff'))
        if face.get('brow', True):
            # Angry/heavy brow over the eye.
            for i in range(ew + 2):
                yy = ey - 2 + (i if side > 0 else (ew + 1 - i)) // 3 * (1 if face.get('angry') else 0)
                f.set(cx - 1 + i, yy, base * 0.4)
    if face.get('nostrils'):
        ny = int(H * face.get('nostY', 0.7))
        f.rect(W // 2 - 3, ny, 1, 1, base * 0.35)
        f.rect(W // 2 + 2, ny, 1, 1, base * 0.35)
    if face.get('snout'):
        sc = rgb(face['snout'])
        sw, sh = face.get('snoutW', 6), face.get('snoutH', 3)
        sx, sy = W // 2 - sw // 2, int(H * face.get('snoutY', 0.62))
        f.rect(sx, sy, sw, sh, sc)
        f.rect(sx + 1, sy + 1, 1, 1, sc * 0.5)
        f.rect(sx + sw - 2, sy + 1, 1, 1, sc * 0.5)
    m = face.get('mouth')
    if m:
        my = int(H * face.get('mouthY', 0.78))
        dark = rgb('#2a0a14')
        if m == 'teeth':
            f.rect(1, my, W - 2, 2, dark)
            for x in range(1, W - 1, 2):
                f.set(x, my, rgb('#fff8ea'))
        elif m == 'smile':
            f.rect(W // 2 - 2, my, 4, 1, dark)
            f.set(W // 2 - 3, my - 1, dark)
            f.set(W // 2 + 2, my - 1, dark)
        elif m == 'beak':
            f.rect(W // 2 - 2, my - 1, 4, 3, rgb('#ffb02e'))
            f.rect(W // 2 - 2, my + 1, 4, 1, rgb('#d07a10'))
        elif m == 'grin':
            f.rect(2, my, W - 4, 3, dark)
            for x in range(2, W - 2, 2):
                f.set(x, my, rgb('#ffffff'))
                f.set(x + 1, my + 2, rgb('#ffffff'))
    if face.get('blush'):
        bc = rgb('#ff8aa8')
        f.rect(int(W * 0.12), ey + eh + 1, 2, 1, bc, 0.7)
        f.rect(int(W * 0.88) - 2, ey + eh + 1, 2, 1, bc, 0.7)


# ------------------------------------------------------------ model

FACES = {
    # name: (normal axis, corner picker BL, BR, TR, TL as (xi, yi, zi) where 0=min 1=max), pixel dims (W from, H from)
    'front': ((0, 0, -1), [(1, 0, 0), (0, 0, 0), (0, 1, 0), (1, 1, 0)], ('w', 'h')),
    'back': ((0, 0, 1), [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)], ('w', 'h')),
    'right': ((1, 0, 0), [(1, 0, 1), (1, 0, 0), (1, 1, 0), (1, 1, 1)], ('d', 'h')),
    'left': ((-1, 0, 0), [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)], ('d', 'h')),
    'top': ((0, 1, 0), [(1, 1, 0), (0, 1, 0), (0, 1, 1), (1, 1, 1)], ('w', 'd')),
    'bottom': ((0, -1, 0), [(1, 0, 1), (0, 0, 1), (0, 0, 0), (1, 0, 0)], ('w', 'd')),
}


class Creature:
    def __init__(self, name, res=2, atlas=512, scale=1.0, seed=1):
        self.name = name
        self.res = res          # texels per unit
        self.k = scale          # world scale multiplier
        self.atlas = Atlas(atlas)
        self.boxes = []         # (part, mesh object)
        self.pivots = {}
        self.rnd = random.Random(seed)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.image = None
        self.mat = None

    def pivot(self, part, x, y, z):
        self.pivots[part] = (x, y, z)

    def box(self, part, w, h, d, x, y, z, style, rot=(0, 0, 0), bevel=0.1, inflate=0.0):
        """Box of w*h*d units centred at x,y,z (three axes), painted with `style`."""
        s = dict(style)
        if isinstance(style, str):
            s = {'c': style}
        dims = {'w': w, 'h': h, 'd': d}
        x0, x1 = x - w / 2 - inflate, x + w / 2 + inflate
        y0, y1 = y - h / 2 - inflate, y + h / 2 + inflate
        z0, z1 = z - d / 2 - inflate, z + d / 2 + inflate
        X, Y, Z = (x0, x1), (y0, y1), (z0, z1)
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new('UVMap')
        N = self.atlas.N
        for fname, (nrm, corners, (wk, hk)) in FACES.items():
            pw = max(2, round(dims[wk] * self.res))
            ph = max(2, round(dims[hk] * self.res))
            ax, ay = self.atlas.alloc(pw, ph)
            f = Face(pw, ph, fname, self.rnd)
            paint_face(f, s, (w, h, d))
            # Copy into atlas (image row 0 = top).
            self.atlas.img[ay:ay + ph, ax:ax + pw, :3] = f.px
            self.atlas.img[ay:ay + ph, ax:ax + pw, 3] = 1
            # Bleed one pixel around the face so bevel UV stretch picks up edge colour.
            self.atlas.img[ay - 1:ay, ax:ax + pw, :3] = f.px[0:1]
            self.atlas.img[ay + ph:ay + ph + 1, ax:ax + pw, :3] = f.px[-1:]
            self.atlas.img[ay:ay + ph, ax - 1:ax, :3] = f.px[:, 0:1]
            self.atlas.img[ay:ay + ph, ax + pw:ax + pw + 1, :3] = f.px[:, -1:]
            verts = [bm.verts.new(tb(X[c[0]], Y[c[1]], Z[c[2]], self.k)) for c in corners]
            face = bm.faces.new(verts)
            # UVs: BL, BR, TR, TL. Blender UV origin is bottom-left; atlas row 0 is top.
            u0, u1 = (ax + 0.02) / N, (ax + pw - 0.02) / N
            v_top, v_bot = 1 - (ay + 0.02) / N, 1 - (ay + ph - 0.02) / N
            for loop, (u, v) in zip(face.loops, [(u0, v_bot), (u1, v_bot), (u1, v_top), (u0, v_top)]):
                loop[uv_layer].uv = (u, v)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        me = bpy.data.meshes.new(f'{self.name}_box')
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(f'{part}_box', me)
        bpy.context.scene.collection.objects.link(o)
        if bevel > 0:
            m = o.modifiers.new('bev', 'BEVEL')
            m.width = min(min(w, h, d) * bevel, 0.8) * U * self.k
            m.segments = 2
            m.limit_method = 'NONE'
            m.harden_normals = True
            m.miter_outer = 'MITER_ARC'
        rx, ry, rz = rot
        o.rotation_euler = (math.radians(rx), math.radians(-rz), math.radians(ry))
        # Rotation about the box centre.
        c = tb(x, y, z, self.k)
        o.data.transform(Matrix.Translation(-c))
        o.location = c
        self.boxes.append((part, o))
        return o

    # ------------------------------------------------------------ output

    def material(self):
        N = self.atlas.N
        img = bpy.data.images.new(f'{self.name}_tex', N, N, alpha=True)
        flat = np.flipud(self.atlas.img).astype(np.float32).ravel()
        img.pixels.foreach_set(flat)
        img.file_format = 'PNG'
        img.pack()
        m = bpy.data.materials.new(f'{self.name}_mat')
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        bsdf.inputs['Roughness'].default_value = 0.75
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        tex.interpolation = 'Closest'
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        self.mat = m
        return m

    def build(self):
        mat = self.material()
        # Apply modifiers and rotations per box, then join per part.
        dg = bpy.context.evaluated_depsgraph_get()
        parts = {}
        for part, o in self.boxes:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            o.modifiers.clear()
            old = o.data
            o.data = me
            bpy.data.meshes.remove(old)
            for p in o.data.polygons:
                p.use_smooth = True
            o.data.materials.clear()
            o.data.materials.append(mat)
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
        # Parent everything to an empty root so the hierarchy is flat and named.
        return objs

    def export(self, path, objs):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                                  export_animations=False, export_cameras=False, export_lights=False, export_image_format='AUTO')

    def render(self, path, objs, size=420, yaw=0.6):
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
        d = rad * 2.5
        # Front is -Y in Blender (three -Z). Look from front-left-above.
        cam.location = c + Vector((-math.sin(yaw) * d, math.cos(yaw) * d, d * 0.42))
        tgt = bpy.data.objects.new('t', None); sc.collection.objects.link(tgt); tgt.location = c
        con = cam.constraints.new('TRACK_TO'); con.target = tgt
        sc.camera = cam
        for rot, e in [((50, 10, 30), 3.2), ((65, 0, -150), 1.0)]:
            l = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
            l.data.energy = e
            l.rotation_euler = tuple(math.radians(a) for a in rot)
            sc.collection.objects.link(l)
        world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
        world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.25, 0.5, 0.95, 1)
        world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
        sc.render.engine = 'BLENDER_EEVEE'
        sc.render.resolution_x = sc.render.resolution_y = size
        sc.view_settings.view_transform = 'Standard'
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)


def tris(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)


def run(models, out_dir, prev_dir, only=None):
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(prev_dir, exist_ok=True)
    for kind, fn in models.items():
        if only and kind not in only:
            continue
        c = fn()
        objs = c.build()
        print(f'MODEL {kind}: {tris(objs)} tris, parts={sorted(o.name for o in objs)}')
        c.export(os.path.join(out_dir, f'{kind}.glb'), objs)
        c.render(os.path.join(prev_dir, f'{kind}.png'), objs)
