// Shared building kit for the Infection maps: boxes, stairs, ladders,
// railings, furniture, generic multi-floor buildings and spawn checks.
// Everything is deterministic: randomness only comes from the `r` passed in.
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { standable } from '../../game/nav.js';

export { B, BLOCKS };

// Directions on the ground plane: east = +x, west = -x, south = +z, north = -z.
export const DIR = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] };
export const OPP = { e: 'w', w: 'e', s: 'n', n: 's' };
export const LEFT = { e: 'n', n: 'w', w: 's', s: 'e' };
export const RIGHT = { e: 's', s: 'w', w: 'n', n: 'e' };
// Facing variant order for ladders/stairs/chairs (same order as LADDER_FACINGS
// in blocks.js): +x, -x, +z, -z.
export const FACE = { e: 0, w: 1, s: 2, n: 3 };

export const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

export function fill(w, x0, y0, z0, x1, y1, z1, id) {
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (y0 > y1) [y0, y1] = [y1, y0];
  if (z0 > z1) [z0, z1] = [z1, z0];
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) w.put(x, y, z, id);
}
export const clear = (w, x0, y0, z0, x1, y1, z1) => fill(w, x0, y0, z0, x1, y1, z1, B.AIR);

// Four walls (no floor/roof) of a box.
export function walls(w, x0, y0, z0, x1, y1, z1, id) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) { w.put(x, y, z0, id); w.put(x, y, z1, id); }
    for (let z = z0; z <= z1; z++) { w.put(x0, y, z, id); w.put(x1, y, z, id); }
  }
}

// A one-block ring at height y.
export function ring(w, x0, y, z0, x1, z1, id) { walls(w, x0, y, z0, x1, y, z1, id); }

// Checkerboard / patterned floor: fn(x, z) -> id.
export function pattern(w, x0, y, z0, x1, z1, fn) {
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const id = fn(x, z); if (id != null) w.put(x, y, z, id); }
}

// Stairs that go UP toward `dir`.
export function stair(w, x, y, z, dir, base = B.STAIRS_STONE) { w.put(x, y, z, base + FACE[dir]); }

// A straight flight of n steps starting at (x, y, z) climbing toward dir.
// Step k sits at (x + dx*k, y + k, z + dz*k). Headroom above each step is
// cleared and `support` (if given) fills underneath down to `y0`.
export function flight(w, x, y, z, dir, n, base = B.STAIRS_STONE, support = null, y0 = y, width = 1, side = null) {
  const [dx, dz] = DIR[dir];
  const [sx, sz] = side ? DIR[side] : DIR[RIGHT[dir]];
  for (let i = 0; i < width; i++) {
    for (let k = 0; k < n; k++) {
      const cx = x + dx * k + sx * i, cz = z + dz * k + sz * i, cy = y + k;
      stair(w, cx, cy, cz, dir, base);
      for (let h = 1; h <= 3; h++) w.put(cx, cy + h, cz, B.AIR);
      if (support != null) for (let yy = y0; yy < cy; yy++) w.put(cx, yy, cz, support);
    }
  }
}

// Ladder column from y0 to y1 whose front faces `face` (its wall is behind it).
export function ladder(w, x, z, y0, y1, face) {
  for (let y = y0; y <= y1; y++) w.put(x, y, z, B.LADDER + FACE[face]);
}

// Straight line of blocks (railings, fences, hedges, trims).
export function line(w, x0, y, z0, x1, z1, id, h = 1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  for (let i = 0; i <= n; i++) {
    const x = x0 + Math.sign(x1 - x0) * i, z = z0 + Math.sign(z1 - z0) * i;
    for (let k = 0; k < h; k++) w.put(x, y + k, z, id);
  }
}

export function pillar(w, x, y0, y1, z, id = B.PILLAR, cap = B.YELLOW_TRIM, base = null) {
  for (let y = y0; y <= y1; y++) w.put(x, y, z, id);
  if (cap != null) w.put(x, y1, z, cap);
  if (base != null) w.put(x, y0, z, base);
}

