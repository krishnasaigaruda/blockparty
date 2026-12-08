// Building kit for the Hide & Seek maps: ground, walls, floors, roofs,
// stairs, furniture sets and the seekers' waiting room. Everything is
// deterministic: randomness only comes from the `r` passed in, so every
// machine builds the same map from the game seed.
import { B, BLOCKS } from '../../../engine/world/blocks.js';

export { B, BLOCKS };
export const SX = 112, SY = 48, SZ = 112;
export const GY = 8, F = GY + 1;                 // grass top, standing level
// Facings: stairs climb toward, chairs / sofas / counters face toward +x, -x, +z, -z.
export const E = 0, W = 1, S = 2, N = 3;
const STEP = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function makeKit(w, r) {
  const P = (x, y, z, id) => w.put(x, y, z, id);
  const G = (x, y, z) => w.get(x, y, z);
  const air = (x, y, z) => G(x, y, z) === B.AIR;
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const fill = (x0, y0, z0, x1, y1, z1, id) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) P(x, y, z, id);
  };
  const clear = (x0, y0, z0, x1, y1, z1) => fill(x0, y0, z0, x1, y1, z1, B.AIR);
  const ring = (x0, y, z0, x1, z1, id) => {
    for (let x = x0; x <= x1; x++) { P(x, y, z0, id); P(x, y, z1, id); }
    for (let z = z0; z <= z1; z++) { P(x0, y, z, id); P(x1, y, z, id); }
  };
  const walls = (x0, y0, z0, x1, y1, z1, id) => { for (let y = y0; y <= y1; y++) ring(x0, y, z0, x1, z1, id); };
  // A block that has facing variants gets the variant for f; others stay as they are.
  const face = (base, f = 0) => (BLOCKS[base]?.facing >= 0 && BLOCKS[base].variantOf === base ? base + f : base);
  const put = (x, y, z, base, f = 0) => P(x, y, z, face(base, f));
  const putIf = (x, y, z, base, f = 0) => { if (air(x, y, z)) put(x, y, z, base, f); };
  const rooms = [];
  const room = (name, x, y, z, rad) => rooms.push({ name, x: x + 0.5, y, z: z + 0.5, r: rad });

  // Whole-world ground layers with `top` as the surface.
  const ground = (top = B.TURF) => {
    fill(0, 0, 0, SX - 1, 0, SZ - 1, B.BEDROCK);
    fill(0, 1, 0, SX - 1, GY - 3, SZ - 1, B.STONE);
    fill(0, GY - 2, 0, SX - 1, GY - 1, SZ - 1, B.LOAM);
    fill(0, GY, 0, SX - 1, GY, SZ - 1, top);
  };
  // Invisible walls just outside the play area and around the world edge.
  const bounds = (x0, z0, x1, z1) => {
    for (let y = 1; y < SY; y++) {
      for (let x = x0 - 1; x <= x1 + 1; x++) { if (y >= F) { P(x, y, z0 - 1, B.BARRIER); P(x, y, z1 + 1, B.BARRIER); } }
      for (let z = z0 - 1; z <= z1 + 1; z++) { if (y >= F) { P(x0 - 1, y, z, B.BARRIER); P(x1 + 1, y, z, B.BARRIER); } }
    }
  };
  // Pattern floor: fn(x, z) -> id.
  const floor = (x0, z0, x1, z1, y, fn) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const id = typeof fn === 'function' ? fn(x, z) : fn; if (id != null) P(x, y, z, id); } };
  const checker = (a, b) => (x, z) => ((x + z) & 1 ? a : b);

  // Gable roof of stairs over [x0..x1] x [z0..z1] from height y (ridge along `axis`).
  // The gable ends are filled with `end` (with `post` timbers every 4 blocks);
  // the overhang is one block.
  const gable = (x0, z0, x1, z1, y, axis, base, end, slab = B.SLAB_PLANK, post = null) => {
    const span = axis === 'x' ? z1 - z0 + 1 : x1 - x0 + 1;
    const n = Math.floor((span + 2) / 2);            // rows from each eave (the overhang counts)
    for (let k = 0; k < n; k++) {
      if (axis === 'x') {
        for (let x = x0 - 1; x <= x1 + 1; x++) { P(x, y + k, z0 - 1 + k, base + S); P(x, y + k, z1 + 1 - k, base + N); }
        if (end) for (let z = z0 + k; z <= z1 - k; z++) { const id = post && (z - z0) % 4 === 0 ? post : end; P(x0, y + k, z, id); P(x1, y + k, z, id); }
      } else {
        for (let z = z0 - 1; z <= z1 + 1; z++) { P(x0 - 1 + k, y + k, z, base + E); P(x1 + 1 - k, y + k, z, base + W); }
        if (end) for (let x = x0 + k; x <= x1 - k; x++) { const id = post && (x - x0) % 4 === 0 ? post : end; P(x, y + k, z0, id); P(x, y + k, z1, id); }
      }
    }
    if (span % 2 === 1) {                             // odd: one ridge row of slabs
      if (axis === 'x') for (let x = x0 - 1; x <= x1 + 1; x++) P(x, y + n - 1, z0 - 1 + n, slab);
      else for (let z = z0 - 1; z <= z1 + 1; z++) P(x0 - 1 + n, y + n - 1, z, slab);
    }
    return y + n;
  };
  // Hip roof: stairs on all four sides, flat `top` once it gets narrow.
  const hip = (x0, z0, x1, z1, y, base, top, levels = 99) => {
    for (let k = 0; k < levels; k++) {
      const xa = x0 - 1 + k, xb = x1 + 1 - k, za = z0 - 1 + k, zb = z1 + 1 - k;
      if (xb - xa < 2 || zb - za < 2) { if (xb >= xa && zb >= za) fill(xa, y + k, za, xb, y + k, zb, top); return; }
      if (k >= 1) fill(xa + 1, y + k, za + 1, xb - 1, y + k, zb - 1, top);
      for (let x = xa; x <= xb; x++) { P(x, y + k, za, base + S); P(x, y + k, zb, base + N); }
      for (let z = za + 1; z <= zb - 1; z++) { P(xa, y + k, z, base + E); P(xb, y + k, z, base + W); }
    }
  };
  // Straight flight of n steps from (x, y, z) climbing toward dir, `width` wide
  // (extending to the right of the climb unless `side` is given). Headroom is
  // cleared and `support` fills underneath.
  const flight = (x, y, z, dir, n, base = B.STAIRS_PLANK, support = null, width = 1, side = null) => {
    const [dx, dz] = STEP[dir];
    const [sx, sz] = side != null ? STEP[side] : STEP[[S, N, W, E][dir]];
    for (let i = 0; i < width; i++) for (let k = 0; k < n; k++) {
      const cx = x + dx * k + sx * i, cz = z + dz * k + sz * i, cy = y + k;
      P(cx, cy, cz, base + dir);
      for (let h = 1; h <= 3; h++) P(cx, cy + h, cz, B.AIR);
      if (support != null) for (let yy = y; yy < cy; yy++) P(cx, yy, cz, support);
    }
  };
  // Windows of width `wd` and height `ht` every `every` blocks along each wall
  // of a box (skipping the corners), starting at height y.
  const windows = (x0, z0, x1, z1, y, { every = 4, wd = 2, ht = 2, id = B.PANE, skip = null } = {}) => {
    for (let x = x0 + 2; x + wd - 1 <= x1 - 2; x += every) for (const z of [z0, z1]) if (!skip?.(x, z)) fill(x, y, z, x + wd - 1, y + ht - 1, z, id);
    for (let z = z0 + 2; z + wd - 1 <= z1 - 2; z += every) for (const x of [x0, x1]) if (!skip?.(x, z)) fill(x, y, z, x, y + ht - 1, z + wd - 1, id);
  };
  // A doorway (2 high) at x..x2, z..z2.
  const door = (x, y, z, x2 = x, z2 = z, h = 2) => clear(x, y, z, x2, y + h - 1, z2);

  // A pile of props in an area, leaving gaps (hiding spots), some stacked.
  const clutter = (x0, y, z0, x1, z1, opts, density = 0.6, stack = 0.3) => {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (!air(x, y, z) || r() > density) continue;
      const id = pick(opts);
      put(x, y, z, id, Math.floor(r() * 4));
      if (BLOCKS[id].render === 'cube' && r() < stack && air(x, y + 1, z)) put(x, y + 1, z, r() < 0.5 ? id : B.CRATE_SMALL);
    }
  };
  // Props along a wall run (one cell in from it), with gaps.
  const lineProps = (x0, z0, x1, z1, y, opts, f = 0, density = 0.75) => {
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (air(x, y, z) && r() < density) put(x, y, z, pick(opts), f);
  };
  // A table row (len along x or z) with chairs on both long sides facing in.
  const tableRow = (x, y, z, len, alongX, table = B.TABLE, chair = B.CHAIR, gaps = 0.15) => {
    for (let i = 0; i < len; i++) {
      const tx = alongX ? x + i : x, tz = alongX ? z : z + i;
      P(tx, y, tz, table);
      if (alongX) { if (r() > gaps) put(tx, y, tz - 1, chair, S); if (r() > gaps) put(tx, y, tz + 1, chair, N); }
      else { if (r() > gaps) put(tx - 1, y, tz, chair, E); if (r() > gaps) put(tx + 1, y, tz, chair, W); }
    }
  };
  // Small square table with up to four chairs.
  const tableSet = (x, y, z, table = B.TABLE, chair = B.CHAIR, top = null) => {
    P(x, y, z, table);
    if (top) P(x, y + 1, z, top);
    putIf(x - 1, y, z, chair, E); putIf(x + 1, y, z, chair, W); putIf(x, y, z - 1, chair, S); if (r() < 0.6) putIf(x, y, z + 1, chair, N);
  };
  // Bed: pillow end at (x, z), the foot one block toward dir.
  const bed = (x, y, z, dir, col = B.FLUFF_RED) => {
    const [dx, dz] = STEP[dir];
    P(x, y, z, B.FLUFF_WHITE); P(x + dx, y, z + dz, col);
  };
  // Ceiling light: hanging lantern under a ceiling at y.
  const lamp = (x, y, z, id = B.LANTERN_HANG) => P(x, y - 1, z, id);
  // A tree (trunk + round crown) that keeps to its cells.
  const tree = (x, y, z, { log = B.OAK_LOG, leaf = B.OAK_LEAF, h = 4 } = {}) => {
    for (let i = 0; i < h; i++) P(x, y + i, z, log);
    for (let dy = h - 2; dy <= h + 1; dy++) {
      const rr = dy >= h ? 1 : 2;
      for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
        if (Math.abs(dx) === rr && Math.abs(dz) === rr && (dy === h + 1 || r() < 0.5)) continue;
        if (air(x + dx, y + dy, z + dz)) P(x + dx, y + dy, z + dz, leaf);
      }
    }
  };
  // Seekers' waiting room: walls of `wall`, a ceiling, benches and a lamp. The
  // `door` cells are solid until the hunt starts (the mode opens them).
  const seekerRoom = (x0, z0, x1, z1, y, wall, doorCells, { ceil = B.PLANKS_DARK, floorId = B.STONE_TILES, doorId = B.PLANKS_DARK, h = 4, yaw = 0 } = {}) => {
    floor(x0 + 1, z0 + 1, x1 - 1, z1 - 1, y - 1, floorId);
    walls(x0, y, z0, x1, y + h - 1, z1, wall);
    fill(x0, y + h, z0, x1, y + h, z1, ceil);
    clear(x0 + 1, y, z0 + 1, x1 - 1, y + h - 1, z1 - 1);
    for (const [x, yy, z] of doorCells) P(x, yy, z, doorId);
    P(Math.floor((x0 + x1) / 2), y + h - 1, Math.floor((z0 + z1) / 2), B.LANTERN_HANG);
    const cell = { x0: x0 + 1, x1: x1 - 1, z0: z0 + 1, z1: z1 - 1, y };
    const cellSpawn = { x: (x0 + x1) / 2 + 0.5, y, z: (z0 + z1) / 2 + 0.5, yaw };
    return { cell, cellSpawn, door: doorCells };
  };
  // Hider spawn points in a grid over an open area.
  const spawnGrid = (x0, z0, x1, z1, y, step = 2) => {
    const out = [];
    for (let z = z0; z <= z1; z += step) for (let x = x0; x <= x1; x += step) out.push({ x: x + 0.5, y, z: z + 0.5, yaw: 0 });
    return out;
  };
  // Grass tufts and flowers on open turf in an area.
  const lawn = (x0, z0, x1, z1, k = 0.08) => {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (G(x, GY, z) !== B.TURF || !air(x, F, z)) continue;
      const v = r();
      if (v < k) P(x, F, z, B.TALL_GRASS);
      else if (v < k + 0.015) P(x, F, z, r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
    }
  };

  return { w, r, P, G, air, pick, fill, clear, ring, walls, face, put, putIf, rooms, room, ground, bounds, floor, checker, gable, hip, flight, windows, door, clutter, lineProps, tableRow, tableSet, bed, lamp, tree, seekerRoom, spawnGrid, lawn };
}
