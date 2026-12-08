// Survival dimensions, terrain side: the Ember Depths (a hot cave world) and
// the Far Isles (pale islands over the void), plus the strongholds hidden
// under the Overworld.
//
// HOW DIMENSIONS ARE STORED: all three live in the ONE endless ChunkedWorld
// (x and z run 0 .. 32767), in separate bands of x:
//
//   x <  4096           the Ember Depths, centred on (2048, 16384); a block
//                       there is 8 Overworld blocks (coordinates scale 1:8)
//   4096 <= x < 28672   the Overworld (new worlds start at 16384, 16384)
//   x >= 28672          the Far Isles, main island at (30720, 16384)
//
// so the renderer, chunk streaming, saving of edits, multiplayer block
// relays, mobs and drops all work unchanged; the dimension of anything is
// just a function of its x. A barrier wall closes each band edge. The world
// generator is wrapped: each column is filled by the generator of its band.
//
// Everything is deterministic per column from the seed (same rules as
// chunkgen.js): structures are planned per region from pure inputs, cached,
// and each column writes only its own cells.
import { B } from '../../engine/world/blocks.js';
import { mulberry32, noise2 } from '../../game/worldgen.js';
import { SB } from './items.js';

export const ORIGIN = 16384;
export const NETHER_MAX_X = 4096;
export const END_MIN_X = 28672;
export const NX = 2048, NZ = 16384;      // Ember Depths centre (= Overworld origin / 8)
export const EX = 30720, EZ = 16384;     // Far Isles main island centre
export const LAVA_Y = 24;                // the lava sea's surface
export const MAIN_R = 70;                // main island radius
export const MAIN_TOP = 52;              // main island ground (top solid y)
export const PILLAR_RING = 40;
export const OUTER_ARRIVAL = { x: EX, z: EZ + 900 };   // where the gateway leads
export const ARRIVAL_SPOT = { x: EX + 56, z: EZ };     // landing platform from the Overworld

export const dimOfX = (x) => (x < NETHER_MAX_X ? 'nether' : x >= END_MIN_X ? 'end' : 'over');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const toNether = (x, z) => ({ x: clamp(NX + (x - ORIGIN) / 8, 300, NETHER_MAX_X - 300), z: NZ + (z - ORIGIN) / 8 });
export const toOver = (x, z) => ({ x: clamp(ORIGIN + (x - NX) * 8, NETHER_MAX_X + 400, END_MIN_X - 400), z: ORIGIN + (z - NZ) * 8 });

function hashInt(a, b, c) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 15)) >>> 0;
}
const h01 = (a, b, c) => hashInt(a, b, c) / 4294967296;
const sm = (t) => t * t * (3 - 2 * t);

// Smooth 3D value noise (0..1) on the integer lattice.
function vn3(S, x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = sm(x - xi), fy = sm(y - yi), fz = sm(z - zi);
  const v = (i, j, k) => h01(xi + i + S, yi + j, (zi + k) ^ (S * 31));
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(v(0, 0, 0), v(1, 0, 0), fx), l(v(0, 1, 0), v(1, 1, 0), fx), fy),
    l(l(v(0, 0, 1), v(1, 0, 1), fx), l(v(0, 1, 1), v(1, 1, 1), fx), fy), fz);
}

// ======================================================================
// Structure plans: lists of box operations, applied clipped to a column.
//   { b: [x0, y0, z0, x1, y1, z1], id }            fill (id B.AIR carves)
//   { b, shell: id, mix: [ids] }                   walls/floor/roof of id (or a
//                                                  per-cell mix), air inside
//   { p: [x, y, z], id, chest: theme }             one block (and a loot chest)
// ======================================================================
function applyPlan(plan, X0, Z0, put, chestAt) {
  const [px0, , pz0, px1, , pz1] = plan.bounds;
  if (px1 < X0 || px0 > X0 + 15 || pz1 < Z0 || pz0 > Z0 + 15) return;
  for (const op of plan.ops) {
    if (op.p) {
      const [x, y, z] = op.p;
      if (x < X0 || x > X0 + 15 || z < Z0 || z > Z0 + 15) continue;
      put(x, y, z, op.id);
      if (op.chest) chestAt(x, y, z, op.chest);
      continue;
    }
    const [x0, y0, z0, x1, y1, z1] = op.b;
    const ax = Math.max(x0, X0), bx = Math.min(x1, X0 + 15), az = Math.max(z0, Z0), bz = Math.min(z1, Z0 + 15);
    if (ax > bx || az > bz) continue;
    for (let y = y0; y <= y1; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
      if (op.shell != null) {
        const edge = x === x0 || x === x1 || y === y0 || y === y1 || z === z0 || z === z1;
        if (!edge) { put(x, y, z, B.AIR); continue; }
        const id = op.mix ? op.mix[hashInt(x, y, z) % op.mix.length] : op.shell;
        put(x, y, z, id);
      } else if (op.ifAir) {
        if (op.get(x, y, z) === B.AIR) put(x, y, z, op.id);
      } else put(x, y, z, op.id);
    }
  }
}
function planBounds(ops) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const o of ops) {
    const b = o.b ?? [o.p[0], o.p[1], o.p[2], o.p[0], o.p[1], o.p[2]];
    x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[2]); x1 = Math.max(x1, b[3]); z1 = Math.max(z1, b[5]);
  }
  return [x0, 0, z0, x1, 0, z1];
}

// ======================================================================
// Strongholds (Overworld): one per 640-block region, deep underground.
// ======================================================================
const SH_REGION = 640;
const BRICK_MIX = [B.BRICKS, B.BRICKS, B.BRICKS, B.BRICKS_MOSSY, B.CRACKED_BRICKS ?? B.BRICKS];

