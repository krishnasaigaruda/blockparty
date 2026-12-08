// Turns a 16³ chunk into vertex buffers: hidden faces culled, soft
// per-vertex ambient occlusion and per-face shading baked into colors.
// Shaped blocks (slabs, stairs, fences, furniture...) are built from boxes
// whose faces crop the block's tiles by position, like a block model.
import * as THREE from 'three';
import { CHUNK } from '../config.js';
import { BLOCKS, B, LADDER_FACINGS, shapeAt, itemShape } from './blocks.js';
import { getAtlas } from './textures.js';

// Corner order per face: bottom-left, bottom-right, top-right, top-left
// as seen from outside, so triangles (0,1,2) (0,2,3) face outward.
export const FACES = [
  { n: [1, 0, 0], tile: 'side', shade: 0.74, v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], tile: 'side', shade: 0.74, v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], tile: 'top', shade: 1.0, v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], tile: 'bottom', shade: 0.52, v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], tile: 'side', shade: 0.87, v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], tile: 'side', shade: 0.87, v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const FACE_KEY = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
const OPP = [1, 0, 3, 2, 5, 4];
// Normal axis and the two axes along each face (for corner sampling).
const AXES = FACES.map((f) => {
  const axis = f.n[0] ? 0 : f.n[1] ? 1 : 2;
  return { axis, ta: axis === 0 ? 1 : 0, tb: axis === 2 ? 1 : 2, pos: f.n[axis] > 0 };
});
const CORNER_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO_LEVELS = [0.6, 0.74, 0.87, 1.0];
// When the scene is lit by a real sun, face shading is softened (the light does most of it).
export const meshOpts = { faceShade: 1 };
// Shading is authored as display brightness; vertex colors are linear.
const lin = (v) => Math.pow(v, 2.2);

