// Shared helpers for the two-sided battle maps (War and Capture the Flag):
// mirrored writers, terrain, cover, map picking. Maps are built on the red
// (west, x < W/2) half and mirrored to the blue half so both teams get the
// same layout; team-coloured blocks swap colour on the way across.
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { mulberry32 } from '../../engine/world/textures.js';
import { noise2 } from '../../game/worldgen.js';
import { findStand as standNear, settle as settleList } from './kit.js';

export { B, BLOCKS, noise2 };

export const RED = 0, BLUE = 1;
const FLIPS = () => [B.LADDER, B.STAIRS_STONE, B.STAIRS_PLANK, B.CHAIR];

// Blocks with facing variants (+x, -x, +z, -z) turn round in the mirror too.
function turned(id, map) {
  const b = BLOCKS[id];
  if (b && b.facing >= 0 && b.variantOf != null && BLOCKS[b.variantOf]?.facing === 0) return b.variantOf + map[b.facing];
  return id;
}

export function mirrorId(id) {
  for (const base of FLIPS()) if (id >= base && id < base + 4) return base + [1, 0, 2, 3][id - base];
  if (BLOCKS[id]?.facing >= 0) return turned(id, [1, 0, 2, 3]);
  if (id === B.FLUFF + RED) return B.FLUFF + BLUE;
  if (id === B.FLUFF + BLUE) return B.FLUFF + RED;
  if (id === B.CLAY + RED) return B.CLAY + BLUE;
  if (id === B.CLAY + BLUE) return B.CLAY + RED;
  return id;
}
export function flipZId(id) {
  for (const base of FLIPS()) if (id >= base && id < base + 4) return base + [0, 1, 3, 2][id - base];
  if (BLOCKS[id]?.facing >= 0) return turned(id, [0, 1, 3, 2]);
  return id;
}

// Writes land on (x) and on the mirrored column (sx - 1 - x).
export function mirrorX(w) {
  const mx = (x) => w.sx - 1 - x;
  return {
    sx: w.sx, sy: w.sy, sz: w.sz, base: w,
    get: (x, y, z) => w.get(x, y, z),
    solidAt: (x, y, z) => w.solidAt(x, y, z),
    put: (x, y, z, id) => { w.put(x, y, z, id); w.put(mx(x), y, z, mirrorId(id)); },
  };
}
// Writes also land mirrored in z around the line z = (sz - 1) / 2.
export function mirrorZ(M) {
  const mz = (z) => M.sz - 1 - z;
  return {
    sx: M.sx, sy: M.sy, sz: M.sz, base: M.base ?? M,
    get: (x, y, z) => M.get(x, y, z),
    solidAt: (x, y, z) => M.solidAt(x, y, z),
    put: (x, y, z, id) => { M.put(x, y, z, id); M.put(x, y, mz(z), flipZId(id)); },
  };
}

export const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

// Fill a column from bedrock up to h with layered material.
// mat(y, h) -> id (top first). Returns nothing.
export function column(M, x, z, h, top, sub = B.LOAM, deep = B.STONE) {
  M.put(x, 0, z, B.BEDROCK);
  for (let y = 1; y <= h; y++) M.put(x, y, z, y === h ? top : y > h - 3 ? sub : deep);
}

// Terrain over the red half: hf(x, z) -> height, mat(x, z, h) -> [top, sub, deep].
// Returns the full-width ground height array (index z * W + x).
export function terrain(M, hf, mat) {
  const W = M.sx, D = M.sz;
  const ground = new Int16Array(W * D);
  for (let z = 0; z < D; z++) for (let x = 0; x < W / 2; x++) {
    const h = hf(x, z);
    ground[z * W + x] = h; ground[z * W + (W - 1 - x)] = h;
    const [top, sub, deep] = mat(x, z, h);
    column(M, x, z, h, top, sub ?? B.LOAM, deep ?? B.STONE);
  }
  return ground;
}

// Invisible wall on the outer ring (and a raised rim of `id` below it).
export function boundary(w, inset = 1) {
  const N = w.sx - 1 - inset, M = w.sz - 1 - inset;
  for (let y = 1; y < w.sy - 1; y++) {
    for (let x = inset; x <= N; x++) for (const z of [inset, M]) if (!w.get(x, y, z)) w.put(x, y, z, B.BARRIER);
    for (let z = inset; z <= M; z++) for (const x of [inset, N]) if (!w.get(x, y, z)) w.put(x, y, z, B.BARRIER);
  }
}

// Hay + slab sandbags (1.5 high: hides the body, not the head).
export function sandbags(M, x0, z0, x1, z1, y, mat = B.HAY, cap = B.SLAB_STONE) {
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) { M.put(x, y, z, mat); M.put(x, y + 1, z, cap); }
}

// A 2x2 boulder sitting on ground height y (stand height y + 1).
export function rock(M, r, x, z, y, a = B.STONE, b = B.COBBLE) {
  for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 1; dz++) {
    M.put(x + dx, y + 1, z + dz, (dx + dz) % 2 ? b : a);
    if (r() < 0.55) M.put(x + dx, y + 2, z + dz, a);
  }
}