// Lamp post: fence pole with a hanging lantern on an arm.
export function lampPost(w, x, y, z, dir = 'e', h = 4) {
  for (let k = 0; k < h; k++) w.put(x, y + k, z, B.FENCE);
  const [dx, dz] = DIR[dir];
  w.put(x, y + h, z, B.PLANKS_DARK);
  w.put(x + dx, y + h, z + dz, B.FENCE);
  w.put(x + dx, y + h - 1, z + dz, B.LANTERN_HANG);
}

// Hanging banner: a 1 wide cloth strip under a trim block.
export function banner(w, x, y, z, len = 4, cloth = B.FLUFF, top = B.YELLOW_TRIM) {
  w.put(x, y, z, top);
  for (let k = 1; k <= len; k++) w.put(x, y - k, z, cloth);
}

// Table with chairs on free sides. dirs: which sides get a chair.
export function tableSet(w, x, y, z, dirs = ['e', 'w']) {
  w.put(x, y, z, B.TABLE);
  for (const d of dirs) { const [dx, dz] = DIR[d]; if (w.get(x + dx, y, z + dz) === B.AIR) w.put(x + dx, y, z + dz, B.CHAIR + FACE[OPP[d]]); }
}

// A little pile of crates and barrels in a corner-ish area.
export function clutter(w, r, x, y, z, n = 3) {
  const opts = [B.BARREL, B.CRATE_SMALL, B.CRATE, B.BARREL, B.ROPE_COIL];
  for (let i = 0; i < n; i++) {
    const cx = x + (i % 2), cz = z + Math.floor(i / 2);
    if (w.get(cx, y, cz) !== B.AIR) continue;
    const id = pick(r, opts);
    w.put(cx, y, cz, id);
    if (id === B.CRATE && r() < 0.4 && w.get(cx, y + 1, cz) === B.AIR) w.put(cx, y + 1, cz, B.CRATE_SMALL);
  }
}

// Cobwebs tucked into the top corners of a room (x0..x1, z0..z1 interior, ceiling at yc).
export function webs(w, r, x0, z0, x1, z1, yc, chance = 0.6) {
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) if (r() < chance && w.get(x, yc - 1, z) === B.AIR) w.put(x, yc - 1, z, B.COBWEB);
}