class Buf {
  constructor() { this.pos = []; this.uv = []; this.col = []; this.idx = []; this.n = 0; }
  quad(verts, uvs, cols, flip) {
    const b = this.n;
    for (let i = 0; i < 4; i++) {
      this.pos.push(verts[i][0], verts[i][1], verts[i][2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(cols[i], cols[i], cols[i]);
    }
    if (flip) this.idx.push(b + 1, b + 2, b + 3, b + 1, b + 3, b);
    else this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    this.n += 4;
  }
  geometry() {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeVertexNormals();   // each quad has its own 4 vertices, so these are flat face normals
    g.computeBoundingSphere();
    return g;
  }
}

function tileUV(atlas, name) {
  const [u0, v0, u1, v1] = atlas.uv(name);
  return CORNER_UV.map(([a, b]) => [u0 + (u1 - u0) * a, v0 + (v1 - v0) * b]);
}

function occludes(world, x, y, z) {
  const b = BLOCKS[world.get(x, y, z)];
  return b && b.opaque ? 1 : 0;
}

// ------------------------------------------------------------ shaped blocks

// Tile for face fi of a box: box options first, then the block's own tiles.
export function boxTile(o, tiles, fi) {
  if (typeof o === 'string') return o;
  const f = FACES[fi];
  if (o) {
    const axis = fi < 2 ? o.ew : fi > 3 ? o.ns : null;
    const t = axis ?? (f.tile === 'side' ? o.side : o[f.tile]) ?? o.all;
    if (t) return t;
  }
  return tiles[f.tile];
}

// Position-based UV of a point (block-local 0..1) on face fi, matching the cube faces.
export function faceUV(fi, x, y, z) {
  switch (fi) {
    case 0: return [1 - z, y];
    case 1: return [z, y];
    case 2: return [x, 1 - z];
    case 3: return [x, z];
    case 4: return [x, y];
    default: return [1 - x, y];
  }
}

// Shift a UV range into one tile (boxes that poke out of their cell).
function fitRange(lo, hi) {
  if (hi - lo >= 1) return [0, 1, 1 / (hi - lo), lo];
  const k = hi - Math.floor(lo) > 1 + 1e-6 ? lo : Math.floor(lo);
  return [0, 0, 1, k];
}

const edgeFlag = (t) => (t <= 1e-4 ? -1 : t >= 1 - 1e-4 ? 1 : 0);

// Box list -> face records with block-local vertices, atlas UVs, AO sampling
// flags and boundary rectangles. Cached per box array.
const compiled = new WeakMap();
function compile(boxes, b, atlas) {
  let recs = compiled.get(boxes);
  if (recs) return recs;
  recs = [];
  recs.bounds = [[], [], [], [], [], []];
  for (const bx of boxes) {
    const lo = [bx[0] / 16, bx[1] / 16, bx[2] / 16], hi = [bx[3] / 16, bx[4] / 16, bx[5] / 16];
    const o = bx[6];
    const skip = o && typeof o === 'object' && o.no ? o.no : '';
    for (let fi = 0; fi < 6; fi++) {
      if (skip && skip.includes(FACE_KEY[fi])) continue;
      const f = FACES[fi], A = AXES[fi];
      const verts = f.v.map((v) => [v[0] ? hi[0] : lo[0], v[1] ? hi[1] : lo[1], v[2] ? hi[2] : lo[2]]);
      const plane = A.pos ? hi[A.axis] : lo[A.axis];
      if (lo[A.ta] === hi[A.ta] || lo[A.tb] === hi[A.tb]) continue;   // flat box: no area on this face
      const boundary = A.pos ? Math.abs(plane - 1) < 1e-6 : Math.abs(plane) < 1e-6;
      const r = atlas.uv(boxTile(o, b.tiles, fi));
      const fit = o && typeof o === 'object' && o.fit;
      let uvf = verts.map((p, i) => (fit ? CORNER_UV[i] : faceUV(fi, p[0], p[1], p[2])));
      if (!fit) {
        const us = uvf.map((q) => q[0]), vs = uvf.map((q) => q[1]);
        const [, , su, ku] = fitRange(Math.min(...us), Math.max(...us));
        const [, , sv, kv] = fitRange(Math.min(...vs), Math.max(...vs));
        uvf = uvf.map(([u, v]) => [(u - ku) * su, (v - kv) * sv]);
      }
      const uv = uvf.map(([u, v]) => [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v]);
      const clamp01 = (t) => Math.max(0, Math.min(1, t));
      const edge = verts.map((p) => [edgeFlag(clamp01(p[A.ta])), edgeFlag(clamp01(p[A.tb]))]);
      // The cell layer in front of the face (the neighbour for boundary faces).
      const layer = Math.floor(plane + (A.pos ? 1e-4 : -1e-4));
      const rect = [lo[A.ta], lo[A.tb], hi[A.ta], hi[A.tb]];
      const glow = (o && typeof o === 'object' && o.glow) || 0;
      const rec = { fi, verts, uv, edge, layer, boundary, rect, glow, shade: f.shade };
      recs.push(rec);
      if (boundary) recs.bounds[fi].push(rect);
    }
  }
  compiled.set(boxes, recs);
  return recs;
}

const covers = (r, q) => r[0] <= q[0] + 1e-6 && r[1] <= q[1] + 1e-6 && r[2] >= q[2] - 1e-6 && r[3] >= q[3] - 1e-6;

// Is a boundary face hidden by the neighbour it touches?
function shapeFaceHidden(world, atlas, id, b, rec, x, y, z) {
  const n = FACES[rec.fi].n;
  const nx = x + n[0], ny = y + n[1], nz = z + n[2];
  const nid = world.get(nx, ny, nz);
  const nb = BLOCKS[nid];
  if (nb.opaque) return true;
  if (nb.render !== 'shape') return false;
  if (nid !== id && (b.holes || nb.holes || b.pass !== nb.pass)) return false;
  const back = compile(shapeAt(world, nx, ny, nz, nb), nb, atlas).bounds[OPP[rec.fi]];
  for (const r of back) if (covers(r, rec.rect)) return true;
  return false;
}

const P1 = [0, 0, 0], P2 = [0, 0, 0], P3 = [0, 0, 0];
function shapeQuads(world, atlas, out, id, b, x, y, z, verts, cols) {
  const recs = compile(shapeAt(world, x, y, z, b), b, atlas);
  const fs = meshOpts.faceShade;
  for (const rec of recs) {
    if (rec.boundary && shapeFaceHidden(world, atlas, id, b, rec, x, y, z)) continue;
    const A = AXES[rec.fi];
    const base = 1 - (1 - rec.shade) * fs;
    for (let i = 0; i < 4; i++) {
      const v = rec.verts[i];
      verts[i][0] = x + v[0]; verts[i][1] = y + v[1]; verts[i][2] = z + v[2];
      if (rec.glow) { cols[i] = lin(rec.glow); continue; }
      const [ea, eb] = rec.edge[i];
      let ao = 3;
      if (ea || eb) {
        P1[0] = P2[0] = P3[0] = x; P1[1] = P2[1] = P3[1] = y; P1[2] = P2[2] = P3[2] = z;
        P1[A.axis] += rec.layer; P2[A.axis] += rec.layer; P3[A.axis] += rec.layer;
        P1[A.ta] += ea; P2[A.tb] += eb; P3[A.ta] += ea; P3[A.tb] += eb;
        const s1 = ea ? occludes(world, P1[0], P1[1], P1[2]) : 0;
        const s2 = eb ? occludes(world, P2[0], P2[1], P2[2]) : 0;
        const c = ea && eb ? occludes(world, P3[0], P3[1], P3[2]) : 0;
        ao = s1 && s2 ? 0 : 3 - (s1 + s2 + c);
      }
      cols[i] = lin(AO_LEVELS[ao] * base);
    }
    out.quad(verts, rec.uv, cols, cols[0] + cols[2] < cols[1] + cols[3]);
  }
}

// ------------------------------------------------------------ chunks

export function meshChunk(world, cx, cy, cz) {
  const atlas = getAtlas();
  const solid = new Buf(), glass = new Buf();
  const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
  const verts = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const cols = [0, 0, 0, 0];
  let flames = null;   // cells of burning blocks (campfires), for render/flames.js

  for (let y = y0; y < y0 + CHUNK; y++) for (let z = z0; z < z0 + CHUNK; z++) for (let x = x0; x < x0 + CHUNK; x++) {
    const id = world.get(x, y, z);
    if (id === B.AIR) continue;
    const b = BLOCKS[id];
    if (b.render === 'none') continue;
    if (b.flame) (flames ??= []).push(x, y, z, b.flame);
    if (b.render === 'shape') { shapeQuads(world, atlas, b.pass === 'glass' ? glass : solid, id, b, x, y, z, verts, cols); continue; }
    if (b.render === 'ladder') { ladderQuads(solid, atlas, x, y, z, id); continue; }
    if (b.render === 'cross') { crossQuads(solid, atlas, x, y, z, b); continue; }
    const liquid = b.render === 'liquid';
    // Lava is opaque (you can't see through it): it goes with the solid blocks.
    const out = b.render === 'glass' || (liquid && b.fluid !== 'lava') ? glass : solid;
    const topH = liquid && !BLOCKS[world.get(x, y + 1, z)].liquid ? (b.liquidH ?? 0.875) : 1;

    for (const f of FACES) {
      const nx = x + f.n[0], ny = y + f.n[1], nz = z + f.n[2];
      const nid = world.get(nx, ny, nz);
      const nb = BLOCKS[nid];
      if (nb.opaque) continue;
      if ((b.render === 'glass' || liquid) && nid === id) continue;
      if (liquid && nb.liquid && (f.n[1] !== 0 || (nb.liquidH ?? 1) >= (b.liquidH ?? 1) || BLOCKS[world.get(nx, ny + 1, nz)].liquid)) continue;

      // The two axes along the face, for corner sampling.
      const axis = f.n[0] ? 0 : f.n[1] ? 1 : 2;
      const ta = axis === 0 ? 1 : 0, tb = axis === 2 ? 1 : 2;
      for (let i = 0; i < 4; i++) {
        const v = f.v[i];
        verts[i][0] = x + v[0]; verts[i][1] = y + (v[1] ? (liquid && topH < 1 ? liquidCorner(world, b, x + v[0], y, z + v[2], topH) : topH) : 0); verts[i][2] = z + v[2];
        const da = v[ta] ? 1 : -1, db = v[tb] ? 1 : -1;
        const p1 = [nx, ny, nz], p2 = [nx, ny, nz], p3 = [nx, ny, nz];
        p1[ta] += da; p2[tb] += db; p3[ta] += da; p3[tb] += db;
        const s1 = occludes(world, p1[0], p1[1], p1[2]);
        const s2 = occludes(world, p2[0], p2[1], p2[2]);
        const c = occludes(world, p3[0], p3[1], p3[2]);
        const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + c);
        cols[i] = lin(AO_LEVELS[ao] * (1 - (1 - f.shade) * meshOpts.faceShade));
      }
      const flip = cols[0] + cols[2] < cols[1] + cols[3];
      let uv = tileUV(atlas, b.tiles[f.tile]);
      // Spin grass tops per block so the flower pattern doesn't tile visibly.
      if (id === B.TURF && f.n[1] === 1) {
        const r = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;
        const k = r % 4;
        uv = [uv[k % 4], uv[(k + 1) % 4], uv[(k + 2) % 4], uv[(k + 3) % 4]];
      }
      out.quad(verts, uv, cols, flip);
    }
  }
  return { solid: solid.geometry(), glass: glass.geometry(), flames };
}

// Smooth liquid surfaces: a top corner sits at the average height of the
// (up to 4) cells of the same liquid that share it, full height if any of
// them has liquid on top. No more stair steps between flow levels.
function liquidCorner(world, b, cx, y, cz, own) {
  const fam = b.fluid ?? b.name;
  let sum = 0, n = 0;
  for (let dz = -1; dz <= 0; dz++) for (let dx = -1; dx <= 0; dx++) {
    const nb = BLOCKS[world.get(cx + dx, y, cz + dz)];
    if (!nb?.liquid || (nb.fluid ?? nb.name) !== fam) continue;
    if (BLOCKS[world.get(cx + dx, y + 1, cz + dz)]?.liquid) return 1;
    sum += nb.liquidH ?? 0.875; n++;
  }
  return n ? sum / n : own;
}

function ladderQuads(buf, atlas, x, y, z, id) {
  const [fx, , fz] = LADDER_FACINGS[id - B.LADDER];
  const off = 0.0625;
  const uv = tileUV(atlas, 'ladder');
  let v;
  if (fx === 1) v = [[x + off, y, z + 1], [x + off, y, z], [x + off, y + 1, z], [x + off, y + 1, z + 1]];
  else if (fx === -1) v = [[x + 1 - off, y, z], [x + 1 - off, y, z + 1], [x + 1 - off, y + 1, z + 1], [x + 1 - off, y + 1, z]];
  else if (fz === 1) v = [[x, y, z + off], [x + 1, y, z + off], [x + 1, y + 1, z + off], [x, y + 1, z + off]];
  else v = [[x + 1, y, z + 1 - off], [x, y, z + 1 - off], [x, y + 1, z + 1 - off], [x + 1, y + 1, z + 1 - off]];
  const c = [lin(0.9), lin(0.9), lin(0.9), lin(0.9)];
  buf.quad(v, uv, c, false);
  buf.quad([v[1], v[0], v[3], v[2]], [uv[1], uv[0], uv[3], uv[2]], c, false);
}

function crossQuads(buf, atlas, x, y, z, b) {
  const uv = tileUV(atlas, b.tiles.side);
  // Jitter each plant a little so fields don't look like a grid (webs stay put).
  const r = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;
  const j = b.id === B.COBWEB ? 0 : 0.3;
  const ox = ((r & 7) / 7 - 0.5) * j, oz = (((r >> 3) & 7) / 7 - 0.5) * j;
  const a = b.id === B.COBWEB ? 0.02 : 0.15, c = 1 - a;
  const c0 = [lin(0.95), lin(0.95), lin(0.95), lin(0.95)];
  const q1 = [[x + a + ox, y, z + a + oz], [x + c + ox, y, z + c + oz], [x + c + ox, y + 1, z + c + oz], [x + a + ox, y + 1, z + a + oz]];
  const q2 = [[x + a + ox, y, z + c + oz], [x + c + ox, y, z + a + oz], [x + c + ox, y + 1, z + a + oz], [x + a + ox, y + 1, z + c + oz]];
  for (const q of [q1, q2]) {
    buf.quad(q, uv, c0, false);
    buf.quad([q[1], q[0], q[3], q[2]], [uv[1], uv[0], uv[3], uv[2]], c0, false);
  }
}

// A lone 1x1x1 block centred on the origin, for held items and drops.
// Shaped blocks keep their shape (a fence shows a post with rails), plants
// and webs become two crossed sheets.
export function blockGeometry(id) {
  const atlas = getAtlas();
  const b = BLOCKS[id];
  const buf = new Buf();
  if (b.render === 'shape') {
    for (const rec of compile(itemShape(b), b, atlas)) {
      const verts = rec.verts.map((v) => [v[0] - 0.5, v[1] - 0.5, v[2] - 0.5]);
      const s = rec.glow ? lin(rec.glow) : lin(rec.shade * 0.3 + 0.7);
      buf.quad(verts, rec.uv, [s, s, s, s], false);
    }
    return buf.geometry();
  }
  if (b.render === 'cross') {
    crossQuads(buf, atlas, -0.5, -0.5, -0.5, { ...b, id: B.COBWEB });
    return buf.geometry();
  }
  for (const f of FACES) {
    const verts = f.v.map((v) => [v[0] - 0.5, v[1] - 0.5, v[2] - 0.5]);
    const s = lin(f.shade * 0.3 + 0.7);
    buf.quad(verts, tileUV(atlas, b.tiles[f.tile]), [s, s, s, s], false);
  }
  return buf.geometry();
}