export function createStrongholds(S, heightAt) {
  const cache = new Map();
  function centreOf(rx, rz) {
    const r = mulberry32(hashInt(rx, rz, S + 9091));
    return { x: rx * SH_REGION + 120 + Math.floor(r() * 400), y: 14 + Math.floor(r() * 6), z: rz * SH_REGION + 120 + Math.floor(r() * 400), r };
  }
  function plan(rx, rz) {
    const k = `${rx},${rz}`;
    if (cache.has(k)) return cache.get(k);
    const c = centreOf(rx, rz);
    if (dimOfX(c.x - 80) !== 'over' || dimOfX(c.x + 80) !== 'over') { cache.set(k, null); return null; }
    const { x, y, z, r } = c, ops = [];
    const shell = (x0, y0, z0, x1, y1, z1) => ops.push({ b: [x0, y0, z0, x1, y1, z1], shell: B.BRICKS, mix: BRICK_MIX });
    const one = (px, py, pz, id, chest) => ops.push({ p: [px, py, pz], id, chest });
    // Hub.
    shell(x - 4, y - 1, z - 4, x + 4, y + 5, z + 4);
    one(x, y + 4, z, B.LANTERN_HANG);
    // Corridors (outer 5 wide x 6 tall).
    shell(x + 4, y - 1, z - 2, x + 24, y + 4, z + 2);          // east -> portal room
    shell(x - 22, y - 1, z - 2, x - 4, y + 4, z + 2);          // west -> library
    shell(x - 2, y - 1, z + 4, x + 2, y + 4, z + 16);          // south -> storeroom
    shell(x - 2, y - 1, z - 14, x + 2, y + 4, z - 4);          // north -> stairs up
    for (const [ax, az] of [[x + 4, z], [x - 4, z], [x, z + 4], [x, z - 4]]) for (let yy = y; yy <= y + 2; yy++) for (let d = -1; d <= 1; d++) one(ax + (az === z ? 0 : d), yy, az + (az === z ? d : 0), B.AIR);
    for (let i = x + 8; i < x + 24; i += 6) one(i, y + 3, z, B.LANTERN_HANG);
    for (let i = x - 20; i < x - 4; i += 6) one(i, y + 3, z, B.LANTERN_HANG);
    // Portal room (east).
    const px = x + 30, pz = z;
    shell(px - 6, y - 1, pz - 7, px + 6, y + 8, pz + 7);
    for (let d = -1; d <= 1; d++) for (let yy = y; yy <= y + 2; yy++) one(px - 6, yy, pz + d, B.AIR);
    ops.push({ b: [px - 3, y, pz - 3, px + 3, y, pz + 3], id: B.BRICKS });          // raised dais
    ops.push({ b: [px - 1, y, pz - 1, px + 1, y, pz + 1], id: B.LAVA });            // pit under the gate
    for (let d = -1; d <= 1; d++) {
      for (const [fx, fz] of [[px + d, pz - 2], [px + d, pz + 2], [px - 2, pz + d], [px + 2, pz + d]]) one(fx, y + 1, fz, h01(fx, fz, S + 5) < 0.1 ? B.SEEKER_FRAME_EYE : B.SEEKER_FRAME);
    }
    for (const [lx, lz] of [[px - 5, pz - 6], [px + 5, pz - 6], [px - 5, pz + 6], [px + 5, pz + 6]]) one(lx, y + 3, lz, SB.TORCH);
    one(px, y + 7, pz, B.LANTERN_HANG);
    // Library (west).
    const lx = x - 29, lz = z;
    shell(lx - 7, y - 1, lz - 7, lx + 7, y + 8, lz + 7);
    for (let d = -1; d <= 1; d++) for (let yy = y; yy <= y + 2; yy++) one(lx + 7, yy, lz + d, B.AIR);
    for (let yy = y; yy <= y + 3; yy++) for (let i = -5; i <= 5; i++) {
      if (Math.abs(i) <= 1 && yy <= y + 2) continue;
      one(lx + i, yy, lz - 6, B.BOOKSHELF); one(lx + i, yy, lz + 6, B.BOOKSHELF); one(lx - 6, yy, lz + i, B.BOOKSHELF);
    }
    for (let i = -2; i <= 2; i += 2) for (let yy = y; yy <= y + 2; yy++) { one(lx - 2, yy, lz + i * 2, B.BOOKSHELF); one(lx + 2, yy, lz + i * 2, B.BOOKSHELF); }
    one(lx, y, lz - 4, B.CHEST_SMALL, 'stronghold_library'); one(lx, y, lz + 4, B.CHEST_SMALL, 'stronghold_library');
    one(lx, y + 7, lz, B.LANTERN_HANG); one(lx - 4, y + 6, lz, B.LANTERN_HANG); one(lx + 4, y + 6, lz, B.LANTERN_HANG);
    // Storeroom (south).
    shell(x - 4, y - 1, z + 16, x + 4, y + 4, z + 24);
    for (let d = -1; d <= 1; d++) for (let yy = y; yy <= y + 2; yy++) one(x + d, yy, z + 16, B.AIR);
    one(x - 3, y, z + 23, B.CHEST_SMALL, 'stronghold'); one(x + 3, y, z + 23, B.CHEST_SMALL, 'stronghold');
    one(x, y, z + 23, B.BARREL); one(x, y + 3, z + 20, B.LANTERN_HANG);
    // Stair shaft (north) up to a small marker ring at the surface.
    const sx = x, sz = z - 16, top = heightAt(sx, sz);
    if (top > y + 6) {
      shell(sx - 2, y - 1, sz - 2, sx + 2, top + 2, sz + 2);
      for (let d = -1; d <= 1; d++) for (let yy = y; yy <= y + 2; yy++) one(sx + d, yy, sz + 2, B.AIR);
      ops.push({ b: [sx - 1, top - 1, sz - 1, sx + 1, top + 3, sz + 1], id: B.AIR });
      for (let yy = y; yy <= top + 1; yy++) one(sx, yy, sz - 1, B.LADDER + 3);
      for (let yy = y + 6; yy < top; yy += 8) one(sx + 1, yy, sz, B.LANTERN_HANG);
      ops.push({ b: [sx - 2, top + 3, sz - 2, sx + 2, top + 3, sz + 2], id: B.AIR });
      for (const [mx, mz] of [[sx - 2, sz - 2], [sx + 2, sz - 2], [sx - 2, sz + 2], [sx + 2, sz + 2]]) { one(mx, top + 3, mz, B.BRICKS_MOSSY); one(mx, top + 4, mz, SB.TORCH); }
    }
    const p = { x, y, z, portal: { x: px, y: y + 1, z: pz }, ops, r };
    p.bounds = planBounds(ops);
    cache.set(k, p);
    return p;
  }
  function forColumn(X0, Z0) {
    const out = [];
    for (let rz = Math.floor((Z0 - 80) / SH_REGION); rz <= Math.floor((Z0 + 96) / SH_REGION); rz++)
      for (let rx = Math.floor((X0 - 80) / SH_REGION); rx <= Math.floor((X0 + 96) / SH_REGION); rx++) {
        const p = plan(rx, rz);
        if (p) out.push(p);
      }
    return out;
  }
  // Portal rooms near (x, z), nearest first (Seeker Eyes, tests).
  function nearest(x, z) {
    let best = null, bd = Infinity;
    const rx = Math.floor(x / SH_REGION), rz = Math.floor(z / SH_REGION);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const p = plan(rx + dx, rz + dz);
      if (!p) continue;
      const d = Math.hypot(p.portal.x - x, p.portal.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  return { forColumn, nearest };
}

// ======================================================================
// The Ember Depths.
// ======================================================================
const FORT_REGION = 192;

// legacy: column keys (cz * 2048 + cx) of Ember Depths chunks an older world
// had already changed; they keep the fortresses as they were (no Ember Cages).
export function createNether(S, { legacy = null } = {}) {
  const nPatch = noise2(S * 13 + 3);
  const isLegacy = (cx, cz) => !!legacy && legacy.has(cz * 2048 + cx);
  const cache = new Map();
  function fortress(rx, rz) {
    const k = `${rx},${rz}`;
    if (cache.has(k)) return cache.get(k);
    const r = mulberry32(hashInt(rx, rz, S + 4411));
    const x = rx * FORT_REGION + 50 + Math.floor(r() * 92), z = rz * FORT_REGION + 50 + Math.floor(r() * 92), y = 46 + Math.floor(r() * 8);
    if (r() > 0.75 || x < 200 || x > NETHER_MAX_X - 200) { cache.set(k, null); return null; }
    const ops = [];
    const CB = B.CINDER_BRICKS;
    // Bridges: four arms, floor 5 wide, railings, air above, pillars below.
    const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const lens = arms.map(() => 30 + Math.floor(r() * 24));
    arms.forEach(([dx, dz], i) => {
      const L = lens[i];
      const ax0 = dx ? Math.min(x + dx * 6, x + dx * L) : x - 2, ax1 = dx ? Math.max(x + dx * 6, x + dx * L) : x + 2;
      const az0 = dz ? Math.min(z + dz * 6, z + dz * L) : z - 2, az1 = dz ? Math.max(z + dz * 6, z + dz * L) : z + 2;
      ops.push({ b: [ax0, y + 1, az0, ax1, y + 5, az1], id: B.AIR });
      ops.push({ b: [ax0, y, az0, ax1, y, az1], id: CB });
      ops.push({ b: [ax0, y - 1, az0, ax1, y - 1, az1], id: CB });
      if (dx) { ops.push({ b: [ax0, y + 1, z - 2, ax1, y + 1, z - 2], id: CB }); ops.push({ b: [ax0, y + 1, z + 2, ax1, y + 1, z + 2], id: CB }); }
      else { ops.push({ b: [x - 2, y + 1, az0, x - 2, y + 1, az1], id: CB }); ops.push({ b: [x + 2, y + 1, az0, x + 2, y + 1, az1], id: CB }); }
      for (let t = 10; t < L; t += 9) {
        const cx = x + dx * t, cz = z + dz * t;
        ops.push({ b: [cx - (dz ? 2 : 0), 4, cz - (dx ? 2 : 0), cx + (dz ? 2 : 0), y - 2, cz + (dx ? 2 : 0)], id: CB });
      }
      // End tower with a chest.
      const tx = x + dx * (L + 3), tz = z + dz * (L + 3);
      ops.push({ b: [tx - 3, y - 1, tz - 3, tx + 3, y + 7, tz + 3], shell: CB });
      for (let d = -1; d <= 1; d++) for (let yy = y + 1; yy <= y + 3; yy++) ops.push({ p: [tx - dx * 3 + (dz ? d : 0), yy, tz - dz * 3 + (dx ? d : 0)], id: B.AIR });
      ops.push({ b: [tx - 2, 4, tz - 2, tx + 2, y - 2, tz + 2], id: CB });
      ops.push({ b: [tx - 2, y, tz - 2, tx + 2, y, tz + 2], id: CB });
      ops.push({ p: [tx + dz * 2, y + 1, tz + dx * 2], id: B.CHEST_SMALL, chest: 'fortress' });
      ops.push({ p: [tx, y + 6, tz], id: B.LANTERN_HANG });
      for (const [wx, wz] of [[tx + 3, tz], [tx - 3, tz], [tx, tz + 3], [tx, tz - 3]]) if (wx !== tx - dx * 3 || wz !== tz - dz * 3) ops.push({ p: [wx, y + 3, wz], id: B.IRON_BARS });
    });
    // Central hall.
    ops.push({ b: [x - 6, y - 1, z - 6, x + 6, y + 8, z + 6], shell: CB });
    for (const [dx, dz] of arms) for (let d = -1; d <= 1; d++) for (let yy = y + 1; yy <= y + 3; yy++) ops.push({ p: [x + dx * 6 + (dz ? d : 0), yy, z + dz * 6 + (dx ? d : 0)], id: B.AIR });
    ops.push({ b: [x - 5, 4, z - 5, x + 5, y - 2, z + 5], id: CB });
    ops.push({ b: [x - 5, y, z - 5, x + 5, y, z + 5], id: CB });
    ops.push({ p: [x - 4, y + 1, z - 4], id: B.CHEST_SMALL, chest: 'fortress' });
    ops.push({ p: [x + 4, y + 1, z + 4], id: B.CHEST_SMALL, chest: 'fortress' });
    ops.push({ b: [x - 1, y, z - 1, x + 1, y, z + 1], id: B.ASHSAND });
    ops.push({ p: [x, y + 7, z], id: B.EMBERGLOW });
    ops.push({ p: [x - 4, y + 7, z + 4], id: B.EMBERGLOW }); ops.push({ p: [x + 4, y + 7, z - 4], id: B.EMBERGLOW });
    // Ember Cages (wisp spawners): one in the middle of the hall, and in about
    // half the fortresses a second one in an end tower. A separate hash, so
    // the layout above stays exactly as older worlds had it.
    const spawners = [{ x, y: y + 1, z }];
    if (h01(rx, rz, S + 9127) < 0.5) {
      const i = Math.floor(h01(rz, rx, S + 9128) * 4), [dx, dz] = arms[i], L = lens[i];
      spawners.push({ x: x + dx * (L + 3), y: y + 1, z: z + dz * (L + 3) });
    }
    const f = { x, y, z, ops, spawners };
    f.bounds = planBounds(ops);
    cache.set(k, f);
    return f;
  }
  function fortsNear(x, z, rad = 64) {
    const out = [];
    for (let rz = Math.floor((z - rad) / FORT_REGION); rz <= Math.floor((z + rad) / FORT_REGION); rz++)
      for (let rx = Math.floor((x - rad) / FORT_REGION); rx <= Math.floor((x + rad) / FORT_REGION); rx++) {
        const f = fortress(rx, rz);
        if (f && f.bounds[0] - rad <= x && f.bounds[3] + rad >= x && f.bounds[2] - rad <= z && f.bounds[5] + rad >= z) out.push(f);
      }
    return out;
  }

  function fill(data, cx, cz, sy, put, chestAt) {
    const X0 = cx * 16, Z0 = cz * 16;
    const L = (x, y, z) => (y << 8) | ((z - Z0) << 4) | (x - X0);
    // Density on a coarse 4 x 4 x 4 lattice, interpolated per cell.
    const NY = (sy >> 2) + 1;
    const G = new Float32Array(5 * 5 * NY);
    for (let gz = 0; gz < 5; gz++) for (let gx = 0; gx < 5; gx++) for (let gy = 0; gy < NY; gy++) {
      const x = X0 + gx * 4, z = Z0 + gz * 4, y = gy * 4;
      let d = vn3(S, x / 26, y / 15, z / 26) + vn3(S + 77, x / 10, y / 7, z / 10) * 0.5 - 0.75;
      if (y < 30) d += ((30 - y) / 30) * 0.55;
      if (y > 68) d += ((y - 68) / 24) * 0.75;
      if (y >= 34 && y <= 62) d -= 0.08;
      G[(gz * 5 + gx) * NY + gy] = d;
    }
    const at = (gx, gy, gz) => G[(gz * 5 + gx) * NY + gy];
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const gx = lx >> 2, gz = lz >> 2, tx = (lx & 3) / 4, tz = (lz & 3) / 4;
      const x = X0 + lx, z = Z0 + lz;
      for (let y = 0; y < sy; y++) {
        let id;
        if (y === 0 || y >= sy - 2 || (y <= 3 && h01(x, z, y + S) < 0.5) || (y >= sy - 5 && h01(x, z, y + S) < 0.5)) id = B.BEDROCK;
        else {
          const gy = y >> 2, ty = (y & 3) / 4;
          const c00 = at(gx, gy, gz) + (at(gx + 1, gy, gz) - at(gx, gy, gz)) * tx;
          const c10 = at(gx, gy, gz + 1) + (at(gx + 1, gy, gz + 1) - at(gx, gy, gz + 1)) * tx;
          const c01 = at(gx, gy + 1, gz) + (at(gx + 1, gy + 1, gz) - at(gx, gy + 1, gz)) * tx;
          const c11 = at(gx, gy + 1, gz + 1) + (at(gx + 1, gy + 1, gz + 1) - at(gx, gy + 1, gz + 1)) * tx;
          const d = (c00 + (c10 - c00) * tz) + ((c01 + (c11 - c01) * tz) - (c00 + (c10 - c00) * tz)) * ty;
          if (d > 0.06) id = h01(x, y, z ^ S) < 0.011 ? B.CINDER_QUARTZ : B.CINDERROCK;
          else id = y <= LAVA_Y ? B.LAVA : B.AIR;
        }
        data[L(x, y, z)] = id;
      }
      // Ashen sand fields on low ground; emberglow hanging from ceilings.
      const patch = nPatch(x, z, 2, 0.04);
      for (let y = 2; y < sy - 6; y++) {
        const i = L(x, y, z), above = data[L(x, y + 1, z)], below = data[L(x, y - 1, z)];
        if (data[i] === B.CINDERROCK && above === B.AIR && y < 48 && patch > 0.18) { data[i] = B.ASHSAND; if (data[L(x, y - 1, z)] === B.CINDERROCK) data[L(x, y - 1, z)] = B.ASHSAND; }
        if (data[i] === B.CINDERROCK && below === B.AIR && y > 44 && h01(x, z, y * 7 + S) < 0.035) {
          data[i] = B.EMBERGLOW;
          const n = 1 + Math.floor(h01(z, x, y + S) * 3);
          for (let k = 1; k <= n && data[L(x, y - k, z)] === B.AIR; k++) data[L(x, y - k, z)] = B.EMBERGLOW;
        }
      }
    }
    // Barrier at the band edge (the Overworld side).
    if (X0 + 16 >= NETHER_MAX_X) for (let lz = 0; lz < 16; lz++) for (let y = 0; y < sy; y++) for (let x = NETHER_MAX_X - 4; x < X0 + 16; x++) if (x >= X0) data[L(x, y, Z0 + lz)] = B.BEDROCK;
    // Fortresses.
    for (const f of fortsNear(X0 + 8, Z0 + 8, 72)) {
      applyPlan(f, X0, Z0, put, chestAt);
      if (!isLegacy(cx, cz)) for (const sp of f.spawners) put(sp.x, sp.y, sp.z, B.EMBER_SPAWNER);
    }
  }
  // Ember Cages near (x, z) whose chunk got one (still standing or not: the
  // caller checks the block).
  function spawnersNear(x, z, rad) {
    const out = [];
    for (const f of fortsNear(x, z, rad + 64)) for (const sp of f.spawners) {
      if (Math.abs(sp.x - x) > rad || Math.abs(sp.z - z) > rad || isLegacy(sp.x >> 4, sp.z >> 4)) continue;
      out.push(sp);
    }
    return out;
  }
  return { fill, fortsNear, spawnersNear };
}

// ======================================================================
// The Far Isles.
//
// Two layouts of outer islands:
//   * the first one (ISLE_CELL, one plain island per 88 blocks, a few violet
//     towers) is kept for the chunks of older worlds that players already
//     changed, so their edits still sit on the same ground (`legacy` holds
//     those column keys, see survival.js);
//   * everywhere else the islands come from CELL below: plateaus, small
//     floating chunks, arches, hanging stone spikes, four kinds of ground
//     (pale plains, violet crystal fields, dark highlands, driftreed
//     forests), stepping stones between islands, and three kinds of
//     structures (violet spires, ruins, sky docks with a ship).
// The main island and the arrival island are the same shape in both.
// ======================================================================
const ISLE_CELL = 88;
const CELL = 72;
const TOP_LIMIT = 92;            // highest block a structure may use (world is 96 tall)

// The spiral stair of a violet spire: 32 steps around the inside wall, one
// block up per step. [dx, dz, facing] with facing 0 +x, 1 -x, 2 +z, 3 -z.
const SPIRAL = [];
for (let i = 0; i < 8; i++) SPIRAL.push([-4 + i, -4, 0]);
for (let i = 0; i < 8; i++) SPIRAL.push([4, -4 + i, 2]);
for (let i = 0; i < 8; i++) SPIRAL.push([4 - i, 4, 1]);
for (let i = 0; i < 8; i++) SPIRAL.push([-4, 4 - i, 3]);

export function createEnd(S, { legacy = null } = {}) {
  const nTop = noise2(S * 17 + 5), nEdge = noise2(S * 17 + 6), nHill = noise2(S * 17 + 7), nBiome = noise2(S * 17 + 8);
  const pillars = [];
  {
    const r = mulberry32(hashInt(S, 77, 3));
    const a0 = r() * Math.PI * 2;
    for (let i = 0; i < 10; i++) {
      const a = a0 + (i / 10) * Math.PI * 2;
      pillars.push({ i, x: Math.round(EX + Math.cos(a) * PILLAR_RING), z: Math.round(EZ + Math.sin(a) * PILLAR_RING), r: 2 + (i % 3), top: 64 + ((i * 7) % 10) * 2 });
    }
  }
  // Where the gateway to the outer islands opens once the dragon falls
  // (dimensions.js uses the same spot); the main island's details keep clear of it.
  const gateA = Math.atan2(pillars[0].z - EZ, pillars[0].x - EX) + Math.PI / 10;
  const gate = { x: Math.round(EX + Math.cos(gateA) * 52), z: Math.round(EZ + Math.sin(gateA) * 52), a: gateA };
  const isLegacy = (cx, cz) => !!legacy && legacy.has(cz * 2048 + cx);

  // Main island: ground top and bottom at (x, z), or null off the island.
  function mainAt(x, z) {
    const dx = x - EX, dz = z - EZ, d = Math.hypot(dx, dz);
    const R = MAIN_R + nEdge(x, z, 2, 0.03) * 16;
    if (d > R) return null;
    const k = d / R;
    return { top: MAIN_TOP + Math.round(nTop(x, z, 2, 0.05) * 3 * k), bot: Math.round(MAIN_TOP - (1 - Math.pow(k, 1.6)) * 34 - 2 - nTop(z, x, 2, 0.08) * 4) };
  }

  // ------------------------------------------------ first layout (legacy)
  const icache = new Map();
  function isle(cx, cz) {
    const k = `${cx},${cz}`;
    if (icache.has(k)) return icache.get(k);
    let out = null;
    const r = mulberry32(hashInt(cx, cz, S + 1313));
    const x = cx * ISLE_CELL + 20 + Math.floor(r() * (ISLE_CELL - 40)), z = cz * ISLE_CELL + 20 + Math.floor(r() * (ISLE_CELL - 40));
    const roll = r(), R = 12 + Math.floor(r() * 22), y = 44 + Math.floor(r() * 14), tower = r() < 0.45;
    const arr = Math.hypot(x - OUTER_ARRIVAL.x, z - OUTER_ARRIVAL.z) < ISLE_CELL * 1.2;
    if (!arr && roll < 0.55 && Math.hypot(x - EX, z - EZ) > 600 && x > END_MIN_X + 80) out = { x, z, R, y, tower: tower && R >= 20 };
    icache.set(k, out);
    return out;
  }
  const ARRIVAL_ISLE = { x: OUTER_ARRIVAL.x, z: OUTER_ARRIVAL.z, R: 38, y: 50, tower: true, arrival: true };
  const arrivalNear = (x0, z0, x1, z1) => ARRIVAL_ISLE.x + 60 >= x0 && ARRIVAL_ISLE.x - 60 <= x1 && ARRIVAL_ISLE.z + 60 >= z0 && ARRIVAL_ISLE.z - 60 <= z1;
  function islesNearOld(x0, z0, x1, z1) {
    const out = [];
    for (let cz = Math.floor((z0 - 40) / ISLE_CELL); cz <= Math.floor((z1 + 40) / ISLE_CELL); cz++)
      for (let cx = Math.floor((x0 - 40) / ISLE_CELL); cx <= Math.floor((x1 + 40) / ISLE_CELL); cx++) {
        const s = isle(cx, cz);
        if (s && s.x + s.R + 2 >= x0 && s.x - s.R - 2 <= x1 && s.z + s.R + 2 >= z0 && s.z - s.R - 2 <= z1) out.push(s);
      }
    if (arrivalNear(x0, z0, x1, z1)) out.push(ARRIVAL_ISLE);
    return out;
  }
  function isleAt(s, x, z) {
    const d = Math.hypot(x - s.x, (z - s.z) * 1.15);
    const R = s.R + nEdge(x, z, 2, 0.06) * 7;
    if (d > R) return null;
    const k = d / R;
    return { top: s.y + Math.round(nTop(x, z, 2, 0.07) * 3), bot: Math.round(s.y - (1 - k * k) * (s.R * 0.6) - 1) };
  }
  // The first layout's violet towers (also the arrival island's tower).
  const tcache = new Map();
  function towerOf(s) {
    const k = `${s.x},${s.z}`;
    if (tcache.has(k)) return tcache.get(k);
    const tx = s.arrival ? s.x + 16 : s.x, tz = s.arrival ? s.z + 10 : s.z;
    const ground = isleAt(s, tx, tz)?.top ?? s.y;
    const ops = [], spots = [];
    const VT = B.VIOLET_TILES;
    const y0 = ground + 1, FL = 6, N = 3;
    for (let f = 0; f < N; f++) {
      const y = y0 + f * FL;
      ops.push({ b: [tx - 4, y - 1, tz - 4, tx + 4, y + FL - 1, tz + 4], shell: VT });
      for (const [wx, wz] of [[tx - 4, tz], [tx + 4, tz], [tx, tz - 4], [tx, tz + 4]]) { ops.push({ p: [wx, y + 2, wz], id: B.GLASS }); ops.push({ p: [wx, y + 3, wz], id: B.GLASS }); }
      spots.push({ x: tx + (f % 2 ? 2.5 : -2.5), y, z: tz + (f % 2 ? -2.5 : 2.5) });
    }
    // Door, ladder column through the floors.
    for (let yy = y0; yy <= y0 + 2; yy++) ops.push({ p: [tx, yy, tz + 4], id: B.AIR });
    for (let yy = y0; yy < y0 + N * FL + 1; yy++) { ops.push({ p: [tx - 3, yy, tz - 3], id: B.LADDER + 0 }); }
    // Top room (wider), chests, crown of lantern rods.
    const ty = y0 + N * FL;
    ops.push({ b: [tx - 5, ty - 1, tz - 5, tx + 5, ty + 5, tz + 5], shell: VT });
    ops.push({ p: [tx - 3, ty - 1, tz - 3], id: B.LADDER + 0 });
    ops.push({ b: [tx - 5, ty + 5, tz - 5, tx + 5, ty + 5, tz + 5], id: B.VIOLET_PILLAR });
    for (const [px, pz] of [[tx - 5, tz - 5], [tx + 5, tz - 5], [tx - 5, tz + 5], [tx + 5, tz + 5]]) { ops.push({ b: [px, ty - 1, pz, px, ty + 5, pz], id: B.VIOLET_PILLAR }); ops.push({ p: [px, ty + 6, pz], id: B.LANTERN_ROD }); }
    for (const [wx, wz] of [[tx - 5, tz], [tx + 5, tz], [tx, tz - 5], [tx, tz + 5]]) for (let yy = ty + 1; yy <= ty + 3; yy++) ops.push({ p: [wx, yy, wz], id: B.GLASS });
    ops.push({ p: [tx + 3, ty, tz + 3], id: B.CHEST_SMALL, chest: 'citadel_vault' });
    ops.push({ p: [tx - 3, ty, tz + 3], id: B.CHEST_SMALL, chest: 'citadel' });
    ops.push({ p: [tx, ty + 4, tz], id: B.LANTERN_HANG });
    spots.push({ x: tx + 3.5, y: ty, z: tz - 3.5 }, { x: tx - 1.5, y: ty, z: tz + 0.5 });
    const t = { key: `${tx},${tz}`, x: tx, z: tz, y: y0, ops, spots };
    t.bounds = planBounds(ops);
    tcache.set(k, t);
    return t;
  }

  // ------------------------------------------------ islands (current layout)
  // One island per cell (most cells), with 0-3 small floating chunks round it.
  //   shape  plateau (big, flat, thick) | isle | small | chunk
  //   biome  pale | violet | dark | reed
  //   build  spire | ruin | dock | null
  const ccache = new Map();
  function cellIsles(cx, cz) {
    const k = cz * 4096 + cx;
    if (ccache.has(k)) return ccache.get(k);
    const r = mulberry32(hashInt(cx, cz, S + 2626));
    const x = cx * CELL + 14 + Math.floor(r() * (CELL - 28)), z = cz * CELL + 14 + Math.floor(r() * (CELL - 28));
    const roll = r(), kind = r();
    const shape = kind < 0.3 ? 'plateau' : kind < 0.8 ? 'isle' : 'small';
    const R = shape === 'plateau' ? 24 + Math.floor(r() * 13) : shape === 'isle' ? 13 + Math.floor(r() * 11) : 7 + Math.floor(r() * 6);
    const y = shape === 'plateau' ? 44 + Math.floor(r() * 12) : 40 + Math.floor(r() * 22);
    const bv = nBiome(x, z, 2, 0.004) + (r() - 0.5) * 0.12;
    const biome = bv < -0.09 ? 'dark' : bv < 0.01 ? 'pale' : bv < 0.1 ? 'violet' : 'reed';
    const rot = r() * Math.PI, ecc = 0.8 + r() * 0.45;
    const sr = r();
    let build = null;
    if (shape === 'plateau') build = sr < 0.42 ? 'spire' : sr < 0.67 ? 'dock' : sr < 0.92 ? 'ruin' : null;
    else if (shape === 'isle') build = R >= 17 ? (sr < 0.3 ? 'spire' : sr < 0.5 ? 'dock' : sr < 0.75 ? 'ruin' : null) : (sr < 0.35 ? 'ruin' : null);
    const arch = !build || build === 'ruin' ? (shape !== 'small' && r() < 0.3) : (r(), false);
    const main = { x, z, R, y, shape, biome, cos: Math.cos(rot), sin: Math.sin(rot), ecc, spikes: r() < 0.85, build, cx, cz };
    if (arch) {
      const A = clamp(Math.round(R * 0.45), 6, 14);
      main.arch = { axis: r() < 0.5 ? 0 : 1, A, off: Math.round((r() - 0.5) * R * 0.4) };
    }
    const out = [];
    const far = Math.hypot(x - EX, z - EZ) > 600 && x - R > END_MIN_X + 90;
    const clearOfArrival = (px, pz, pr) => Math.hypot(px - ARRIVAL_ISLE.x, pz - ARRIVAL_ISLE.z) > pr + 62;
    if (roll < 0.8 && far && clearOfArrival(x, z, R)) out.push(main);
    // Small floating chunks near the island (also over empty cells).
    const n = Math.floor(r() * (out.length ? 3 : 2.4));
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, dist = R + 6 + r() * 16, cr = 2.5 + r() * 3;
      const c = { x: Math.round(x + Math.cos(a) * dist), z: Math.round(z + Math.sin(a) * dist), R: cr, y: y + Math.floor(r() * 26) - 10, shape: 'chunk', biome, cos: 1, sin: 0, ecc: 1, spikes: false, build: null };
      if (far && clearOfArrival(c.x, c.z, c.R) && Math.hypot(c.x - EX, c.z - EZ) > 600) out.push(c);
    }
    ccache.set(k, out);
    return out;
  }
  // The island stepping stones start from: a cell's main island (the arrival
  // island stands in for the cell it sits in).
  const arrivalCell = { cx: Math.floor(OUTER_ARRIVAL.x / CELL), cz: Math.floor(OUTER_ARRIVAL.z / CELL) };
  function cellMain(cx, cz) {
    if (cx === arrivalCell.cx && cz === arrivalCell.cz) return ARRIVAL_ISLE;
    const l = cellIsles(cx, cz);
    return l.length && l[0].shape !== 'chunk' ? l[0] : null;
  }
  function islesNear(x0, z0, x1, z1) {
    const out = [];
    for (let cz = Math.floor((z0 - 72) / CELL); cz <= Math.floor((z1 + 72) / CELL); cz++)
      for (let cx = Math.floor((x0 - 72) / CELL); cx <= Math.floor((x1 + 72) / CELL); cx++)
        for (const s of cellIsles(cx, cz)) {
          const e = s.R * 1.3 + 9;
          if (s.x + e >= x0 && s.x - e <= x1 && s.z + e >= z0 && s.z - e <= z1) out.push(s);
        }
    return out;
  }
  // Hanging stone spikes under the islands: cones on a 6-block lattice.
  function spikeAt(x, z) {
    const gx = Math.floor(x / 6), gz = Math.floor(z / 6);
    let best = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const h = hashInt(gx + i, gz + j, S + 909);
      if ((h & 1023) > 640) continue;
      const px = (gx + i) * 6 + ((h >>> 10) & 7) * 0.75, pz = (gz + j) * 6 + ((h >>> 13) & 7) * 0.75;
      const rad = 1.8 + ((h >>> 16) & 7) * 0.3, len = 4 + ((h >>> 19) & 15) * 1.3;
      const dd = Math.hypot(x - px, z - pz);
      if (dd < rad) best = Math.max(best, len * (1 - dd / rad));
    }
    return best;
  }
  // Ground of an island at (x, z): { top, bot, k } or null.
  function shapeAt(s, x, z) {
    const dx = x - s.x, dz = z - s.z;
    if (Math.abs(dx) > s.R * 1.3 + 8 || Math.abs(dz) > s.R * 1.3 + 8) return null;
    const u = (dx * s.cos + dz * s.sin) / s.ecc, v = (dz * s.cos - dx * s.sin) * s.ecc;
    const d = Math.hypot(u, v);
    const R = s.R + nEdge(x, z, 2, 0.06) * (s.shape === 'chunk' ? 3 : 9);
    if (d > R) return null;
    const k = d / R;
    let top, bot;
    if (s.shape === 'chunk') {
      top = s.y + Math.round((1 - k) * 1.5);
      bot = s.y - Math.round((1 - k) * s.R * 1.7) - 1;
    } else if (s.shape === 'plateau') {
      top = s.y + Math.round(nTop(x, z, 2, 0.05) * 3) - (k > 0.86 ? Math.round((k - 0.86) * 14) : 0);
      bot = s.y - Math.round((1 - k * k) * s.R * 0.75) - 2;
    } else {
      const hill = s.biome === 'dark' ? Math.max(0, nHill(x, z, 2, 0.05) + 0.15) * 22 * (1 - k * k) : nTop(x, z, 2, 0.07) * 4;
      top = s.y + Math.round(hill);
      bot = s.y - Math.round((1 - k * k) * s.R * 0.6) - 1;
    }
    if (s.spikes) bot -= Math.round(spikeAt(x, z) * (1 - k * 0.5));
    return { top, bot, k };
  }
  // An arch over the island: a half ring of stone, 3 wide, standing on the ground.
  function archSpan(s, x, z) {
    const a = s.arch;
    let u = a.axis ? z - s.z : x - s.x;
    const v = a.axis ? x - s.x : z - s.z;
    u -= a.off;
    if (Math.abs(v) > 1 || Math.abs(u) > a.A) return null;
    const inner = a.A - 2.6, g = s.y + 1;
    const lo = Math.abs(u) >= inner ? s.y - 2 : g + Math.ceil(Math.sqrt(inner * inner - u * u));
    const hi = g + Math.floor(Math.sqrt(a.A * a.A - u * u));
    return hi >= lo ? { lo, hi } : null;
  }

  // ------------------------------------------------ stepping stones
  // Between a cell's island and the islands of the cells east and south:
  // small stones about 5 blocks apart, or (some links) brick pads with a
  // narrow walkway. Every third stone carries a light.
  const lcache = new Map();
  function linkStones(cx, cz, dir) {
    const k = (cz * 4096 + cx) * 2 + dir;
    if (lcache.has(k)) return lcache.get(k);
    let out = null;
    const A = cellMain(cx, cz), Bi = dir ? cellMain(cx, cz + 1) : cellMain(cx + 1, cz);
    if (A && Bi) {
      const dx = Bi.x - A.x, dz = Bi.z - A.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
      const ra = A.R * (A.ecc ? Math.min(A.ecc, 1 / A.ecc) : 0.87) * 0.9, rb = Bi.R * (Bi.ecc ? Math.min(Bi.ecc, 1 / Bi.ecc) : 0.87) * 0.9;
      const len = d - ra - rb;
      if (len > 7 && len < 130) {
        const r = mulberry32(hashInt(cx, cz, S + 3434 + dir));
        const bridge = r() < 0.3;
        const ya = A.y + 1, yb = Bi.y + 1, dy = Math.abs(yb - ya);
        const n = Math.max(Math.ceil(len / 5.2), dy + 1);
        const stones = [];
        for (let i = 1; i < n; i++) {
          const t = i / n, w = bridge ? 0 : (r() - 0.5) * 3;
          stones.push({
            x: Math.round(A.x + ux * (ra + len * t) - uz * w), z: Math.round(A.z + uz * (ra + len * t) + ux * w),
            y: Math.round(ya + (yb - ya) * t) - 1, r: bridge ? 1.5 : 1.4 + r() * 1.1, mark: i % 3 === 0, biome: A.biome ?? 'pale',
          });
        }
        if (stones.length) {
          let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
          for (const s of stones) { x0 = Math.min(x0, s.x - 3); z0 = Math.min(z0, s.z - 3); x1 = Math.max(x1, s.x + 3); z1 = Math.max(z1, s.z + 3); }
          out = { stones, bridge, bounds: [x0, z0, x1, z1] };
        }
      }
    }
    lcache.set(k, out);
    return out;
  }
  function linksNear(x0, z0, x1, z1) {
    const out = [];
    for (let cz = Math.floor((z0 - 140) / CELL); cz <= Math.floor((z1 + 72) / CELL); cz++)
      for (let cx = Math.floor((x0 - 140) / CELL); cx <= Math.floor((x1 + 72) / CELL); cx++)
        for (let dir = 0; dir < 2; dir++) {
          const l = linkStones(cx, cz, dir);
          if (l && l.bounds[2] >= x0 && l.bounds[0] <= x1 && l.bounds[3] >= z0 && l.bounds[1] <= z1) out.push(l);
        }
    return out;
  }

  // ------------------------------------------------ structures
  const groundOf = (s, x, z) => shapeAt(s, x, z)?.top ?? s.y;
  const scache = new Map();
  function buildOf(s) {
    const k = `${s.x},${s.z}`;
    if (scache.has(k)) return scache.get(k);
    const r = mulberry32(hashInt(s.x, s.z, S + 5151));
    const t = s.build === 'spire' ? spirePlan(s, r) : s.build === 'dock' ? dockPlan(s, r) : ruinPlan(s, r);
    t.bounds = planBounds(t.ops);
    t.excl = [t.bounds[0] - 2, t.bounds[2] - 2, t.bounds[3] + 2, t.bounds[5] + 2];
    scache.set(k, t);
    return t;
  }

  // A tall violet spire: a square shaft with a spiral stair up the inside,
  // two balconies, a wider loot room at the top and a pointed roof.
  function spirePlan(s, r) {
    const VT = B.VIOLET_TILES, tx = s.x, tz = s.z;
    const y0 = groundOf(s, tx, tz) + 1;
    if (TOP_LIMIT - 14 - y0 < 12) return ruinPlan(s, r);      // high ground: no room for a spire
    const Ls = clamp(24 + Math.floor(r() * 10), 10, TOP_LIMIT - 14 - y0);
    const ty = y0 + Ls;
    const ops = [], spots = [];
    const one = (x, y, z, id, chest) => ops.push({ p: [x, y, z], id, chest });
    ops.push({ b: [tx - 5, y0 - 5, tz - 5, tx + 5, y0 - 2, tz + 5], id: B.FARSTONE_BRICKS });          // footing
    ops.push({ b: [tx - 5, y0 - 1, tz - 5, tx + 5, ty - 1, tz + 5], shell: VT });                        // shaft
    ops.push({ b: [tx - 6, ty - 1, tz - 6, tx + 6, ty + 5, tz + 6], shell: VT });                        // loot room
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ops.push({ b: [tx + cx * 5, y0 - 1, tz + cz * 5, tx + cx * 5, ty - 2, tz + cz * 5], id: B.VIOLET_PILLAR });
      ops.push({ b: [tx + cx * 6, ty - 1, tz + cz * 6, tx + cx * 6, ty + 5, tz + cz * 6], id: B.VIOLET_PILLAR });
      one(tx + cx * 6, ty + 6, tz + cz * 6, B.LANTERN_ROD);
    }
    // Windows up the shaft, glowing crystals set in the walls.
    for (let y = y0 + 3; y < ty - 3; y += 6) for (const [wx, wz] of [[tx - 5, tz], [tx + 5, tz], [tx, tz - 5], [tx, tz + 5]]) { one(wx, y, wz, B.GLASS); one(wx, y + 1, wz, B.GLASS); }
    for (let y = y0 + 6, i = 0; y < ty - 2; y += 7, i++) { const [wx, wz] = [[tx - 5, tz + 2], [tx + 2, tz + 5], [tx + 5, tz - 2], [tx - 2, tz - 5]][i % 4]; one(wx, y, wz, B.CRYSTAL_BLOCK); }
    // Door on the west side, next to the first step.
    for (let y = y0; y <= y0 + 2; y++) { one(tx - 5, y, tz - 3, B.AIR); one(tx - 5, y, tz - 2, B.AIR); }
    one(tx - 6, y0 + 3, tz - 4, B.CRYSTAL_BLOCK); one(tx - 6, y0 + 3, tz - 1, B.CRYSTAL_BLOCK);
    // The stair (the last step sits in the loot room's floor, with a hole above the two before).
    const stair = B.STAIRS_CONCRETE_PURPLE ?? B.STAIRS_STONE;
    for (let i = 0; i < Ls; i++) {
      const [dx, dz, f] = SPIRAL[i % 32];
      one(tx + dx, y0 + i, tz + dz, stair + f);
    }
    for (const back of [2, 3]) if (Ls - back >= 0) { const [dx, dz] = SPIRAL[(Ls - back) % 32]; one(tx + dx, ty - 1, tz + dz, B.AIR); }
    // Balconies: a door through the wall beside a step, a ledge with bars.
    for (const frac of [0.36, 0.72]) {
      let i = Math.floor(Ls * frac);
      if (Math.abs(SPIRAL[i % 32][0]) === 4 && Math.abs(SPIRAL[i % 32][1]) === 4) i++;
      if (i >= Ls - 4) continue;
      const [dx, dz] = SPIRAL[i % 32], y = y0 + i;
      const ox = Math.abs(dx) === 4 ? Math.sign(dx) : 0, oz = ox ? 0 : Math.sign(dz);     // outward
      const px = ox ? 0 : 1, pz = ox ? 1 : 0;                                             // along the wall
      one(tx + dx + ox, y + 1, tz + dz + oz, B.AIR); one(tx + dx + ox, y + 2, tz + dz + oz, B.AIR);
      for (let a = -2; a <= 2; a++) for (let o = 2; o <= 4; o++) {
        const bx = tx + dx + ox * o + px * a, bz = tz + dz + oz * o + pz * a;
        one(bx, y, bz, B.FARSTONE_BRICKS);
        if (o === 4 || Math.abs(a) === 2) one(bx, y + 1, bz, B.IRON_BARS);
      }
      for (let k = 1; k <= 3; k++) one(tx + dx + ox * 3, y - k, tz + dz + oz * 3, k === 3 ? B.CRYSTAL_BLOCK : B.VIOLET_PILLAR);
      spots.push({ x: tx + dx + ox * 3 + 0.5, y: y + 1, z: tz + dz + oz * 3 + 0.5 });
    }
    // Loot room: wide windows, chests, a hanging lantern.
    for (const [ax, az, bx, bz] of [[-6, -2, -6, 2], [6, -2, 6, 2], [-2, -6, 2, -6], [-2, 6, 2, 6]]) ops.push({ b: [tx + ax, ty + 1, tz + az, tx + bx, ty + 3, tz + bz], id: B.GLASS });
    one(tx + 3, ty, tz + 3, B.CHEST_SMALL, 'spire');
    one(tx - 3, ty, tz + 3, B.CHEST_SMALL, 'citadel');
    one(tx, ty + 4, tz, B.LANTERN_HANG);
    one(tx + 3, ty, tz - 3, B.CRYSTAL_BLOCK);
    spots.push({ x: tx + 1.5, y: ty, z: tz - 2.5 }, { x: tx - 2.5, y: ty, z: tz + 0.5 }, { x: tx + 0.5, y: y0, z: tz + 0.5 });
    // Pointed roof and a crystal tip.
    for (let k = 0; k < 5; k++) ops.push({ b: [tx - 5 + k, ty + 6 + k, tz - 5 + k, tx + 5 - k, ty + 6 + k, tz + 5 - k], id: k === 4 ? B.VIOLET_PILLAR : VT });
    ops.push({ b: [tx, ty + 11, tz, tx, ty + 12, tz], id: B.VIOLET_PILLAR });
    one(tx, ty + 13, tz, B.CRYSTAL_BLOCK);
    return { key: `sp:${tx},${tz}`, kind: 'spire', x: tx, z: tz, y: y0, ops, spots };
  }

  // Ruins: a broken hall of brick and violet tile, a stump of a tower, a
  // fallen pillar and rubble; a chest among the stones.
  function ruinPlan(s, r) {
    const ops = [], spots = [];
    const one = (x, y, z, id, chest) => ops.push({ p: [x, y, z], id, chest });
    const w = 4 + Math.floor(r() * 3), d = 4 + Math.floor(r() * 3);
    const cx = s.x + Math.round((r() - 0.5) * s.R * 0.3), cz = s.z + Math.round((r() - 0.5) * s.R * 0.3);
    const mix = [B.FARSTONE_BRICKS, B.FARSTONE_BRICKS, B.FARSTONE_BRICKS, B.FARSTONE, B.VIOLET_TILES];
    for (let z = cz - d; z <= cz + d; z++) for (let x = cx - w; x <= cx + w; x++) {
      const g = groundOf(s, x, z), edge = x === cx - w || x === cx + w || z === cz - d || z === cz + d;
      const h = hashInt(x, z, S + 61);
      if (edge) {
        const corner = (x === cx - w || x === cx + w) && (z === cz - d || z === cz + d);
        const hh = corner ? 4 + (h % 5) : (h % 100) < 18 ? 0 : 1 + (h % 6);
        for (let y = g + 1; y <= g + hh; y++) one(x, y, z, corner ? B.VIOLET_PILLAR : mix[hashInt(x, y, z) % mix.length]);
      } else {
        const hv = h % 100, rubble = hv >= 62 && hv < 68;
        if (hv < 62) one(x, g, z, B.FARSTONE_BRICKS);
        if (rubble) one(x, g + 1, z, mix[h % mix.length]);
        for (let y = g + (rubble ? 2 : 1); y <= g + 4; y++) one(x, y, z, B.AIR);
      }
    }
    // A broken window arch in the middle of the long wall.
    const gx = cx, gz = cz - d, gg = groundOf(s, gx, gz);
    for (let y = gg + 1; y <= gg + 6; y++) { one(gx - 1, y, gz, B.VIOLET_TILES); one(gx + 1, y, gz, B.VIOLET_TILES); one(gx, y, gz, y >= gg + 5 ? B.VIOLET_TILES : B.AIR); }
    // Tower stump at one corner: a ring of pillars of uneven height.
    const sx = cx + w + 4, sz = cz + d - 1;
    for (let a = 0; a < 12; a++) {
      const x = sx + Math.round(Math.cos(a / 12 * Math.PI * 2) * 2.6), z = sz + Math.round(Math.sin(a / 12 * Math.PI * 2) * 2.6);
      const hh = 1 + Math.floor(r() * 7), sa = shapeAt(s, x, z);
      if (!sa) continue;
      const g = sa.top;
      for (let y = g + 1; y <= g + hh; y++) one(x, y, z, a % 3 ? B.VIOLET_TILES : B.VIOLET_PILLAR);
    }
    one(sx, groundOf(s, sx, sz) + 1, sz, B.VOID_CRYSTAL);
    // A fallen pillar lying on the ground.
    const fx = cx - w - 3, fz = cz - 2, flen = 5 + Math.floor(r() * 3);
    for (let i = 0; i < flen; i++) one(fx, groundOf(s, fx, fz + i) + 1, fz + i, B.VIOLET_PILLAR);
    // Rubble round about.
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2, dist = Math.max(w, d) + 1 + r() * 6;
      const x = Math.round(cx + Math.cos(a) * dist), z = Math.round(cz + Math.sin(a) * dist), m = mix[Math.floor(r() * mix.length)];
      const sa = shapeAt(s, x, z);
      if (sa) one(x, sa.top + 1, z, m);
    }
    const chx = cx - w + 1, chz = cz + d - 1;
    one(chx, groundOf(s, chx, chz) + 1, chz, B.CHEST_SMALL, 'isle_ruin');
    one(cx + w - 1, groundOf(s, cx + w - 1, cz - d + 1) + 1, cz - d + 1, B.VOID_CRYSTAL);
    spots.push({ x: cx + 0.5, y: groundOf(s, cx, cz) + 1, z: cz + 0.5 });
    if (r() < 0.5) spots.push({ x: sx + 0.5, y: groundOf(s, sx, sz) + 1, z: sz + 0.5 });
    return { key: `ru:${s.x},${s.z}`, kind: 'ruin', x: cx, z: cz, y: s.y, ops, spots };
  }

  // A sky dock: a pier out from the island's edge and a small sky ship moored
  // at its end. The ship's cabin holds the vault with Glider Wings.
  function dockPlan(s, r) {
    const ops = [], spots = [];
    const one = (x, y, z, id, chest) => ops.push({ p: [x, y, z], id, chest });
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const [ax, az] = dirs[Math.floor(r() * 4)], px = -az, pz = ax;
    let E = 4;
    while (E < 80 && shapeAt(s, s.x + ax * E, s.z + az * E)) E++;
    const at = (u, v) => [s.x + ax * u + px * v, s.z + az * u + pz * v];
    const [sx0, sz0] = at(E - 6, 0);
    const D = groundOf(s, sx0, sz0) + 1;
    // Pier: 3 wide from 6 blocks inland to 12 out, posts under it, rods along it.
    for (let u = E - 6; u <= E + 12; u++) for (let v = -1; v <= 1; v++) {
      const [x, z] = at(u, v);
      one(x, D, z, B.PLANKS_DARK);
      for (let y = D + 1; y <= D + 3; y++) one(x, y, z, B.AIR);
      if (u > E && (u - E) % 4 === 0 && v) for (let y = D - 4; y < D; y++) one(x, y, z, B.VIOLET_PILLAR);
      if ((u - E) % 5 === 0 && v) one(x, D + 1, z, B.LANTERN_ROD);
    }
    spots.push({ x: at(E + 6, 0)[0] + 0.5, y: D + 1, z: at(E + 6, 0)[1] + 0.5 });
    // The ship: long axis across the pier's end; L along the length (+ = bow), W across.
    const uc = E + 16;
    const shipAt = (L, W) => [s.x + ax * (uc + W) + px * L, s.z + az * (uc + W) + pz * L];
    const half = (L) => (L >= 7 ? 1 : L >= 5 ? 2 : L <= -8 ? 2 : 3);
    for (let L = -8; L <= 8; L++) {
      const hw = half(L);
      for (let W = -hw; W <= hw; W++) {
        const [x, z] = shipAt(L, W), side = Math.abs(W) === hw;
        one(x, D, z, side ? B.VIOLET_TILES : B.PLANKS_DARK);
        if (Math.abs(W) <= hw) one(x, D - 1, z, B.VIOLET_TILES);
        if (Math.abs(W) <= hw - 1) one(x, D - 2, z, B.VIOLET_TILES);
        if (Math.abs(W) <= hw - 2 && Math.abs(L) <= 6) one(x, D - 3, z, B.FARSTONE_BRICKS);
        // Rail, with a gap facing the pier.
        if (side && !(W < 0 && Math.abs(L) <= 1)) one(x, D + 1, z, B.FENCE);
      }
      if (Math.abs(L) <= 2) { const [x, z] = shipAt(L, 0); one(x, D - 4, z, B.CRYSTAL_BLOCK); }
    }
    for (const L of [8, -8]) { const [x, z] = shipAt(L + Math.sign(L), 0); one(x, D, z, B.VIOLET_PILLAR); one(x, D + 1, z, B.LANTERN_ROD); }
    // Mast and a fin sail running forward from it.
    const [mx, mz] = shipAt(1, 0);
    for (let y = D + 1; y <= D + 12; y++) one(mx, y, mz, B.VIOLET_PILLAR);
    one(mx, D + 13, mz, B.CRYSTAL_BLOCK);
    for (let L = 2; L <= 6; L++) for (let y = D + 3; y <= D + 12 - (L - 1) * 2; y++) { const [x, z] = shipAt(L, 0); one(x, y, z, B.FLUFF + 5); }
    for (let W = -2; W <= 2; W++) for (let y = D + 6; y <= D + 9; y++) if (W) { const [x, z] = shipAt(1, W); one(x, y, z, B.FLUFF + 5); }
    // Cabin at the stern.
    const c0 = shipAt(-7, -2), c1 = shipAt(-3, 2);
    ops.push({ b: [Math.min(c0[0], c1[0]), D, Math.min(c0[1], c1[1]), Math.max(c0[0], c1[0]), D + 4, Math.max(c0[1], c1[1])], shell: B.VIOLET_TILES });
    for (const L of [-7, -3]) for (const W of [-2, 2]) { const [x, z] = shipAt(L, W); ops.push({ b: [x, D, z, x, D + 4, z], id: B.VIOLET_PILLAR }); }
    { const [x, z] = shipAt(-3, 0); one(x, D + 1, z, B.AIR); one(x, D + 2, z, B.AIR); }
    for (const W of [-2, 2]) { const [x, z] = shipAt(-5, W); one(x, D + 2, z, B.GLASS); }
    for (let L = -6; L <= -4; L++) for (let W = -1; W <= 1; W++) { const [x, z] = shipAt(L, W); one(x, D, z, B.PLANKS_DARK); }
    { const [x, z] = shipAt(-6, 1); one(x, D + 1, z, B.CHEST_SMALL, 'citadel_vault'); }
    { const [x, z] = shipAt(-6, -1); one(x, D + 1, z, B.CHEST_SMALL, 'skyship'); }
    { const [x, z] = shipAt(-5, 0); one(x, D + 3, z, B.LANTERN_HANG); }
    for (const [L, W] of [[-1, 1], [4, -1]]) { const [x, z] = shipAt(L, W); spots.push({ x: x + 0.5, y: D + 1, z: z + 0.5 }); }
    return { key: `dk:${s.x},${s.z}`, kind: 'dock', x: s.x, z: s.z, y: D, ops, spots };
  }

  // Every structure with Shellbox spots near (x, z), for dimensions.js.
  // Chunks still on the first layout keep their old towers.
  function towersNear(x, z, rad) {
    const out = [];
    const colOf = (t) => isLegacy(Math.floor(t.x / 16), Math.floor(t.z / 16));
    for (const s of islesNearOld(x - rad, z - rad, x + rad, z + rad)) if (s.tower) { const t = towerOf(s); if (s.arrival || colOf(t)) out.push(t); }
    for (const s of islesNear(x - rad, z - rad, x + rad, z + rad)) if (s.build) { const t = buildOf(s); if (!colOf(t) && Math.hypot(t.x - x, t.z - z) < rad + 30) out.push(t); }
    return out;
  }
  // Nearest structure of a kind (tests, tools).
  function findBuild(kind, x, z, rad = 1500) {
    let best = null, bd = Infinity;
    for (let cz = Math.floor((z - rad) / CELL); cz <= Math.floor((z + rad) / CELL); cz++)
      for (let cx = Math.floor((x - rad) / CELL); cx <= Math.floor((x + rad) / CELL); cx++) {
        const s = cellIsles(cx, cz)[0];
        if (!s || s.build !== kind) continue;
        const d = Math.hypot(s.x - x, s.z - z);
        if (d < bd) { bd = d; best = s; }
      }
    return best ? { ...buildOf(best), isle: best } : null;
  }

  // ------------------------------------------------ filling a column
  function fill(data, cx, cz, sy, put, chestAt) {
    if (isLegacy(cx, cz)) { fillOld(data, cx, cz, sy, put, chestAt); return; }
    const X0 = cx * 16, Z0 = cz * 16;
    const L = (x, y, z) => (y << 8) | ((z - Z0) << 4) | (x - X0);
    const inCol = (x, z) => x >= X0 && x <= X0 + 15 && z >= Z0 && z <= Z0 + 15;
    const setAir = (x, y, z, id) => { if (inCol(x, z) && y > 0 && y < sy - 2 && data[L(x, y, z)] === B.AIR) data[L(x, y, z)] = id; };
    const nearMain = Math.hypot(X0 + 8 - EX, Z0 + 8 - EZ) < MAIN_R + 40;
    if (nearMain) fillMain(data, L, X0, Z0, sy, true);
    const old = arrivalNear(X0, Z0, X0 + 15, Z0 + 15);
    if (old) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) span(data, L, sy, X0 + lx, Z0 + lz, isleAt(ARRIVAL_ISLE, X0 + lx, Z0 + lz), B.FARSTONE, B.FARSTONE);
    const isles = islesNear(X0, Z0, X0 + 15, Z0 + 15);
    // Structures reach past their island (a dock's ship hangs well off the edge).
    const builds = islesNear(X0 - 48, Z0 - 48, X0 + 63, Z0 + 63).filter((s) => s.build).map(buildOf)
      .filter((t) => t.bounds[3] >= X0 && t.bounds[0] <= X0 + 15 && t.bounds[5] >= Z0 && t.bounds[2] <= Z0 + 15);
    const excluded = (x, z) => builds.some((t) => x >= t.excl[0] && x <= t.excl[2] && z >= t.excl[1] && z <= t.excl[3]);
    for (const s of isles) {
      const topId = s.biome === 'violet' ? B.FARSTONE_MOSS : s.biome === 'dark' ? B.DUSK : B.FARSTONE;
      for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
        const x = X0 + lx, z = Z0 + lz;
        const a = shapeAt(s, x, z);
        if (!a) continue;
        let top = topId;
        if (s.biome === 'reed') top = nTop(x, z, 2, 0.09) > 0.06 ? B.FARSTONE_MOSS : B.FARSTONE;
        span(data, L, sy, x, z, a, B.FARSTONE, top);
        if (s.biome === 'dark') for (let y = a.top - 1; y >= a.top - 3 && y >= a.bot; y--) data[L(x, y, z)] = B.BASALT;
        if (s.shape === 'chunk' || excluded(x, z)) continue;
        decorCell(data, L, sy, s, x, z, a);
      }
      if (s.arch) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
        const x = X0 + lx, z = Z0 + lz, a = archSpan(s, x, z);
        if (!a) continue;
        for (let y = Math.max(1, a.lo); y <= Math.min(sy - 3, a.hi); y++) data[L(x, y, z)] = y === a.hi ? topId : B.FARSTONE;
        if (s.biome === 'violet' && hashInt(x, z, S + 17) % 9 === 0) setAir(x, a.hi + 1, z, B.VOID_CRYSTAL);
      }
      if (s.biome === 'reed' && s.shape !== 'chunk') reeds(s, X0, Z0, setAir, excluded);
    }
    // Stepping stones and bridges.
    for (const l of linksNear(X0, Z0, X0 + 15, Z0 + 15)) stonesInto(data, L, sy, l, X0, Z0, setAir);
    // Return gateway on the arrival island (always open) and its tower.
    if (old) { gateway(data, L, X0, Z0, ARRIVAL_ISLE.x, ARRIVAL_ISLE.y + 1, ARRIVAL_ISLE.z); applyPlan(towerOf(ARRIVAL_ISLE), X0, Z0, put, chestAt); }
    for (const t of builds) applyPlan(t, X0, Z0, put, chestAt);
    if (X0 < END_MIN_X + 16) for (let lz = 0; lz < 16; lz++) for (let y = 0; y < sy; y++) for (let x = X0; x < END_MIN_X + 4 && x < X0 + 16; x++) data[L(x, y, Z0 + lz)] = B.BARRIER;
  }

  // Small things on one ground cell: crystals, crystal spires, obsidian
  // jags, pale lantern rods; glowing crystals under the stone spikes.
  function decorCell(data, L, sy, s, x, z, a) {
    const h = hashInt(x, z, S + 71) % 10000;
    const y = a.top + 1;
    if (y >= sy - 10 || data[L(x, y, z)] !== B.AIR) return;
    if (s.biome === 'violet') {
      if (h < 380) data[L(x, y, z)] = B.VOID_CRYSTAL;
      else if (h < 470) {
        const n = 2 + (h % 5);
        for (let k = 0; k < n; k++) data[L(x, y + k, z)] = B.CRYSTAL_BLOCK;
        data[L(x, y + n, z)] = B.VOID_CRYSTAL;
      }
    } else if (s.biome === 'dark') {
      if (h < 70) data[L(x, y, z)] = B.VOID_CRYSTAL;
      else if (h < 190) { const n = 1 + (h % 3); for (let k = 0; k < n; k++) data[L(x, y + k, z)] = B.OBSIDIAN; }
    } else if (s.biome === 'pale') {
      if (h < 50) data[L(x, y, z)] = B.VOID_CRYSTAL;
      else if (h < 80) data[L(x, y, z)] = B.LANTERN_ROD;
      else if (h < 150) data[L(x, y, z)] = B.FARSTONE;
    } else if (h < 90) data[L(x, y, z)] = B.VOID_CRYSTAL;
    if (a.bot > 2 && a.top - a.bot > 6 && hashInt(z, x, S + 72) % 100 < 5 && data[L(x, a.bot - 1, z)] === B.AIR) data[L(x, a.bot - 1, z)] = B.VOID_CRYSTAL;
  }

  // Driftreed plants on a 5-block lattice: a segmented stalk that branches
  // sideways and up, with glowing pods at the tips.
  function reeds(s, X0, Z0, setAir, excluded) {
    for (let gz = Math.floor((Z0 - 3) / 5); gz <= Math.floor((Z0 + 18) / 5); gz++)
      for (let gx = Math.floor((X0 - 3) / 5); gx <= Math.floor((X0 + 18) / 5); gx++) {
        const h = hashInt(gx, gz, S + 818);
        if ((h & 255) > 150) continue;
        const px = gx * 5 + ((h >>> 8) % 5), pz = gz * 5 + ((h >>> 12) % 5);
        const a = shapeAt(s, px, pz);
        if (!a || a.k > 0.85 || excluded(px, pz) || (s.arch && archSpan(s, px, pz))) continue;
        const r = mulberry32(h);
        const base = a.top + 1, H = 4 + Math.floor(r() * 6);
        for (let y = base; y < base + H; y++) setAir(px, y, pz, B.DRIFTREED);
        setAir(px, base + H, pz, B.DRIFT_POD);
        for (let y = base + 2; y < base + H - 1; y++) {
          if (r() > 0.4) continue;
          const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)];
          const len = 1 + Math.floor(r() * 2), up = 1 + Math.floor(r() * 3);
          let x = px, yy = y, z = pz;
          for (let i = 0; i < len; i++) { x += dx; z += dz; setAir(x, yy, z, B.DRIFTREED); }
          for (let i = 0; i < up; i++) { yy++; setAir(x, yy, z, B.DRIFTREED); }
          setAir(x, yy + 1, z, B.DRIFT_POD);
        }
      }
  }

  function stonesInto(data, L, sy, l, X0, Z0, setAir) {
    const st = l.stones;
    for (let i = 0; i < st.length; i++) {
      const s = st[i], R = s.r;
      if (s.x + 3 < X0 || s.x - 3 > X0 + 15 || s.z + 3 < Z0 || s.z - 3 > Z0 + 15) { continue; }
      for (let z = Math.max(Z0, s.z - 3); z <= Math.min(Z0 + 15, s.z + 3); z++) for (let x = Math.max(X0, s.x - 3); x <= Math.min(X0 + 15, s.x + 3); x++) {
        const dd = l.bridge ? Math.max(Math.abs(x - s.x), Math.abs(z - s.z)) : Math.hypot(x - s.x, z - s.z);
        if (dd > R) continue;
        const bot = s.y - 1 - Math.round((1 - dd / (R + 0.5)) * 3);
        for (let y = Math.max(1, bot); y <= Math.min(sy - 3, s.y); y++) data[L(x, y, z)] = l.bridge ? B.FARSTONE_BRICKS : y === s.y && s.biome === 'violet' ? B.FARSTONE_MOSS : B.FARSTONE;
      }
      if (s.mark) setAir(s.x, s.y + 1, s.z, l.bridge ? B.LANTERN_ROD : B.VOID_CRYSTAL);
    }
    // Bridges: a one-block walkway between pads, at the lower pad's height.
    if (l.bridge) for (let i = 0; i + 1 < st.length; i++) {
      const a = st[i], b = st[i + 1], y = Math.min(a.y, b.y);
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z));
      for (let k = 0; k <= n; k++) {
        const x = Math.round(a.x + ((b.x - a.x) * k) / (n || 1)), z = Math.round(a.z + ((b.z - a.z) * k) / (n || 1));
        if (x >= X0 && x <= X0 + 15 && z >= Z0 && z <= Z0 + 15 && data[L(x, y, z)] === B.AIR) data[L(x, y, z)] = B.FARSTONE_BRICKS;
      }
    }
  }

  // The main island: ground, pillars, the exit fountain; with `details`, the
  // obsidian landing platform, rubble round the pillars and crystal shards.
  function fillMain(data, L, X0, Z0, sy, details) {
    const tops = details ? new Int16Array(256).fill(-1) : null;
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const a = mainAt(X0 + lx, Z0 + lz);
      span(data, L, sy, X0 + lx, Z0 + lz, a, B.FARSTONE, B.FARSTONE);
      if (a && tops) tops[lz * 16 + lx] = a.top;
    }
    if (details) {
      const PY = mainAt(ARRIVAL_SPOT.x, ARRIVAL_SPOT.z)?.top ?? MAIN_TOP;
      for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
        const x = X0 + lx, z = Z0 + lz, top = tops[lz * 16 + lx];
        if (top < 0) continue;
        // Landing platform: obsidian with a brick rim, flush with the ground.
        const pd = Math.max(Math.abs(x - ARRIVAL_SPOT.x), Math.abs(z - ARRIVAL_SPOT.z));
        if (pd <= 5) {
          for (let y = PY - 3; y <= PY; y++) data[L(x, y, z)] = y === PY ? (pd === 5 ? B.FARSTONE_BRICKS : B.OBSIDIAN) : B.FARSTONE;
          for (let y = PY + 1; y <= PY + 3; y++) data[L(x, y, z)] = B.AIR;
          if (pd === 5 && Math.abs(x - ARRIVAL_SPOT.x) === 5 && Math.abs(z - ARRIVAL_SPOT.z) === 5) data[L(x, PY + 1, z)] = B.LANTERN_ROD;
          continue;
        }
        const dc = Math.hypot(x - EX, z - EZ);
        if (dc < 9 || Math.hypot(x - gate.x, z - gate.z) < 6) continue;
        const h = hashInt(x, z, S + 404) % 1000;
        let nearP = null;
        for (const p of pillars) { const d = Math.hypot(x - p.x, z - p.z); if (d <= p.r + 5) { nearP = { p, d }; break; } }
        if (nearP) {
          // Rubble: broken obsidian and brick at the pillar's feet.
          if (nearP.d > nearP.p.r + 0.8 && h < 260 - (nearP.d - nearP.p.r) * 40) {
            data[L(x, top + 1, z)] = h % 3 ? B.OBSIDIAN : B.FARSTONE_BRICKS;
            if (h < 50) data[L(x, top + 2, z)] = B.OBSIDIAN;
          }
          continue;
        }
        if (dc < 14) continue;
        // Crystal shards and scattered clusters.
        if (h < 4) { const n = 1 + (h % 3); for (let k = 1; k <= n; k++) data[L(x, top + k, z)] = B.CRYSTAL_BLOCK; data[L(x, top + n + 1, z)] = B.VOID_CRYSTAL; }
        else if (h < 22) data[L(x, top + 1, z)] = B.VOID_CRYSTAL;
        else if (h < 30) data[L(x, top + 1, z)] = B.FARSTONE;
      }
    }
    // Obsidian pillars with a bedrock cap (a Heart Crystal sits on top).
    for (const p of pillars) {
      if (p.x + p.r < X0 || p.x - p.r > X0 + 15 || p.z + p.r < Z0 || p.z - p.r > Z0 + 15) continue;
      for (let z = p.z - p.r; z <= p.z + p.r; z++) for (let x = p.x - p.r; x <= p.x + p.r; x++) {
        if (x < X0 || x > X0 + 15 || z < Z0 || z > Z0 + 15 || (x - p.x) ** 2 + (z - p.z) ** 2 > p.r * p.r + 1) continue;
        for (let y = MAIN_TOP - 14; y <= p.top; y++) data[L(x, y, z)] = B.OBSIDIAN;
      }
      if (p.x >= X0 && p.x <= X0 + 15 && p.z >= Z0 && p.z <= Z0 + 15) data[L(p.x, p.top + 1, p.z)] = B.BEDROCK;
    }
    // The exit fountain: a bedrock basin and centre column (the gate opens
    // in it when the dragon falls).
    for (let z = EZ - 4; z <= EZ + 4; z++) for (let x = EX - 4; x <= EX + 4; x++) {
      if (x < X0 || x > X0 + 15 || z < Z0 || z > Z0 + 15) continue;
      const d = Math.hypot(x - EX, z - EZ);
      if (d <= 3.6) { data[L(x, MAIN_TOP - 1, z)] = B.BEDROCK; data[L(x, MAIN_TOP, z)] = d > 2.6 ? B.BEDROCK : B.AIR; for (let y = MAIN_TOP + 1; y < MAIN_TOP + 6; y++) data[L(x, y, z)] = B.AIR; }
      if (d > 2.6 && d <= 3.6) data[L(x, MAIN_TOP + 1, z)] = B.BEDROCK;
      if (x === EX && z === EZ) for (let y = MAIN_TOP; y <= MAIN_TOP + 4; y++) data[L(x, y, z)] = B.BEDROCK;
    }
  }

  // A column on the first layout (unchanged from before the update).
  function fillOld(data, cx, cz, sy, put, chestAt) {
    const X0 = cx * 16, Z0 = cz * 16;
    const L = (x, y, z) => (y << 8) | ((z - Z0) << 4) | (x - X0);
    const nearMain = Math.hypot(X0 + 8 - EX, Z0 + 8 - EZ) < MAIN_R + 40;
    const isles = islesNearOld(X0, Z0, X0 + 15, Z0 + 15);
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) for (const s of isles) span(data, L, sy, X0 + lx, Z0 + lz, isleAt(s, X0 + lx, Z0 + lz), B.FARSTONE, B.FARSTONE);
    if (nearMain) fillMain(data, L, X0, Z0, sy, false);
    for (const s of isles) {
      if (s.arrival) gateway(data, L, X0, Z0, s.x, s.y + 1, s.z);
      if (s.tower) applyPlan(towerOf(s), X0, Z0, put, chestAt);
    }
    if (X0 < END_MIN_X + 16) for (let lz = 0; lz < 16; lz++) for (let y = 0; y < sy; y++) for (let x = X0; x < END_MIN_X + 4 && x < X0 + 16; x++) data[L(x, y, Z0 + lz)] = B.BARRIER;
  }

  return { fill, pillars, gate, mainAt, towersNear, isleAt, ARRIVAL_ISLE, findBuild, cellIsles, shapeAt };
}