// ------------------------------------------------------------ generic building
//
// o: { x0, z0, x1, z1 (outer footprint), y (ground floor block), floors, fh (floor height),
//      wall, trim, floor, window, roof: 'flat'|'gable'|'none', roofMat, gableAxis: 'x'|'z',
//      doors: [[x, z], ...] (perimeter cells), stairs: true, stairBase, rail, attic: bool,
//      furnish: (w, room) => {}, webs: chance, ladderRoof: bool, lantern: bool }
// Returns { roofY, floors: [{ y, x0, z0, x1, z1 }], top: standable rooftop y or null, posts: [...] }
export function building(w, r, o) {
  const { x0, z0, x1, z1, y } = o;
  const floors = o.floors ?? 2, fh = o.fh ?? 5;
  const wall = o.wall ?? B.PLANKS, trim = o.trim ?? null, floorId = o.floor ?? B.PLANKS_DARK;
  const win = o.window ?? B.PANE, rail = o.rail ?? B.RAIL;
  const H = floors * fh;
  const ix0 = x0 + 1, iz0 = z0 + 1, ix1 = x1 - 1, iz1 = z1 - 1;
  const iw = ix1 - ix0 + 1, id = iz1 - iz0 + 1;
  // Shell.
  fill(w, x0, y, z0, x1, y, z1, o.base ?? floorId);
  walls(w, x0, y + 1, z0, x1, y + H, z1, wall);
  clear(w, ix0, y + 1, iz0, ix1, y + H - 1, iz1);
  fill(w, ix0, y + H, iz0, ix1, y + H, iz1, o.ceil ?? floorId);
  if (trim != null) {
    for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) for (let k = 1; k <= H; k++) w.put(cx, y + k, cz, trim);
    for (let f = 1; f <= floors; f++) ring(w, x0, y + f * fh, z0, x1, z1, trim);
  }
  const out = { roofY: y + H, floors: [], posts: [], top: null };
  // Floors and the way up: stairs when there's room, ladders otherwise.
  const useStairs = (o.stairs ?? true) && iw >= fh + 3 && id >= 4;
  const lad = { x: ix1, z: iz0 };   // ladder column in the NE-ish inner corner, against the east wall
  for (let f = 0; f < floors; f++) {
    const fy = y + f * fh;
    out.floors.push({ y: fy, x0: ix0, z0: iz0, x1: ix1, z1: iz1 });
    if (f > 0) fill(w, ix0, fy, iz0, ix1, fy, iz1, floorId);
  }
  const keep = new Set();
  const K = (x, z) => keep.add(`${x},${z}`);
  for (let f = 0; f < floors; f++) {
    const fy = y + f * fh;
    const last = f === floors - 1;
    if (last && !(o.ladderRoof ?? (o.roof === 'flat'))) break;
    const alt = f % 2 === 1;
    if (useStairs && !last && (!alt || iw >= 2 * fh + 4)) {
      // Flight along the back (south) inner wall.
      const sx = alt ? ix1 : ix0, dir = alt ? 'w' : 'e';
      const zz = iz1;
      flight(w, sx, fy + 1, zz, dir, fh, o.stairBase ?? B.STAIRS_PLANK, null);
      const [dx] = DIR[dir];
      // Open the floor above the steps, railing beside the hole.
      for (let k = 0; k < fh - 1; k++) { w.put(sx + dx * k, fy + fh, zz, B.AIR); if (id > 3) w.put(sx + dx * k, fy + fh + 1, zz - 1, rail); }
      for (let k = -1; k <= fh; k++) { K(sx + dx * k, zz); K(sx + dx * k, zz - 1); }
    } else {
      // Ladder through a hatch.
      const top = last ? y + H : fy + fh;
      ladder(w, lad.x, lad.z, fy + 1, top, 'w');
      w.put(lad.x, top, lad.z, B.LADDER + FACE.w);
      K(lad.x, lad.z); K(lad.x - 1, lad.z); K(lad.x, lad.z + 1);
    }
  }
  // Windows on every floor.
  for (let f = 0; f < floors; f++) {
    const wy = y + f * fh + 2;
    const step = o.windowEvery ?? 3;
    for (let x = x0 + 2; x <= x1 - 2; x += step) for (const z of [z0, z1]) { w.put(x, wy, z, win); if (fh > 4) w.put(x, wy + 1, z, win); }
    for (let z = z0 + 2; z <= z1 - 2; z += step) for (const x of [x0, x1]) { w.put(x, wy, z, win); if (fh > 4) w.put(x, wy + 1, z, win); }
  }
  // Doors (2 high, ground floor) + keep the inside of each door clear.
  for (const [dx, dz] of o.doors ?? []) {
    w.put(dx, y + 1, dz, B.AIR); w.put(dx, y + 2, dz, B.AIR);
    if (o.doorH === 3) w.put(dx, y + 3, dz, B.AIR);
    const ix = Math.min(ix1, Math.max(ix0, dx)), iz = Math.min(iz1, Math.max(iz0, dz));
    K(ix, iz); K(dx, dz);
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) K(ix + ax, iz + az);
  }
  // Roof.
  if (o.roof === 'flat') {
    ring(w, x0, y + H + 1, z0, x1, z1, o.parapet ?? wall);
    for (let x = x0 + 2; x <= x1 - 2; x += 3) { w.put(x, y + H + 1, z0, rail); w.put(x, y + H + 1, z1, rail); }
    for (let z = z0 + 2; z <= z1 - 2; z += 3) { w.put(x0, y + H + 1, z, rail); w.put(x1, y + H + 1, z, rail); }
    fill(w, ix0, y + H, iz0, ix1, y + H, iz1, o.roofMat ?? floorId);
    if (o.ladderRoof !== false) {
      w.put(lad.x, y + H, lad.z, B.LADDER + FACE.w);
      // Rail on the open side of the corner hatch: step out straight (west), not diagonally.
      if (w.get(lad.x, y + H + 1, lad.z + 1) === B.AIR) w.put(lad.x, y + H + 1, lad.z + 1, rail);
    }
    out.top = y + H + 1;
    out.posts.push({ x: (x0 + x1) / 2 + 0.5, y: y + H + 1, z: (z0 + z1) / 2 + 0.5 });
  } else if (o.roof === 'gable') {
    gable(w, x0, y + H, z0, x1, z1, o.gableAxis ?? (x1 - x0 >= z1 - z0 ? 'x' : 'z'), o.roofMat ?? B.ROOF, wall, o.attic ? win : null, o.overhang ?? 1);
    if (o.attic) {
      // Attic hatch: a ladder up into the roof space.
      w.put(lad.x, y + H, lad.z, B.LADDER + FACE.w);
      ladder(w, lad.x, lad.z, y + H - fh + 1, y + H, 'w');
      K(lad.x, lad.z); K(lad.x - 1, lad.z);
      out.attic = { y: y + H };
      if (o.webs) webs(w, r, ix0 + 1, iz0 + 1, ix1 - 1, iz1 - 1, y + H + 3, o.webs);
      if (r() < 0.8) clutter(w, r, ix0 + 1, y + H + 1, Math.floor((iz0 + iz1) / 2), 3);
    }
  }
  // Furniture and lanterns.
  for (const fl of out.floors) {
    const room = { ...fl, keep, ceil: fl.y + fh, r };
    if (o.lantern !== false && iw > 4 && id > 4) w.put(Math.floor((ix0 + ix1) / 2), fl.y + fh - 1, Math.floor((iz0 + iz1) / 2), B.LANTERN_HANG);
    o.furnish?.(w, room);
    if (o.webs) webs(w, r, ix0, iz0, ix1, iz1, fl.y + fh, o.webs * 0.5);
  }
  out.keep = keep;
  return out;
}