// Bot cover points: standable cells hugging something 2 high (or a slab-capped half wall).
export function coverPoints(w, x0, x1, z0, z1, yMax) {
  const out = [];
  for (let z = z0; z < z1; z += 2) for (let x = x0; x < x1; x += 2) {
    const y = w.surface(x, z, yMax);
    if (y <= 0) continue;
    if (w.get(x, y, z) || w.get(x, y + 1, z)) continue;
    if (BLOCKS[w.get(x, y - 1, z)]?.liquid) continue;
    let tall = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (w.solidAt(x + dx, y, z + dz) && (w.solidAt(x + dx, y + 1, z + dz) || w.get(x + dx, y + 1, z + dz) === B.SLAB_STONE)) tall++;
    }
    if (tall) out.push({ x: x + 0.5, y, z: z + 0.5 });
  }
  return out;
}

// Pick a map from the seed (every machine builds the same one); the host can
// force one with game.opts.map, in which case the seed is nudged so joiners
// pick the same index. Returns { def, rand }.
export function pickMap(maps, rand, ctx = {}) {
  const g = ctx.game;
  let seed = (ctx.seed ?? 0) >>> 0;
  let idx = seed % maps.length;
  const want = g?.opts?.map;
  if (want && g.role !== 'client') {
    const j = maps.findIndex((m) => m.id === want);
    if (j >= 0 && j !== idx) {
      seed = seed - idx + j;
      if (seed >= 2 ** 31) seed -= maps.length;
      g.seed = seed;
      rand = mulberry32(seed);
      idx = j;
    }
  }
  return { def: maps[idx], rand, seed };
}

// ------------------------------------------------------------ finishing

const mirRect = (r, W) => ({ ...r, x0: W - r.x1, x1: W - r.x0 });
const mirPt = (p, W) => ({ ...p, x: W - p.x });

// War maps describe their red half; this mirrors it into the full map.
// o: { spawns: [[x, y, z]] red team spawns, ffa: [[x, y, z]] free-for-all spawns
//      (red half, mirrored), lanes: { name: [[x, z]] red gate -> centre },
//      perches: [[x, y, z]], base: { x0, x1, z0, z1, y }, gy, top, lobby }
export function finishWar(w, o) {
  const W = w.sx;
  const face = (p, tx, tz) => ({ ...p, yaw: yawTo(tx - p.x, tz - p.z) });
  const cz = w.sz / 2;
  const top = o.top ?? o.gy + 10;
  const fix = (list, rad = 3) => settleList(w, list.map(([x, y, z]) => ({ x, y: y ?? w.surface(Math.floor(x), Math.floor(z), top), z })), rad);
  const red = fix(o.spawns).map((p) => face(p, W / 2, cz));
  const blue = red.map((p) => face(mirPt(p, W), W / 2, cz));
  const ffaHalf = fix(o.ffa);
  const ffa = [...ffaHalf, ...ffaHalf.map((p) => mirPt(p, W))].map((p) => face(p, W / 2, cz));
  const lanes = {};
  for (const [k, pts] of Object.entries(o.lanes)) lanes[k] = [...pts, ...pts.slice().reverse().map(([x, z]) => [W - x, z])];
  const perch = fix(o.perches, 2);
  return {
    spawns: [...red, ...blue], teamSpawns: [red, blue], ffaSpawns: ffa,
    lobby: o.lobby ?? { x: W / 2, y: o.gy + 1, z: cz, yaw: 0 },
    lanes, perches: [perch, perch.map((p) => mirPt(p, W))],
    bases: [o.base, mirRect(o.base, W)],
    gy: o.gy, top, voidY: -10,
  };
}

// CTF maps describe their red half; this mirrors it into the full map.
// o: { flag: { x, y, z } (stand height y + 0.5 above the dais block top), spawns: [[x, y, z]],
//      lanes: { center, north, south: [[x, y, z]] red flag -> centre }, posts: [[x, y, z]],
//      halls: [{ x0, x1, z0, z1, y0, y1 }] red spawn rooms, base: { x0, x1, z0, z1, y } red fort,
//      gy, lowY (dropped flags below this go home), lobby }
export function finishCtf(w, o) {
  const W = w.sx;
  const flagHome = [{ ...o.flag }, mirPt(o.flag, W)];
  const face = (p, f) => ({ ...p, yaw: yawTo(f.x - p.x, f.z - p.z) });
  const red = settleList(w, o.spawns.map(([x, y, z]) => ({ x, y, z })), 2).map((p) => face(p, flagHome[0]));
  const blue = red.map((p) => face(mirPt(p, W), flagHome[1]));
  const lanes = {};
  for (const [k, pts] of Object.entries(o.lanes)) {
    const fixed = pts.map(([x, y, z]) => standNear(w, x, y, z, 3) ?? { x, y, z });
    lanes[k] = [...fixed, ...fixed.slice().reverse().map((p) => mirPt(p, W))];
  }
  const posts = settleList(w, o.posts.map(([x, y, z]) => ({ x, y, z })), 2);
  return {
    spawns: [...red, ...blue], teamSpawns: [red, blue], flagHome, mid: W / 2,
    lobby: o.lobby ?? { x: W / 2, y: o.gy + 6, z: w.sz / 2, yaw: 0 },
    lanes, posts: [posts, posts.map((p) => mirPt(p, W))],
    halls: [o.halls, o.halls.map((r) => mirRect(r, W))],
    bases: [o.base, mirRect(o.base, W)],
    gy: o.gy, lowY: o.lowY ?? o.gy - 6, voidY: -10,
  };
}