// Fill one ground column from bot to top: `id` below, `topId` on the surface.
function span(data, L, sy, x, z, a, id, topId) {
  if (!a) return;
  const t = Math.min(sy - 3, a.top);
  for (let y = Math.max(1, a.bot); y <= t; y++) data[L(x, y, z)] = y === t ? topId : id;
}

// A gateway: bedrock floor and cap, corner posts, a two-high Far Gate in the
// middle. (x, y, z) = the lower gate cell. Writes into a column's data.
export function gatewayCells(x, y, z) {
  const out = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const corner = dx && dz;
    out.push([x + dx, y - 1, z + dz, B.BEDROCK], [x + dx, y + 2, z + dz, B.BEDROCK]);
    if (corner) out.push([x + dx, y, z + dz, B.BEDROCK], [x + dx, y + 1, z + dz, B.BEDROCK]);
  }
  out.push([x, y, z, B.FAR_GATE], [x, y + 1, z, B.FAR_GATE]);
  return out;
}
function gateway(data, L, X0, Z0, x, y, z) {
  for (const [cx, cy, cz, id] of gatewayCells(x, y, z)) if (cx >= X0 && cx <= X0 + 15 && cz >= Z0 && cz <= Z0 + 15) data[L(cx, cy, cz)] = id;
}