// Pitched roof over a box whose top floor is at y (outer x0..x1, z0..z1).
// The ridge runs along `axis`. Gable ends are filled with the wall block.
export function gable(w, x0, y, z0, x1, z1, axis, mat, wall, win = null, ov = 1) {
  if (axis === 'x') {
    const span = z1 - z0;
    for (let k = 0; k <= Math.ceil(span / 2); k++) {
      const yy = y + 1 + k, za = z0 - 1 + k, zb = z1 + 1 - k;
      if (za > zb) break;
      for (let x = x0 - ov; x <= x1 + ov; x++) {
        w.put(x, yy, za, mat); w.put(x, yy, zb, mat);
        if (k > 0 && za < zb) for (let z = za + 1; z < zb; z++) if (x === x0 || x === x1) w.put(x, yy, z, wall);
      }
    }
    if (win) { const mz = Math.floor((z0 + z1) / 2); for (const x of [x0, x1]) { w.put(x, y + 2, mz, win); w.put(x, y + 2, mz + ((z1 - z0) % 2 ? 1 : 0), win); } }
  } else {
    const span = x1 - x0;
    for (let k = 0; k <= Math.ceil(span / 2); k++) {
      const yy = y + 1 + k, xa = x0 - 1 + k, xb = x1 + 1 - k;
      if (xa > xb) break;
      for (let z = z0 - ov; z <= z1 + ov; z++) {
        w.put(xa, yy, z, mat); w.put(xb, yy, z, mat);
        if (k > 0 && xa < xb) for (let x = xa + 1; x < xb; x++) if (z === z0 || z === z1) w.put(x, yy, z, wall);
      }
    }
    if (win) { const mx = Math.floor((x0 + x1) / 2); for (const z of [z0, z1]) { w.put(mx, y + 2, z, win); w.put(mx + ((x1 - x0) % 2 ? 1 : 0), y + 2, z, win); } }
  }
}