// Wrap a survival terrain so each column is generated by its dimension.
// opts.legacyEnd: column keys (cz * 2048 + cx) of Far Isles chunks that keep
// the first outer-island layout (see createEnd). opts.legacyNether: the same
// for Ember Depths chunks that keep their fortresses without Ember Cages.
export function wrapDimensions(world, terrain, seed, opts = {}) {
  const S = seed | 0, sy = world.sy;
  const over = terrain.fill;
  const strongholds = createStrongholds(S, (x, z) => terrain.height(x, z));
  const nether = createNether(S, { legacy: opts.legacyNether?.length ? new Set(opts.legacyNether) : null });
  const end = createEnd(S, { legacy: opts.legacyEnd?.length ? new Set(opts.legacyEnd) : null });
  const chestAt = (x, y, z, theme) => { const key = `${x},${y},${z}`; terrain.loot.add?.(key); terrain.lootKind?.set(key, theme); };
  function fill(data, cx, cz) {
    const X0 = cx * 16, Z0 = cz * 16;
    const L = (x, y, z) => (y << 8) | ((z - Z0) << 4) | (x - X0);
    const put = (x, y, z, id) => { if (x >= X0 && x < X0 + 16 && z >= Z0 && z < Z0 + 16 && y >= 0 && y < sy) data[L(x, y, z)] = id; };
    const dim = dimOfX(X0);
    if (dim === 'nether') { nether.fill(data, cx, cz, sy, put, chestAt); lavafalls(data, cx, cz, L); return; }
    if (dim === 'end') { end.fill(data, cx, cz, sy, put, chestAt); return; }
    over(data, cx, cz);
    for (const p of strongholds.forColumn(X0, Z0)) applyPlan(p, X0, Z0, put, chestAt);
    // Band edges: an invisible wall.
    if (X0 < NETHER_MAX_X + 16 || X0 + 16 > END_MIN_X - 16) {
      for (let lz = 0; lz < 16; lz++) for (let y = 0; y < sy; y++) for (let lx = 0; lx < 16; lx++) {
        const x = X0 + lx;
        if (x < NETHER_MAX_X + 4 || x >= END_MIN_X - 4) data[L(x, y, Z0 + lz)] = B.BARRIER;
      }
    }
  }
  // Lavafalls: a few lava sources set into the Ember Depths cave walls (solid
  // above, below and behind, open on one side). They are handed to the host's
  // fluid code as springs, so they pour down the walls into the lava sea.
  function lavafalls(data, cx, cz, L) {
    const X0 = cx * 16, Z0 = cz * 16, r = mulberry32((cx * 73856093) ^ (cz * 19349663) ^ (S + 777));
    const get = (x, y, z) => (x >= X0 && x < X0 + 16 && z >= Z0 && z < Z0 + 16 && y >= 0 && y < sy ? data[L(x, y, z)] : -1);
    const solid = (id) => id > 0 && id !== B.LAVA;
    let made = 0;
    for (let t = 0; t < 30 && made < (r() < 0.6 ? 1 : 2); t++) {
      const x = X0 + 1 + Math.floor(r() * 14), z = Z0 + 1 + Math.floor(r() * 14), y = LAVA_Y + 6 + Math.floor(r() * (sy - LAVA_Y - 14));
      if (!solid(get(x, y, z)) || !solid(get(x, y + 1, z)) || !solid(get(x, y - 1, z))) continue;
      let open = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (get(x + dx, y, z + dz) === B.AIR) open++;
      if (open !== 1) continue;
      data[L(x, y, z)] = B.LAVA;
      (terrain.springs ??= []).push([x, y, z]);
      made++;
    }
  }
  return { fill, strongholds, nether, end };
}