// Default house furnishing: table set, shelves, clutter, avoiding `keep` cells.
export function furnishHome(w, room) {
  const { x0, z0, x1, z1, y, keep, r } = room;
  const free = (x, z) => !keep.has(`${x},${z}`) && w.get(x, y + 1, z) === B.AIR && w.get(x, y + 2, z) === B.AIR && w.solidAt(x, y, z);
  const cx = Math.floor((x0 + x1) / 2), cz = Math.floor((z0 + z1) / 2);
  if (x1 - x0 >= 4 && z1 - z0 >= 4 && free(cx, cz) && free(cx + 1, cz) && free(cx - 1, cz)) tableSet(w, cx, y + 1, cz, ['e', 'w']);
  // Shelves along the north wall, leaving gaps.
  for (let x = x0; x <= x1; x++) if (free(x, z0) && (x - x0) % 4 < 2 && r() < 0.7) { w.put(x, y + 1, z0, B.SHELF); if (r() < 0.5) w.put(x, y + 2, z0, B.SHELF); }
  // Clutter in a corner.
  const corners = [[x0, z1], [x1, z1], [x0, z0 + 1]].filter(([x, z]) => free(x, z));
  if (corners.length) { const [x, z] = pick(r, corners); clutter(w, r, x === x1 ? x - 1 : x, y + 1, z === z1 ? z - 1 : z, 2); }
}

// ------------------------------------------------------------ boundaries & checks

// Invisible walls around the map edge (and on top of any outer wall).
export function fence(w, inset = 0) {
  const N = w.sx - 1 - inset, M = w.sz - 1 - inset;
  for (let y = 1; y < w.sy; y++) {
    for (let x = inset; x <= N; x++) { if (!w.get(x, y, inset)) w.put(x, y, inset, B.BARRIER); if (!w.get(x, y, M)) w.put(x, y, M, B.BARRIER); }
    for (let z = inset; z <= M; z++) { if (!w.get(inset, y, z)) w.put(inset, y, z, B.BARRIER); if (!w.get(N, y, z)) w.put(N, y, z, B.BARRIER); }
  }
}

// Nearest standable cell to (x, y, z) within r blocks; prefers the same height.
export function findStand(w, x, y, z, rad = 4) {
  x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
  for (let d = 0; d <= rad; d++) {
    for (const dy of [0, 1, -1, 2, -2, 3]) {
      for (let dz = -d; dz <= d; dz++) for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== d) continue;
        const cx = x + dx, cy = y + dy, cz = z + dz;
        if (standable(w, cx, cy, cz) && !BLOCKS[w.get(cx, cy, cz)].climbable && !BLOCKS[w.get(cx, cy, cz)].liquid && open3(w, cx, cy, cz)) return { x: cx + 0.5, y: cy, z: cz + 0.5 };
      }
    }
  }
  return null;
}

// Room to stand: the cell and the one above are empty of anything solid,
// and the player box (0.6 wide) doesn't clip neighbours' collision.
function open3(w, x, y, z) {
  for (let k = 0; k < 2; k++) { const b = BLOCKS[w.get(x, y + k, z)]; if (b.solid || b.id === B.COBWEB) return false; }
  return true;
}

// Fix up a list of points so every one is a valid standing spot.
export function settle(w, list, rad = 5) {
  const out = [];
  for (const p of list) {
    const s = findStand(w, p.x, p.y, p.z, rad);
    if (s) out.push({ ...s, yaw: p.yaw ?? 0 });
  }
  return out;
}
