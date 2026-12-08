// Parkour scenes: the themed worlds the courses run through. courses.js plans
// the route as stations (the spots you land on). Each theme here:
//   terrain(C, plan)   builds the ground and the background (houses, trees,
//                      ruins...) away from the route
//   dress(C, station)  builds the structure a station is part of: a house
//                      under a roof, a sea stack under an island, a stem
//                      under a mushroom cap, a wall under a walkway...
//   landmark(C, L)     the tower the last stage climbs, ledges and all
// Course blocks are marked as such (C.mode 1); decoration on them is mode 2
// and scenery 0, so the headroom pass in courses.js can clear anything but
// the course itself out of the way of a jump.
//
// Station roles: start, hop, step, run, cp, turn, foot (under a ladder), tall
// (ladder on its front), padbase, high (where a jump pad lands you), stub
// (neo corner stone), wall (neo wall), beam (one-wide bridge), post (one
// block), under (the low roof under posts), ledge / ledgecp (round the tower).
import { B, BLOCKS } from '../../engine/world/blocks.js';

export const hash = (x, y, z) => { let n = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
// Smooth value noise in 0..1 with cell size s.
const n2 = (x, z, s, k = 0) => { const xi = Math.floor(x / s), zi = Math.floor(z / s), fx = x / s - xi, fz = z / s - zi; const L = (a, b, t) => a + (b - a) * (t * t * (3 - 2 * t)); return L(L(hash(xi, k, zi), hash(xi + 1, k, zi), fx), L(hash(xi, k, zi + 1), hash(xi + 1, k, zi + 1), fx), fz); };
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const FACE = [0, 2, 1, 3];            // heading -> facing index (+x, -x, +z, -z order)
const solid = (id) => !!id && BLOCKS[id]?.solid;

// ------------------------------------------------------------ the toolkit
export function makeCtx(w, r) {
  const SX = w.sx, SY = w.sy, SZ = w.sz;
  const own = new Uint8Array(SX * SY * SZ);
  const H = new Int16Array(SX * SZ);
  const mask = new Uint8Array(SX * SZ);
  const dist = new Float32Array(SX * SZ).fill(99);
  const inb = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ;
  const C = {
    w, r, SX, SY, SZ, own, H, mask, dist, mode: 0,
    pick: (a) => a[Math.floor(r() * a.length)],
    put(x, y, z, id) { if (inb(x, y, z)) { w.put(x, y, z, id); own[(y * SZ + z) * SX + x] = C.mode; } },
    // Decoration: on the course it may be cleared out of a jump's way.
    deco(x, y, z, id) { const m = C.mode; if (m) C.mode = 2; C.put(x, y, z, id); C.mode = m; },
    // Only into empty space.
    soft(x, y, z, id) { if (inb(x, y, z) && !w.get(x, y, z)) C.deco(x, y, z, id); },
    get: (x, y, z) => (inb(x, y, z) ? w.get(x, y, z) : 0),
    G: (x, z) => (x >= 0 && z >= 0 && x < SX && z < SZ ? H[z * SX + x] : 0),
    setG(x, z, v) { if (x >= 0 && z >= 0 && x < SX && z < SZ) H[z * SX + x] = v; },
    D: (x, z) => (x >= 0 && z >= 0 && x < SX && z < SZ ? dist[z * SX + x] : 0),
    // Is the square of radius rad around (x, z) clear of the route?
    free(x, z, rad = 0) {
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        const X = x + dx, Z = z + dz;
        if (X < 1 || Z < 1 || X >= SX - 1 || Z >= SZ - 1 || mask[Z * SX + X]) return false;
      }
      return true;
    },
    claim(x0, z0, x1, z1) { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x >= 0 && z >= 0 && x < SX && z < SZ) mask[z * SX + x] = 1; },
    fill(x0, y0, z0, x1, y1, z1, id) {
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) C.put(x, y, z, typeof id === 'function' ? id(x, y, z) : id);
    },
    // A column from y down to the ground (stops on anything solid if stop).
    down(x, y, z, id, stop = false) {
      for (let yy = y; yy > C.G(x, z); yy--) {
        if (stop && yy < y && solid(C.get(x, yy, z))) break;
        C.put(x, yy, z, typeof id === 'function' ? id(yy) : id);
      }
    },
    gmin(x0, z0, x1, z1) { let m = 999; for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) m = Math.min(m, C.G(x, z)); return m === 999 ? 0 : m; },
    // Ground columns: body(y) below, top block at the ground height.
    ground(fn) {
      for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
        const g = H[z * SX + x];
        for (let y = 1; y <= g; y++) { const b = fn(x, y, z, g); if (b) w.put(x, y, z, b); }
      }
    },
    // Reserve the route (stations, jump lines, landmark) and work out how
    // far every column is from the nearest jump line.
    route(S, nodes, L) {
      for (const st of S) {
        const m = st.role === 'start' ? 2 : st.role === 'ledge' || st.role === 'ledgecp' ? 1 : 3;
        C.claim(st.x0 - m, st.z0 - m, st.x1 + m, st.z1 + m);
      }
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i];
        const ax = a.x + 0.5, az = a.z + 0.5, bx = b.x + 0.5, bz = b.z + 0.5;
        const vx = bx - ax, vz = bz - az, vv = vx * vx + vz * vz || 1;
        for (let z = Math.max(0, Math.floor(Math.min(az, bz)) - 14); z <= Math.min(SZ - 1, Math.max(az, bz) + 14); z++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx)) - 14); x <= Math.min(SX - 1, Math.max(ax, bx) + 14); x++) {
          const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * vx + (z + 0.5 - az) * vz) / vv));
          const d = Math.hypot(x + 0.5 - ax - vx * t, z + 0.5 - az - vz * t);
          if (d < dist[z * SX + x]) dist[z * SX + x] = d;
          if (d < 2.2) mask[z * SX + x] = 1;
        }
      }
      const e = L.D + 3;
      C.claim(L.cx - e, L.cz - e, L.cx + e, L.cz + e);
      C.L = L;
    },
  };
  return C;
}

// A station seen along its heading: f runs forward, l to the side (absolute
// coordinates on those axes). P puts a block at (f, l, y).
function frame(C, st) {
  const fx = st.h % 2 === 0;
  const f0 = fx ? st.x0 : st.z0, f1 = fx ? st.x1 : st.z1, l0 = fx ? st.z0 : st.x0, l1 = fx ? st.z1 : st.x1;
  const xz = (f, l) => (fx ? [f, l] : [l, f]);
  const P = (f, l, y, id) => { const [x, z] = xz(f, l); C.put(x, y, z, id); };
  const Pd = (f, l, y, id) => { const [x, z] = xz(f, l); C.deco(x, y, z, id); };
  const g = (f, l) => { const [x, z] = xz(f, l); return C.G(x, z); };
  const get = (f, l, y) => { const [x, z] = xz(f, l); return C.get(x, y, z); };
  // Facing index pointing along +l / -l / +f / -f.
  const lat = (s) => (fx ? (s > 0 ? 2 : 3) : (s > 0 ? 0 : 1));
  const fwd = (s) => (fx ? (s > 0 ? 0 : 1) : (s > 0 ? 2 : 3));
  // Which way along f is "ahead" for this station's heading.
  const ahead = st.h === 0 || st.h === 1 ? 1 : -1;
  const gmin = (m = 0, mf = 0) => C.gmin(fx ? f0 - mf : l0 - m, fx ? l0 - m : f0 - mf, fx ? f1 + mf : l1 + m, fx ? l1 + m : f1 + mf);
  return { fx, f0, f1, l0, l1, xz, P, Pd, g, get, lat, fwd, ahead, gmin };
}
const cellsOf = (st) => {
  if (st.cells) return st.cells;
  const out = [];
  for (let z = st.z0; z <= st.z1; z++) for (let x = st.x0; x <= st.x1; x++) out.push([x, z]);
  return out;
};

// An ellipsoid of `id`, only into empty cells.
function blob(C, cx, cy, cz, rx, ry, rz, id) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let z = Math.floor(cz - rz); z <= cz + rz; z++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2;
    if (d <= 1 && hash(x, y, z) > d * 0.35) C.soft(x, y, z, typeof id === 'function' ? id(x, y, z) : id);
  }
}
function oak(C, x, z, hgt = 5, log = B.OAK_LOG, leaf = B.OAK_LEAF) {
  const g = C.G(x, z);
  for (let y = 1; y <= hgt; y++) C.put(x, g + y, z, log);
  blob(C, x + 0.5 - 0.5, g + hgt, z, 2.6, 2.1, 2.6, leaf);
}
export function pine(C, x, z, hgt = 7, snow = false) {
  const g = C.G(x, z);
  for (let y = 1; y <= hgt; y++) C.put(x, g + y, z, B.PINE_LOG);
  for (let y = 2; y <= hgt + 1; y++) {
    const rr = Math.max(0, Math.floor((hgt + 1 - y) / 2));
    for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) if ((dx || dz || y > hgt) && Math.abs(dx) + Math.abs(dz) <= rr + 0.5) C.soft(x + dx, g + y, z + dz, snow && y % 2 ? B.SNOW : B.PINE_LEAF);
  }
}
function palm(C, x, z, hgt = 7, g = C.G(x, z)) {
  for (let y = 1; y <= hgt; y++) C.put(x + (y > hgt - 2 ? 1 : 0), g + y, z, B.JUNGLE_LOG);
  const tx = x + 1, ty = g + hgt + 1;
  C.soft(tx, ty, z, B.JUNGLE_LEAF);
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { C.soft(tx + ax, ty, z + az, B.JUNGLE_LEAF); C.soft(tx + ax * 2, ty, z + az * 2, B.JUNGLE_LEAF); C.soft(tx + ax * 3, ty - 1, z + az * 3, B.JUNGLE_LEAF); }
}
// Scatter n things at free spots at least `away` from the route.
export function scatter(C, n, away, rad, fn) {
  for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) {
    const x = 2 + Math.floor(C.r() * (C.SX - 4)), z = 2 + Math.floor(C.r() * (C.SZ - 4));
    if (C.D(x, z) < away || !C.free(x, z, rad)) continue;
    if (fn(x, z) !== false) { k++; C.claim(x - rad, z - rad, x + rad, z + rad); }
  }
}
// Plants on the ground top where it's `top`.
export function plants(C, top, list, p) {
  for (let z = 1; z < C.SZ - 1; z++) for (let x = 1; x < C.SX - 1; x++) {
    const g = C.G(x, z);
    if (C.get(x, g, z) !== top || C.get(x, g + 1, z)) continue;
    const v = hash(x, 31, z);
    if (v < p) C.put(x, g + 1, z, list[Math.floor(hash(z, 7, x) * list.length)]);
  }
}
// Falling water down from (x, y, z) to the ground or water below, with a pool.
function waterfall(C, x, y, z) {
  let yy = y;
  for (; yy > 0; yy--) {
    const b = C.get(x, yy, z);
    if (b && b !== B.WATER_FLOW && yy < y) break;
    C.deco(x, yy, z, yy === y ? B.WATER : B.WATER_FLOW);
  }
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (C.get(x + dx, yy, z + dz) && C.get(x + dx, yy, z + dz) !== B.WATER) C.deco(x + dx, yy, z + dz, B.WATER);
}

// A cottage with a gable roof (background houses, village and castle).
export function cottage(C, x0, z0, x1, z1, wallH, o) {
  const g = C.gmin(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
  const alongX = x1 - x0 >= z1 - z0;
  const L0 = alongX ? z0 : x0, L1 = alongX ? z1 : x1, F0 = alongX ? x0 : z0, F1 = alongX ? x1 : z1;
  const P = (f, l, y, id) => (alongX ? C.put(f, y, l, id) : C.put(l, y, f, id));
  const lat = (s) => (alongX ? (s > 0 ? 2 : 3) : (s > 0 ? 0 : 1));
  for (let f = F0; f <= F1; f++) for (let l = L0; l <= L1; l++) { P(f, l, g, o.floor ?? B.COBBLE); for (let y = g + 1; y <= g + wallH; y++) { const edgeF = f === F0 || f === F1, edgeL = l === L0 || l === L1; if (!edgeF && !edgeL) continue; const corner = edgeF && edgeL; const win = !corner && y === g + 2 && ((edgeL && (f - F0) % 2 === 1) || (edgeF && l === ((L0 + L1) >> 1))); P(f, l, y, y === g + 1 && !corner ? o.base ?? B.COBBLE : corner ? o.post ?? B.LOG_DARK : win ? o.window ?? B.WINDOW_WOOD : o.wall); } }
  // Door in the middle of one long side.
  const dm = (F0 + F1) >> 1;
  P(dm, L0, g + 1, B.PLANKS_DARK); P(dm, L0, g + 2, B.PLANKS_DARK);
  // Roof: stairs from each side up to a ridge (overhanging one block).
  const W = L1 - L0 + 1;
  for (let t = 0; t <= (W >> 1) + 1; t++) {
    const y = g + wallH + t, a = L0 - 1 + t, b = L1 + 1 - t;
    if (a > b) break;
    for (let f = F0 - 1; f <= F1 + 1; f++) {
      if (a === b) P(f, a, y, o.ridge ?? o.roofBlock);
      else { P(f, a, y, o.roof + lat(1)); P(f, b, y, o.roof + lat(-1)); }
    }
    // Gable ends filled under the roof.
    if (t > 0) for (let l = a + 1; l <= b - 1; l++) { P(F0, l, y, o.gable ?? o.wall); P(F1, l, y, o.gable ?? o.wall); }
  }
  if (o.chimney) { const cl = L1 - 1, cf = F0 + 1; for (let y = g + wallH; y <= g + wallH + (W >> 1) + 2; y++) P(cf, cl, y, B.RED_BRICK); }
}

// A roofed house whose flat roof ridge (the station) is the landing spot:
// walls two wider than the ridge on each side, a roof sloping down to eaves
// on the sides, gable walls front and back (village).
function rooftop(C, st, o) {
  const { f0, f1, l0, l1, P, Pd, lat, fwd, gmin } = frame(C, st);
  const y = st.y, g = gmin(3);
  const rf = o.roof, wall = o.wall;
  const sL = lat(1), sR = lat(-1);
  const top = Math.max(g + 1, y - 3);           // highest wall row (under the eaves)
  for (let f = f0; f <= f1; f++) {
    for (let l = l0; l <= l1; l++) { P(f, l, y, rf.deck); P(f, l, y - 1, rf.deck); }
    for (let t = 1; t <= 3; t++) { if (y - t <= g) break; P(f, l0 - t, y - t, rf.stair + sL); P(f, l1 + t, y - t, rf.stair + sR); if (t < 3) { P(f, l0 - t, y - t - 1, rf.deck); P(f, l1 + t, y - t - 1, rf.deck); } }
  }
  const lm = (l0 + l1) >> 1;
  for (let yy = g + 1; yy <= top; yy++) {
    const row = (yy - g) % 4, band = row === 0;
    for (let f = f0; f <= f1; f++) for (const l of [l0 - 2, l1 + 2]) {
      const corner = f === f0 || f === f1;
      let b = yy <= g + 1 ? B.COBBLE : corner ? B.LOG_DARK : band ? B.PLANKS_DARK : wall;
      if (!corner && !band && row === 2 && (f - f0) % 2 === 1 && yy > g + 1) {
        b = B.WINDOW_WOOD;
        if (yy - 1 > g + 1) Pd(f, l + (l < l0 ? -1 : 1), yy - 1, B.HEDGE);
      }
      P(f, l, yy, b);
    }
    for (let l = l0 - 1; l <= l1 + 1; l++) for (const f of [f0, f1]) {
      let b = yy <= g + 1 ? B.COBBLE : band ? B.PLANKS_DARK : wall;
      if ((l === lm - 1 || l === lm + 1) && row === 2 && yy > g + 1) b = B.WINDOW_WOOD;
      P(f, l, yy, b);
    }
  }
  // Gable tops between the walls and the ridge.
  for (const f of [f0, f1]) for (let yy = top + 1; yy <= y - 2; yy++) for (let l = l0 - 1; l <= l1 + 1; l++) {
    const t = Math.max(l0 - l, l - l1, 0);
    if (y - t - 1 > yy) P(f, l, yy, yy === y - 2 && l === lm ? B.WINDOW_WOOD : wall);
  }
  // Door with an awning on one side, lanterns on the gables.
  if (f1 - f0 >= 2) {
    const fm = (f0 + f1) >> 1;
    P(fm, l0 - 2, g + 1, B.PLANKS_DARK); P(fm, l0 - 2, g + 2, B.PLANKS_DARK);
    if (g + 3 < top) Pd(fm, l0 - 3, g + 3, B.AWNING_RED + lat(-1));
  }
  Pd(f0 - 1, lm, Math.min(top, g + 3), B.WALL_LANTERN + fwd(-1));
  Pd(f1 + 1, lm, Math.min(top, g + 3), B.WALL_LANTERN + fwd(1));
  // Chimney on the back corner of some roofs.
  if (o.chimney && f1 - f0 >= 2) { const fb = st.h === 0 || st.h === 1 ? f0 : f1; for (let yy = y - 2; yy <= y + 1; yy++) P(fb, l1 + 2, yy, B.RED_BRICK); P(fb, l1 + 2, y + 2, B.SLAB_STONE); }
}

// A rock column under the station, wider further down (sea stacks, mesas).
function rock(C, st, o) {
  const cells = cellsOf(st);
  const y = st.y, set = new Set(cells.map(([x, z]) => x + ',' + z));
  for (const [x, z] of cells) {
    C.put(x, y, z, o.top(x, y, z));
    for (let yy = y - 1; yy > C.G(x, z); yy--) C.put(x, yy, z, yy >= y - (o.soil ?? 1) ? o.sub(x, yy, z) : o.body(x, yy, z));
  }
  // Skirt: each step down, one more ring (until the ground).
  const rings = o.flare ?? 1;
  // Skirts only to the sides keep the gaps between stations open to the bottom.
  const side = (dx, dz) => !o.sides || (st.h % 2 === 0 ? dx === 0 : dz === 0);
  for (const [x, z] of cells) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    if (!side(dx, dz)) continue;
    const X = x + dx, Z = z + dz;
    if (set.has(X + ',' + Z)) continue;
    const start = y - 2 - Math.floor(hash(X, y, Z) * 3) - (dx && dz ? 2 : 0);
    if (rings >= 1) for (let yy = start; yy > C.G(X, Z); yy--) if (!C.get(X, yy, Z)) C.put(X, yy, Z, o.body(X, yy, Z));
  }
  if (rings >= 2) for (const [x, z] of cells) for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 1], [-2, 1], [1, 2], [1, -2], [2, -1], [-2, -1], [-1, 2], [-1, -2]]) {
    if (!side(dx, dz)) continue;
    const X = x + dx, Z = z + dz;
    const start = y - 6 - Math.floor(hash(X, 2, Z) * 4);
    for (let yy = start; yy > C.G(X, Z); yy--) if (!C.get(X, yy, Z)) C.put(X, yy, Z, o.body(X, yy, Z));
  }
}

// A wide cap on a narrower column (castle pillars, lollipops, mushrooms).
function capPillar(C, st, o) {
  const { f0, f1, l0, l1, P } = frame(C, st);
  const y = st.y;
  for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { P(f, l, y, o.cap(f, l)); if (o.under) P(f, l, y - 1, o.under(f, l)); }
  if (o.rim) for (let f = f0 - 1; f <= f1 + 1; f++) for (let l = l0 - 1; l <= l1 + 1; l++) if (f < f0 || f > f1 || l < l0 || l > l1) P(f, l, y - 1, o.rim(f, l));
  const fa = f1 - f0 >= 2 ? f0 + 1 : f0, fb = f1 - f0 >= 2 ? f1 - 1 : f1, la = l1 - l0 >= 2 ? l0 + 1 : l0, lb = l1 - l0 >= 2 ? l1 - 1 : l1;
  const s = o.thin ? 0 : 1, { xz } = frame(C, st);
  for (let f = fa; f <= (s ? fb : fa); f++) for (let l = la; l <= (s ? lb : la); l++) {
    const [x, z] = xz(f, l);
    for (let yy = y - (o.under ? 2 : 1); yy > C.G(x, z); yy--) C.put(x, yy, z, o.stem(yy, f, l));
  }
}

// Wooden planks bridge (one wide) with rope posts at its ends.
function plankBridge(C, st, o = {}) {
  const { f0, f1, l0, P, xz } = frame(C, st);
  for (let f = f0; f <= f1; f++) { P(f, l0, st.y, (f - f0) % 3 === 2 ? o.alt ?? B.PLANKS_DARK : o.plank ?? B.PLANKS); }
  for (const f of [f0, f1]) for (const l of [l0 - 1, l0 + 1]) { P(f, l, st.y, o.post ?? B.LOG_DARK); P(f, l, st.y + 1, o.rail ?? B.FENCE_DARK); }
  for (let f = f0 + 1; f < f1; f++) if ((f - f0) % 2 === 0) { const [x, z] = xz(f, l0); C.deco(x, st.y - 1, z, B.LANTERN_HANG); }
}

// ------------------------------------------------------------ themes

// ---------------- Rooftop Village
const ROOFS = [
  { deck: B.TERRACOTTA_BRICKS, stair: B.STAIRS_TERRACOTTA_BRICK },
  { deck: B.BRICKS, stair: B.STAIRS_SLATE_BRICK },
  { deck: B.RED_BRICK, stair: B.STAIRS_RED_BRICK },
  { deck: B.PLANKS_DARK, stair: B.STAIRS_DARK },
];
const WALLS = [B.TERRA_CREAM, B.CHALK_POLISHED, B.LIMESTONE_POLISHED, B.WHITE_BRICKS];
const village = {
  seed: 9101, ystart: 13, accent: '#ff8a4a', rgb: [255, 138, 74], atmosphere: 'goldenDay',
  stages: ['Chimney Lane', 'Market Roofs', 'Bell Tower'], ladderWall: B.PLANKS_DARK,
  fail: [B.TURF, B.LOAM, B.COBBLE, B.MOSSY_COBBLE, B.SMOOTH_STONE],
  terrain(C) {
    const { SX, SZ } = C;
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) C.setG(x, z, 5 + (n2(x, z, 18) > 0.72 ? 1 : 0));
    C.ground((x, y, z, g) => {
      if (y < g - 2) return B.STONE;
      if (y < g) return B.LOAM;
      const d = C.D(x, z);
      if (d > 5.5 && d < 8.5) return hash(x, 3, z) < 0.25 ? B.MOSSY_COBBLE : (x + z) % 5 === 0 ? B.SMOOTH_STONE : B.COBBLE;
      return B.TURF;
    });
    // Street lamps along the streets.
    for (let z = 2; z < SZ - 2; z++) for (let x = 2; x < SX - 2; x++) { const d = C.D(x, z); if (d > 8.5 && d < 9.5 && hash(x, 11, z) < 0.05 && C.free(x, z)) C.put(x, C.G(x, z) + 1, z, B.STREET_LAMP); }
    // Cottages away from the route, trees and garden props between them.
    scatter(C, 34, 10, 4, (x, z) => {
      const wx = 2 + Math.floor(C.r() * 2), wz = 2 + Math.floor(C.r() * 2);
      if (!C.free(x, z, Math.max(wx, wz) + 2)) return false;
      const i = Math.floor(C.r() * 4);
      cottage(C, x - wx, z - wz, x + wx, z + wz, 4 + Math.floor(C.r() * 2), { wall: WALLS[i], roof: ROOFS[(i + 1) % 4].stair, ridge: ROOFS[(i + 1) % 4].deck, chimney: C.r() < 0.5 });
    });
    scatter(C, 40, 9, 2, (x, z) => (C.r() < 0.7 ? oak(C, x, z, 4 + Math.floor(C.r() * 2)) : oak(C, x, z, 5, B.LOG, B.LEAF_AUTUMN)));
    scatter(C, 50, 7, 0, (x, z) => { C.put(x, C.G(x, z) + 1, z, C.pick([B.BARREL, B.HAY, B.CRATE, B.HAY, B.BARREL, B.WELL_BUCKET])); });
    // Market stalls near the start square.
    scatter(C, 8, 8, 2, (x, z) => {
      const g = C.G(x, z), aw = C.pick([B.AWNING_RED, B.AWNING_GREEN, B.AWNING_BLUE]);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let y = 1; y <= 2; y++) C.put(x + dx, g + y, z + dz, B.FENCE_DARK);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) C.put(x + dx, g + 3, z + dz, aw + 2);
      C.put(x, g + 1, z, C.pick([B.CRATE_FRUIT, B.TABLE_OAK, B.BARREL]));
    });
    plants(C, B.TURF, [B.TALL_GRASS, B.TALL_GRASS, B.FLOWER_RED, B.FLOWER_YELLOW, B.FERN], 0.08);
  },
  dress(C, st) {
    const k = st.k, roof = ROOFS[(k * 7 + (k >> 2)) % 4], wall = WALLS[(k * 3) % 4];
    const { P, f0, f1, l0 } = frame(C, st);
    switch (st.role) {
      case 'beam': plankBridge(C, st); break;
      case 'post': C.down(st.x0, st.y, st.z0, (y) => (y === st.y ? B.STONE_TILES : B.RED_BRICK), true); break;
      case 'stub': C.down(st.x0, st.y, st.z0, B.RED_BRICK, true); break;
      case 'wall': {
        // A tall brick chimney stack.
        for (const [x, z] of cellsOf(st)) C.down(x, st.y, z, (y) => (y === st.y ? B.SMOOTH_STONE : y % 5 === 0 ? B.BRICKS : B.RED_BRICK));
        for (const [x, z] of cellsOf(st)) if (hash(x, 1, z) < 0.5) C.deco(x, st.y + 1, z, B.SLAB_STONE);
        break;
      }
      case 'ledge': case 'ledgecp': {
        // Wooden balconies round the bell tower.
        const o = DIRS[st.out];
        for (const [x, z] of st.cells) { C.put(x, st.y, z, B.PLANKS_DARK); C.deco(x, st.y - 1, z, hash(x, st.y, z) < 0.5 ? B.FENCE_DARK : B.LOG_DARK); }
        for (const [x, z] of st.cells) { const X = x + o[0], Z = z + o[1]; if (!st.cells.some(([a, b]) => a === X && b === Z)) C.soft(X, st.y + 1, Z, B.FENCE_DARK); }
        break;
      }
      default:
        rooftop(C, st, { roof, wall, chimney: st.role === 'hop' && k % 3 === 0 });
        if (st.role === 'start' || st.role === 'turn') for (let f = f0; f <= f1; f++) P(f, l0, st.y, B.YELLOW_TRIM);
    }
  },
  landmark(C, L) {
    const { cx, cz, R, ytop } = L;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === R || Math.abs(dz) === R, corner = Math.abs(dx) === R && Math.abs(dz) === R;
      const g = C.G(x, z);
      for (let y = g + 1; y <= ytop; y++) {
        if (!edge && y < ytop - 1) continue;
        const band = (y - g) % 7 === 0;
        let b = y === ytop ? (edge ? B.STONE_TILES : B.PLANKS_DARK) : corner ? B.CHISELED_STONE : band ? B.STONE_TILES : y < g + 8 ? B.BRICKS : B.TERRA_CREAM;
        if (!corner && edge && (y - g) % 7 === 4 && (dx === 0 || dz === 0)) b = B.WINDOW_ARCH;
        C.put(x, y, z, b);
      }
    }
    // Clock faces high up and a belfry frame with a bell on top.
    const yc = ytop - 3;
    C.soft(cx, yc, cz - R - 1, B.WALL_CLOCK + 3); C.soft(cx, yc, cz + R + 1, B.WALL_CLOCK + 2); C.soft(cx - R - 1, yc, cz, B.WALL_CLOCK + 1); C.soft(cx + R + 1, yc, cz, B.WALL_CLOCK + 0);
    topRim(C, L, (x, y, z, corner) => (corner ? B.CHISELED_STONE : B.WALL_COBBLE));
    for (const [dx, dz] of [[-R, -R], [R, R], [-R, R], [R, -R]]) { for (let y = 1; y <= 5; y++) C.put(cx + dx, ytop + y, cz + dz, B.LOG_DARK); }
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) if (Math.abs(dx) === R || Math.abs(dz) === R) C.put(cx + dx, ytop + 6, cz + dz, B.STAIRS_TERRACOTTA_BRICK + (Math.abs(dx) === R ? (dx > 0 ? 1 : 0) : (dz > 0 ? 3 : 2)));
    for (let t = 1; t <= 3; t++) for (let dx = -R + t; dx <= R - t; dx++) for (let dz = -R + t; dz <= R - t; dz++) if (Math.abs(dx) === R - t || Math.abs(dz) === R - t) C.put(cx + dx, ytop + 6 + t, cz + dz, B.TERRACOTTA_BRICKS);
    C.put(cx, ytop + 10, cz, B.GOLD_BLOCK); C.put(cx, ytop + 11, cz, B.FENCE); C.put(cx, ytop + 12, cz, B.LANTERN);
    C.put(cx, ytop + 9, cz, B.LANTERN_HANG);
  },
};

// The rim of a landmark's top: a parapet with a gap where the route comes up.
function topRim(C, L, id) {
  const { cx, cz, R, ytop, entry } = L;
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    if (Math.abs(dx) !== R && Math.abs(dz) !== R) continue;
    const x = cx + dx, z = cz + dz;
    if (Math.abs(x - entry.x) + Math.abs(z - entry.z) <= 2) continue;
    const corner = Math.abs(dx) === R && Math.abs(dz) === R;
    const b = id(x, ytop + 1, z, corner, (dx + dz) & 1);
    if (b) C.put(x, ytop + 1, z, b);
  }
}

// ---------------- Crumbling Keep
const STONE_MIX = (x, y, z) => { const v = hash(x, y, z); return v < 0.16 ? B.BRICKS_MOSSY : v < 0.28 ? B.CRACKED_BRICKS : v < 0.34 ? B.MOSSY_COBBLE : B.BRICKS; };
const castle = {
  seed: 9202, ystart: 15, fail: [B.TURF, B.MOSS, B.GRAVEL, B.LOAM, B.WATER], accent: '#c8d4e4', rgb: [200, 212, 228], atmosphere: 'mistyMorning',
  stages: ['Outer Walls', 'Broken Bridges', 'The Keep'], ladderWall: B.BRICKS, climb: 'vine',
  terrain(C) {
    const { SX, SZ, L } = C;
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
      let g = 5 + Math.round(n2(x, z, 20) * 4 + n2(x, z, 7, 3) * 1.5);
      const dl = Math.max(Math.abs(x - L.cx), Math.abs(z - L.cz));
      if (dl >= L.D + 5 && dl <= L.D + 7) g = 3;          // the moat
      C.setG(x, z, g);
    }
    C.ground((x, y, z, g) => {
      const dl = Math.max(Math.abs(x - C.L.cx), Math.abs(z - C.L.cz));
      if (dl >= C.L.D + 5 && dl <= C.L.D + 7) return y === g ? B.GRAVEL : B.STONE;
      if (y < g - 2) return B.STONE;
      if (y < g) return B.LOAM;
      const d = C.D(x, z);
      if (d > 6 && d < 8) return hash(x, 5, z) < 0.5 ? B.MOSSY_COBBLE : B.GRAVEL;
      return hash(x, 9, z) < 0.06 ? B.MOSS : B.TURF;
    });
    // Moat water.
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) { const dl = Math.max(Math.abs(x - L.cx), Math.abs(z - L.cz)); if (dl >= L.D + 5 && dl <= L.D + 7) { C.put(x, 4, z, B.WATER); C.put(x, 5, z, B.WATER); C.setG(x, z, 5); } }
    // Curtain walls round the edge of the map with towers.
    for (let i = 0; i < SX; i++) for (const [x, z] of [[i, 1], [i, SZ - 2], [1, i], [SX - 2, i]]) {
      const g = C.G(x, z), top = g + 12 + (hash(x, 1, z) < 0.15 ? -3 - Math.floor(hash(z, 1, x) * 4) : 0);
      for (let y = g + 1; y <= top; y++) C.put(x, y, z, STONE_MIX(x, y, z));
      if (i % 2 === 0) C.put(x, top + 1, z, B.BRICKS);
    }
    for (const [x, z] of [[2, 2], [SX - 3, 2], [2, SZ - 3], [SX - 3, SZ - 3], [64, 2], [2, 64], [SX - 3, 64], [64, SZ - 3]]) {
      const g = C.gmin(x - 3, z - 3, x + 3, z + 3);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) <= 3.3) for (let y = g + 1; y <= g + 18; y++) if (Math.hypot(dx, dz) > 2.2 || y >= g + 17) C.put(x + dx, y, z + dz, STONE_MIX(x + dx, y, z + dz));
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) <= 3.3 && Math.hypot(dx, dz) > 2.2 && (dx + dz) % 2 === 0) C.put(x + dx, g + 19, z + dz, B.BRICKS);
    }
    // Ruined houses (walls only), broken columns, rubble, dead trees.
    scatter(C, 16, 10, 4, (x, z) => {
      const g = C.gmin(x - 3, z - 3, x + 3, z + 3);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (Math.abs(dx) !== 3 && Math.abs(dz) !== 3) { C.put(x + dx, g, z + dz, B.MOSSY_COBBLE); continue; }
        const hgt = 1 + Math.floor(n2(x + dx, z + dz, 3, 5) * 6);
        for (let y = 1; y <= hgt; y++) C.put(x + dx, g + y, z + dz, STONE_MIX(x + dx, g + y, z + dz));
      }
      C.put(x, g + 1, z, B.RUBBLE);
    });
    scatter(C, 26, 7, 1, (x, z) => { const g = C.G(x, z); const hgt = 2 + Math.floor(C.r() * 4); for (let y = 1; y <= hgt; y++) C.put(x, g + y, z, B.PILLAR); C.put(x, g + hgt + 1, z, C.r() < 0.5 ? B.BROKEN_PILLAR : B.CHISELED_STONE); });
    scatter(C, 30, 6, 0, (x, z) => { C.put(x, C.G(x, z) + 1, z, C.pick([B.RUBBLE, B.RUBBLE, B.FALLEN_COLUMN, B.MOSSY_COBBLE])); });
    scatter(C, 22, 8, 2, (x, z) => (C.r() < 0.5 ? oak(C, x, z, 5, B.LOG_DARK, B.LEAF) : pine(C, x, z, 6 + Math.floor(C.r() * 3))));
    plants(C, B.TURF, [B.TALL_GRASS, B.TALL_GRASS, B.FERN, B.FLOWER_YELLOW, B.MUSHROOM], 0.1);
  },
  dress(C, st) {
    const { P, Pd, f0, f1, l0, l1, lat, g, xz } = frame(C, st);
    const y = st.y;
    switch (st.role) {
      case 'beam': {
        // A stone beam left of a fallen bridge, held up by an arch.
        for (let f = f0; f <= f1; f++) { P(f, l0, y, B.STONE_TILES); P(f, l0, y - 1, STONE_MIX(f, y, l0)); }
        for (const f of [f0, f1]) { const [x, z] = xz(f, l0); C.down(x, y - 2, z, (yy) => STONE_MIX(x, yy, z)); }
        break;
      }
      case 'post': {
        const [x, z] = [st.x0, st.z0];
        C.put(x, y, z, B.CHISELED_STONE);
        C.down(x, y - 1, z, B.PILLAR, true);
        break;
      }
      case 'stub': C.down(st.x0, y, st.z0, (yy) => (yy === y ? B.STONE_TILES : STONE_MIX(st.x0, yy, st.z0)), true); break;
      case 'wall': {
        // A broken wall: jagged top, mossy.
        for (const [x, z] of cellsOf(st)) { const top = y - (hash(x, 4, z) < 0.3 ? 1 : 0); C.down(x, top, z, (yy) => STONE_MIX(x, yy, z)); }
        break;
      }
      case 'under': {
        // A low ruined wall under the column tops.
        for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); const top = y - Math.floor(hash(x, 2, z) * 3); C.down(x, top, z, (yy) => STONE_MIX(x, yy, z)); }
        break;
      }
      case 'ledge': case 'ledgecp': {
        for (const [x, z] of st.cells) { C.put(x, y, z, st.role === 'ledgecp' ? B.STONE_TILES : B.SMOOTH_STONE); C.put(x, y - 1, z, B.STAIRS_STONE + FACE[(st.out + 2) % 4]); }
        break;
      }
      default: {
        // Wall walk: a thick wall to the ground with merlons on both sides,
        // arrow slits and ivy. Every third one a wide pillar with a cap.
        const pillar = st.role === 'hop' && st.k % 3 === 1 && !st.behind;
        if (pillar) {
          capPillar(C, st, { cap: () => B.STONE_TILES, under: () => B.CHISELED_STONE, stem: () => B.PILLAR });
          break;
        }
        for (let f = f0; f <= f1; f++) {
          for (let l = l0; l <= l1; l++) { P(f, l, y, B.STONE_TILES); const [x, z] = xz(f, l); C.down(x, y - 1, z, (yy) => STONE_MIX(x, yy, z)); }
          for (const l of [l0 - 1, l1 + 1]) {
            const gg = g(f, l);
            for (let yy = gg + 1; yy <= y; yy++) P(f, l, yy, (yy - gg) % 6 === 3 && (f % 3 === 0) ? B.IRON_BARS : STONE_MIX(f, yy, l));
            if ((f & 1) === 0 && f > f0 && f < f1 && !st.neo && st.role !== 'turn' && st.role !== 'start') P(f, l, y + 1, B.BRICKS);
            if (hash(f, 3, l) < 0.35) for (let yy = y - 1; yy > y - 5; yy--) Pd(f, l + (l < l0 ? -1 : 1), yy, B.VINE);
          }
        }
        if (st.role === 'turn' || st.role === 'cp') for (const l of [l0 - 1, l1 + 1]) Pd((f0 + f1) >> 1, l + (l < l0 ? -1 : 1), y - 2, B.BANNER_RED + lat(l < l0 ? -1 : 1));
      }
    }
  },
  landmark(C, L) {
    const { cx, cz, R, ytop } = L;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === R || Math.abs(dz) === R, corner = Math.abs(dx) === R && Math.abs(dz) === R;
      const g = C.G(x, z);
      for (let y = g + 1; y <= ytop; y++) {
        if (!edge && y < ytop - 1) continue;
        let b = y === ytop ? B.STONE_TILES : corner ? B.CHISELED_STONE : STONE_MIX(x, y, z);
        if (!corner && edge && (y - g) % 6 === 3 && (dx === 0 || dz === 0)) b = B.WINDOW_LEADED;
        C.put(x, y, z, b);
      }
    }
    topRim(C, L, (x, y, z, corner, odd) => (corner || odd ? B.BRICKS : 0));
    // Flag pole and banners.
    for (let y = 1; y <= 7; y++) C.put(cx - 2, ytop + y, cz - 2, B.FENCE_DARK);
    for (let y = 5; y <= 7; y++) for (let k = 1; k <= 3; k++) C.put(cx - 2 + k, ytop + y, cz - 2, B.FLUFF + 0);
    C.soft(cx, ytop - 2, cz - R - 1, B.BANNER_RED + 3); C.soft(cx, ytop - 2, cz + R + 1, B.BANNER_RED + 2);
    C.soft(cx - R - 1, ytop - 2, cz, B.BANNER_RED + 1); C.soft(cx + R + 1, ytop - 2, cz, B.BANNER_RED + 0);
  },
};

// ---------------- Waterfall Isles
const ISLE_ROCK = (x, y, z) => { const v = hash(x, y, z), s = (y + Math.floor(n2(x, z, 6) * 3)) % 5; return v < 0.18 ? B.MOSSY_COBBLE : s === 0 ? B.LIMESTONE : v < 0.3 ? B.OVERGROWN_STONE : B.STONE; };
const isles = {
  seed: 9303, ystart: 16, accent: '#4ad8e0', rgb: [74, 216, 224], atmosphere: 'tropical',
  stages: ['Lagoon Hops', 'The Falls', 'Spire of Mist'], ladderWall: B.MOSSY_COBBLE, climb: 'vine',
  fail: [B.WATER, B.SAND, B.GRAVEL],
  terrain(C) {
    const { SX, SZ } = C;
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) C.setG(x, z, 6);
    C.ground((x, y, z) => (y === 6 || y === 5 ? B.WATER : y >= 3 ? (hash(x, y, z) < 0.15 ? B.GRAVEL : B.SAND) : B.STONE));
    // Big islands with beaches, cliffs, palms and falls (background).
    scatter(C, 9, 10, 7, (x, z) => {
      const rad = 5 + Math.floor(C.r() * 4), hgt = 6 + Math.floor(C.r() * 12);
      for (let dz = -rad - 2; dz <= rad + 2; dz++) for (let dx = -rad - 2; dx <= rad + 2; dx++) {
        const X = x + dx, Z = z + dz, d = Math.hypot(dx, dz) + (n2(X, Z, 4, 9) - 0.5) * 3;
        if (d > rad + 2 || C.D(X, Z) < 4) continue;
        const top = d > rad ? 6 : d > rad - 1.5 ? 7 : 7 + Math.round(hgt * Math.min(1, (rad - d) / 2.5));
        for (let y = 3; y <= top; y++) C.put(X, y, Z, d > rad - 1.5 ? B.SAND : y === top ? B.TURF : y > top - 2 ? B.LOAM : ISLE_ROCK(X, y, Z));
        C.setG(X, Z, top);
      }
      for (let k = 0; k < 3; k++) { const a = C.r() * 6.28, rr = rad * 0.5; palm(C, Math.round(x + Math.cos(a) * rr), Math.round(z + Math.sin(a) * rr), 5 + Math.floor(C.r() * 3)); }
      if (hgt > 10) { const a = C.r() * 6.28; waterfall(C, Math.round(x + Math.cos(a) * (rad - 2)), 6 + hgt, Math.round(z + Math.sin(a) * (rad - 2))); }
    });
    // Little sandbars and rocks.
    scatter(C, 30, 5, 1, (x, z) => { const t = C.r() < 0.5; C.put(x, 6, z, t ? B.SAND : B.MOSSY_COBBLE); if (!t) C.put(x, 7, z, B.STONE); });
    for (let z = 1; z < SZ - 1; z++) for (let x = 1; x < SX - 1; x++) if (C.get(x, 6, z) === B.WATER && !C.get(x, 7, z) && hash(x, 13, z) < 0.012 && C.free(x, z)) C.put(x, 7, z, B.LILY_PAD);
    plants(C, B.TURF, [B.TALL_GRASS, B.FERN, B.FLOWER_RED, B.FLOWER_YELLOW, B.TALL_GRASS], 0.14);
  },
  dress(C, st) {
    const { P, Pd, f0, f1, l0, l1, xz } = frame(C, st);
    const y = st.y;
    const grass = (x, z) => { if (hash(x, y, z) < 0.18) C.soft(x, y + 1, z, hash(z, y, x) < 0.3 ? B.FLOWER_RED : hash(z, x, 2) < 0.5 ? B.FLOWER_YELLOW : B.TALL_GRASS); };
    switch (st.role) {
      case 'beam': plankBridge(C, st, { plank: B.BAMBOO_PLANKS, alt: B.PLANKS, post: B.JUNGLE_LOG, rail: B.FENCE_BAMBOO }); break;
      case 'post': {
        C.put(st.x0, y, st.z0, B.JUNGLE_LOG);
        C.down(st.x0, y - 1, st.z0, B.JUNGLE_LOG, true);
        break;
      }
      case 'stub': C.down(st.x0, y, st.z0, (yy) => (yy === y ? B.TURF : ISLE_ROCK(st.x0, yy, st.z0)), true); break;
      case 'wall': for (const [x, z] of cellsOf(st)) C.down(x, y, z, (yy) => (yy === y ? B.MOSSY_COBBLE : ISLE_ROCK(x, yy, z))); break;
      case 'under': rock(C, st, { top: () => B.MOSSY_COBBLE, sub: ISLE_ROCK, body: ISLE_ROCK, flare: 1 }); break;
      case 'run': {
        // The deck of a wrecked ship stuck on the rocks.
        for (let f = f0; f <= f1; f++) for (let l = l0 - 1; l <= l1 + 1; l++) {
          const side = l < l0 || l > l1;
          P(f, l, y, side ? B.STAIRS_DARK + frame(C, st).lat(l < l0 ? 1 : -1) : (l + f) % 2 ? B.PLANKS : B.WEATHERED_PLANKS);
          for (let yy = y - 1; yy > 3; yy--) { const inset = Math.max(0, Math.floor((y - 1 - yy) / 2)); if ((l - l0 + 1) < inset || (l1 + 1 - l) < inset) continue; P(f, l, yy, (yy % 2) ? B.PLANKS_DARK : B.LOG_DARK); }
        }
        // Mast on the outer side with a sail.
        const lm = l1 + 2, fm = (f0 + f1) >> 1;
        for (let yy = 5; yy <= y + 9; yy++) P(fm, lm, yy, B.LOG_DARK);
        for (let yy = y + 3; yy <= y + 8; yy++) for (let f = fm - 2; f <= fm + 2; f++) Pd(f, lm + 1, yy, B.FLUFF + 7);
        Pd(fm, lm, y + 10, B.BANNER_BLACK + frame(C, st).lat(1));
        break;
      }
      case 'ledge': case 'ledgecp':
        for (const [x, z] of st.cells) { C.put(x, y, z, B.TURF); C.put(x, y - 1, z, B.LOAM); C.put(x, y - 2, z, ISLE_ROCK(x, y, z)); grass(x, z); if (hash(x, 5, z) < 0.4) C.soft(x + DIRS[st.out][0], y - 1, z + DIRS[st.out][1], B.VINE); }
        break;
      default: {
        // Falls first (the rock skirt then leaves room for the water).
        if (st.k % 4 === 2 && st.role === 'hop' && l1 - l0 >= 2) { const [x, z] = xz((f0 + f1) >> 1, l1 + 1); waterfall(C, x, y, z); }
        rock(C, st, { top: () => B.TURF, sub: () => B.LOAM, body: ISLE_ROCK, flare: st.role === 'turn' || st.role === 'start' ? 2 : 1, soil: 2, sides: st.role !== 'turn' && st.role !== 'start' });
        for (const [x, z] of cellsOf(st)) grass(x, z);
        // Vines down the sides.
        for (let f = f0; f <= f1; f++) for (const l of [l0 - 1, l1 + 1]) if (hash(f, 6, l) < 0.4) for (let yy = y - 1; yy > y - 4 - Math.floor(hash(l, 6, f) * 4); yy--) { const [x, z] = xz(f, l); C.soft(x, yy, z, B.VINE); }
        if ((st.role === 'turn' || st.role === 'start') && st.turnTo != null) {
          // A palm on the corner away from the route.
          const back = st.h === 0 || st.h === 1 ? f0 : f1, side = DIRS[st.turnTo];
          const lsign = (frame(C, st).fx ? side[1] : side[0]) > 0 ? l0 : l1;
          const [x, z] = xz(back, lsign);
          palm(C, x, z, 5, y);
        }
      }
    }
  },
  landmark(C, L) {
    const { cx, cz, R, D, ytop, h0 } = L;
    // A sea spire: rock up to a grassy top, a wider foot in the water.
    for (let dz = -R - 3; dz <= R + 3; dz++) for (let dx = -R - 3; dx <= R + 3; dx++) {
      const x = cx + dx, z = cz + dz, ring = Math.max(Math.abs(dx), Math.abs(dz));
      const top = ring <= R ? ytop : 7 + Math.floor(hash(x, 3, z) * 5) - (ring - R) * 2;
      for (let y = 3; y <= top; y++) if (ring <= R || !C.get(x, y, z)) C.put(x, y, z, ring <= R && y === ytop ? B.TURF : ring <= R && y === ytop - 1 ? B.LOAM : ISLE_ROCK(x, y, z));
    }
    // A spring on top spilling over a lip into a fall on the first face,
    // between the ledges and outside their path.
    const F = DIRS[h0], Lt = DIRS[(h0 + 1) % 4];
    const p = { x: cx - D * F[0] - D * Lt[0] + 3 * F[0], z: cz - D * F[1] - D * Lt[1] + 3 * F[1] };
    for (let t = -1; t <= 2; t++) { const x = p.x - Lt[0] * t, z = p.z - Lt[1] * t; C.put(x, ytop, z, ISLE_ROCK(x, ytop, z)); C.deco(x, ytop + 1, z, B.WATER); C.put(x - F[0], ytop + 1, z - F[1], B.MOSSY_COBBLE); C.put(x + F[0], ytop + 1, z + F[1], B.MOSSY_COBBLE); }
    waterfall(C, p.x - Lt[0] * 3, ytop + 1, p.z - Lt[1] * 3);
    oak(C, cx - 2 * Lt[0] + 2 * F[0], cz - 2 * Lt[1] + 2 * F[1], 4, B.OAK_LOG, B.OAK_LEAF);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) >= 3 && hash(dx, 7, dz) < 0.3) C.soft(cx + dx, ytop + 1, cz + dz, hash(dz, 7, dx) < 0.5 ? B.FLOWER_RED : B.TALL_GRASS);
  },
};

// ---------------- Sunbaked Canyon
const STRATA = (x, y, z) => [B.SANDSTONE, B.REDSAND, B.TERRA_ORANGE, B.SANDSTONE, B.REDSAND_BRICKS, B.TERRACOTTA, B.TERRA_CREAM][Math.floor(y / 2 + n2(x, z, 13) * 2) % 7];
const canyon = {
  seed: 9404, ystart: 15, fail: [B.SAND, B.RED_SAND, B.GRAVEL, B.WATER], accent: '#ffb04a', rgb: [255, 176, 74], atmosphere: 'sunfort',
  stages: ['Dusty Ledges', 'Rope Bridges', 'Red Mesa'], ladderWall: B.PLANKS,
  terrain(C) {
    const { SX, SZ } = C;
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
      const d = C.D(x, z);
      let g = 6;
      // Canyon walls rise away from the route; a dry river bed under it.
      if (d > 9) g = Math.min(27, 6 + Math.round((d - 9) * 1.5 + n2(x, z, 9) * 7));
      if (d < 3) g = 5;
      C.setG(x, z, g);
    }
    C.ground((x, y, z, g) => (g === 5 && y === g ? (C.D(x, z) < 2 ? B.WATER : B.RED_SAND) : g <= 6 && y === g ? B.SAND : STRATA(x, y, z)));
    scatter(C, 30, 4, 0, (x, z) => { const g = C.G(x, z); if (g > 7) return false; if (C.r() < 0.5) C.put(x, g + 1, z, B.DEAD_BUSH); else for (let y = 1; y <= 2 + Math.floor(C.r() * 2); y++) C.put(x, g + y, z, B.CACTUS); });
    scatter(C, 10, 5, 2, (x, z) => { if (C.G(x, z) > 7) return false; palm(C, x, z, 6 + Math.floor(C.r() * 3)); });
    // Old mine carts and crates on the canyon floor.
    scatter(C, 12, 5, 1, (x, z) => { const g = C.G(x, z); if (g > 7) return false; C.put(x, g + 1, z, C.pick([B.CRATE, B.BARREL, B.CRATE_RED, B.HAY])); });
    plants(C, B.SAND, [B.DEAD_BUSH], 0.01);
  },
  dress(C, st) {
    const { P, Pd, f0, f1, l0, l1, xz } = frame(C, st);
    const y = st.y;
    switch (st.role) {
      case 'beam': plankBridge(C, st, { plank: B.PLANKS, alt: B.WEATHERED_PLANKS, post: B.OAK_LOG, rail: B.FENCE }); break;
      case 'post': C.put(st.x0, y, st.z0, B.OAK_LOG); C.down(st.x0, y - 1, st.z0, B.OAK_LOG, true); break;
      case 'stub': C.down(st.x0, y, st.z0, (yy) => (yy === y ? B.SMOOTH_SANDSTONE : STRATA(st.x0, yy, st.z0)), true); break;
      case 'wall': for (const [x, z] of cellsOf(st)) C.down(x, y, z, (yy) => (yy === y ? B.SMOOTH_SANDSTONE : STRATA(x, yy, z))); break;
      case 'under': rock(C, st, { top: () => B.REDSAND_TILES, sub: STRATA, body: STRATA }); break;
      case 'foot': case 'padbase': case 'run': {
        // Wooden scaffold platforms on posts.
        for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) P(f, l, y, (f + l) % 2 ? B.PLANKS : B.WEATHERED_PLANKS);
        for (const f of [f0, f1]) for (const l of [l0, l1]) { const [x, z] = xz(f, l); C.down(x, y - 1, z, B.OAK_LOG, true); }
        for (let f = f0; f <= f1; f++) { const [x, z] = xz(f, l0); C.deco(x, y - 1, z, B.FENCE); const [x2, z2] = xz(f, l1); C.deco(x2, y - 1, z2, B.FENCE); }
        break;
      }
      case 'ledge': case 'ledgecp':
        // Scaffold decks: a beam under each, posts to the ground under the first lap only.
        for (const [x, z] of st.cells) {
          C.put(x, y, z, (x + z) % 2 ? B.PLANKS : B.WEATHERED_PLANKS);
          C.put(x, y - 1, z, B.OAK_LOG);
          if (!st.lap && (x + z) % 2 === 0) C.down(x, y - 2, z, B.FENCE, true);
        }
        break;
      default: {
        rock(C, st, { top: (x, yy, z) => (hash(x, 1, z) < 0.3 ? B.REDSAND_TILES : B.SMOOTH_SANDSTONE), sub: STRATA, body: STRATA, flare: st.role === 'turn' || st.role === 'start' ? 2 : 1, sides: st.role !== 'turn' && st.role !== 'start' });
        if (st.role === 'cp' || st.role === 'turn') { const [x, z] = xz(f0, l0 - 1); C.soft(x, y, z, B.CACTUS); C.soft(x, y + 1, z, B.CACTUS); }
        for (let f = f0; f <= f1; f++) for (const l of [l0 - 1, l1 + 1]) if (hash(f, 4, l) < 0.15) Pd(f, l, y - 1, B.DEAD_BUSH);
      }
    }
  },
  landmark(C, L) {
    const { cx, cz, R, ytop } = L;
    for (let dz = -R - 2; dz <= R + 2; dz++) for (let dx = -R - 2; dx <= R + 2; dx++) {
      const x = cx + dx, z = cz + dz, ring = Math.max(Math.abs(dx), Math.abs(dz));
      const top = ring <= R ? ytop : ring === R + 1 ? 8 + Math.floor(hash(x, 1, z) * 4) : 6 + Math.floor(hash(x, 2, z) * 3);
      if (ring > R && C.get(x, top, z)) continue;
      for (let y = C.G(x, z) + 1; y <= top; y++) if (ring <= R || !C.get(x, y, z)) C.put(x, y, z, y === top && ring <= R ? B.REDSAND_TILES : STRATA(x, y, z));
    }
    // A water tower on top.
    const tx = cx - 2, tz = cz + 2;
    for (const [dx, dz] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) for (let y = 1; y <= 4; y++) C.put(tx + dx, ytop + y, tz + dz, B.FENCE);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let y = 5; y <= 7; y++) C.put(tx + dx, ytop + y, tz + dz, y === 7 ? B.STAIRS_DARK + (dx > 0 ? 1 : 0) : B.BARREL_DARK);
    topRim(C, L, (x, y, z, corner) => (corner ? B.OAK_LOG : 0));
  },
};

// ---------------- Elderwood Climb
const BARK = (x, y, z) => (hash(x, y, z) < 0.25 ? B.WALNUT_LOG : B.OAK_LOG);
const grove = {
  seed: 9505, ystart: 15, fail: [B.TURF, B.PODZOL, B.MOSS, B.LOAM, B.WATER], accent: '#7cd64a', rgb: [124, 214, 74], atmosphere: 'jungleHaze',
  stages: ['Mushroom Hollow', 'Fallen Giants', 'The Elder Tree'], ladderWall: B.OAK_LOG, climb: 'vine',
  terrain(C) {
    const { SX, SZ } = C;
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) C.setG(x, z, 5 + Math.round(n2(x, z, 16) * 4));
    C.ground((x, y, z, g) => (y < g - 2 ? B.STONE : y < g ? B.LOAM : n2(x, z, 6, 4) > 0.62 ? B.PODZOL : hash(x, 8, z) < 0.08 ? B.MOSS : B.TURF));
    // A stream winding through the woods.
    for (let x = 0; x < SX; x++) { const zc = 70 + Math.round(Math.sin(x / 13) * 9); for (let dz = -1; dz <= 1; dz++) { const z = zc + dz; if (C.D(x, z) < 3) continue; const g = C.G(x, z); C.put(x, g, z, B.WATER); C.put(x, g - 1, z, B.GRAVEL); } }
    // Big trees, bushes, logs, boulders, mushrooms.
    scatter(C, 34, 8, 3, (x, z) => {
      const g = C.G(x, z), big = C.r() < 0.4, hgt = big ? 9 + Math.floor(C.r() * 5) : 5 + Math.floor(C.r() * 3);
      const log = C.r() < 0.3 ? B.LOG : B.OAK_LOG, leaf = log === B.LOG ? B.LEAF : C.r() < 0.3 ? B.WALNUT_LEAF : B.OAK_LEAF;
      for (let y = 1; y <= hgt; y++) { C.put(x, g + y, z, log); if (big) C.put(x + 1, g + y, z, log); }
      blob(C, x + 0.5, g + hgt, z + 0.5, big ? 4 : 2.6, big ? 3 : 2.2, big ? 4 : 2.6, leaf);
    });
    scatter(C, 40, 6, 1, (x, z) => blob(C, x, C.G(x, z) + 1, z, 1.6, 1.2, 1.6, C.r() < 0.5 ? B.OAK_LEAF : B.JUNGLE_LEAF));
    scatter(C, 12, 6, 1, (x, z) => { const g = C.G(x, z); blob(C, x, g + 1, z, 1.8, 1.4, 1.5, (X, Y, Z) => (hash(X, Y, Z) < 0.4 ? B.MOSSY_COBBLE : B.STONE)); });
    scatter(C, 14, 5, 2, (x, z) => { const g = C.G(x, z); const hgt = 3 + Math.floor(C.r() * 3); for (let y = 1; y <= hgt; y++) C.put(x, g + y, z, B.MUSH_STEM); blob(C, x, g + hgt + 0.5, z, 2.2, 1, 2.2, C.r() < 0.5 ? B.CAP_RED : B.CAP_BROWN); });
    plants(C, B.TURF, [B.FERN, B.FERN, B.TALL_GRASS, B.FLOWER_RED, B.MUSHROOM, B.FLOWER_YELLOW], 0.16);
    plants(C, B.PODZOL, [B.FERN, B.MUSHROOM], 0.12);
  },
  dress(C, st) {
    const { P, Pd, f0, f1, l0, l1, xz } = frame(C, st);
    const y = st.y, k = st.k;
    switch (st.role) {
      case 'beam': {
        // A fallen log bridge.
        for (let f = f0; f <= f1; f++) { P(f, l0, y, BARK(f, y, l0)); if (hash(f, 2, l0) < 0.4) Pd(f, l0, y + 1, B.FERN); }
        for (const f of [f0, f1]) { const [x, z] = xz(f, l0); C.down(x, y - 1, z, B.OAK_LOG, true); }
        break;
      }
      case 'post': { C.put(st.x0, y, st.z0, B.CAP_RED); C.down(st.x0, y - 1, st.z0, B.MUSH_STEM, true); break; }
      case 'stub': C.down(st.x0, y, st.z0, B.OAK_LOG, true); break;
      case 'wall': {
        for (const [x, z] of cellsOf(st)) C.down(x, y, z, (yy) => BARK(x, yy, z));
        const [x, z] = [(st.x0 + st.x1) >> 1, (st.z0 + st.z1) >> 1];
        blob(C, x, y + 4, z, 3, 2, 3, B.OAK_LEAF);
        break;
      }
      case 'under': for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); C.down(x, y, z, (yy) => (yy === y ? B.MOSS : B.OAK_LOG)); } break;
      case 'ledge': case 'ledgecp': {
        // Branches out of the trunk with a plank deck and a twig rail.
        const o = DIRS[st.out];
        for (const [x, z] of st.cells) { C.put(x, y, z, st.role === 'ledgecp' ? B.WALNUT_PLANKS : (x + z) % 2 ? B.WALNUT_PLANKS : B.PLANKS); C.put(x, y - 1, z, BARK(x, y, z)); }
        for (const [x, z] of st.cells) { const X = x + o[0], Z = z + o[1]; if (!st.cells.some(([a, b]) => a === X && b === Z)) { C.soft(X, y, Z, B.OAK_LEAF); if (hash(X, y, Z) < 0.5) C.soft(X, y - 1, Z, B.OAK_LEAF); } }
        break;
      }
      default: {
        const kind = st.role === 'turn' || st.role === 'start' || st.role === 'cp' ? 'stump' : st.role === 'tall' || st.role === 'high' ? 'tree' : ['cap', 'stump', 'cap', 'canopy'][k % 4];
        if (kind === 'cap') {
          const red = (k >> 1) % 2 === 0;
          capPillar(C, st, { cap: (f, l) => (red && hash(f, 9, l) < 0.2 ? B.QUARTZ : red ? B.CAP_RED : B.CAP_BROWN), rim: () => (red ? B.CAP_RED : B.CAP_BROWN), stem: () => B.MUSH_STEM, thin: true });
        } else if (kind === 'stump') {
          for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); C.down(x, y, z, (yy) => (yy === y ? B.OAK_LOG : BARK(x, yy, z))); }
          for (let f = f0; f <= f1; f++) for (const l of [l0 - 1, l1 + 1]) { const [x, z] = xz(f, l); if (hash(x, 1, z) < 0.5) for (let yy = C.G(x, z) + 1; yy <= C.G(x, z) + 2; yy++) C.put(x, yy, z, B.OAK_LOG); if (hash(x, 3, z) < 0.4) C.soft(x, y - 1, z, B.MOSS); }
        } else {
          // A tree whose flat canopy top is the landing.
          for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); C.put(x, y, z, B.OAK_LEAF); C.put(x, y - 1, z, B.OAK_LEAF); }
          const [x, z] = xz((f0 + f1) >> 1, (l0 + l1) >> 1);
          C.down(x, y - 2, z, B.OAK_LOG);
          blob(C, x + 0.5, y - 2, z + 0.5, (l1 - l0) / 2 + 2, 2, (f1 - f0) / 2 + 2, B.OAK_LEAF);
        }
      }
    }
  },
  landmark(C, L) {
    const { cx, cz, R, ytop } = L;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx, z = cz + dz, d = Math.hypot(dx, dz);
      const g = C.G(x, z);
      if (d > R + 0.9) continue;
      for (let y = g + 1; y <= ytop; y++) { if (d < R - 1.5 && y < ytop - 1) continue; C.put(x, y, z, y === ytop ? (d < 2.5 ? B.WALNUT_PLANKS : B.PLANKS) : BARK(x, y, z)); }
    }
    // Roots spreading out at the foot.
    for (let a = 0; a < 8; a++) { const ang = a * Math.PI / 4 + 0.3, len = 5 + (a % 3); for (let t = R; t < R + len; t++) { const x = Math.round(cx + Math.cos(ang) * t), z = Math.round(cz + Math.sin(ang) * t); const g = C.G(x, z); C.put(x, g + 1, z, B.OAK_LOG); if (t < R + 2) C.put(x, g + 2, z, B.OAK_LOG); } }
    // The crown: a big canopy round and above the top.
    for (let y = ytop - 2; y <= ytop + 9; y++) for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) {
      const d = Math.hypot(dx, dz), x = cx + dx, z = cz + dz;
      const inner = y <= ytop + 4 ? 9 : 0, outer = y <= ytop + 4 ? 12 - Math.abs(y - ytop - 1) * 0.6 : 11 - (y - ytop - 4) * 1.5;
      if (d >= inner && d <= outer && hash(x, y, z) < 0.82) C.soft(x, y, z, hash(z, y, x) < 0.15 ? B.WALNUT_LEAF : B.OAK_LEAF);
    }
    for (let a = 0; a < 6; a++) { const ang = a * Math.PI / 3; for (let t = 4; t < 9; t++) C.put(Math.round(cx + Math.cos(ang) * t), ytop + 4 + Math.floor(t / 3), Math.round(cz + Math.sin(ang) * t), B.OAK_LOG); }
    topRim(C, L, (x, y, z, corner, odd) => (odd ? B.FENCE : 0));
  },
};

// ---------------- Candy Peaks
const FROST = [B.FLUFF_WHITE, B.FLUFF_PINK, B.FLUFF_LIGHT_BLUE, B.FLUFF_YELLOW, B.FLUFF_LIME];
const SPRINKLE = [B.CONCRETE_RED, B.CONCRETE_YELLOW, B.CONCRETE_LIGHT_BLUE, B.CONCRETE_LIME, B.CONCRETE_MAGENTA];
const candy = {
  seed: 9606, ystart: 14, fail: [B.POWDER_LIME, B.POWDER_PINK], accent: '#ff7ad9', rgb: [255, 122, 217], atmosphere: 'sunrise',
  stages: ['Cupcake Lane', 'Lollipop Woods', 'The Great Cake'], ladderWall: B.CONCRETE_BROWN,
  terrain(C) {
    const { SX, SZ } = C;
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) C.setG(x, z, 5 + Math.round(n2(x, z, 14) * 2));
    C.ground((x, y, z, g) => (y < g ? B.TERRA_BROWN : n2(x, z, 9, 2) > 0.66 ? B.POWDER_PINK : B.POWDER_LIME));
    // A chocolate river.
    for (let z = 0; z < SZ; z++) { const xc = 64 + Math.round(Math.sin(z / 11) * 10); for (let dx = -2; dx <= 2; dx++) { const x = xc + dx; if (C.D(x, z) < 3) continue; C.put(x, C.G(x, z), z, B.CONCRETE_BROWN); C.put(x, C.G(x, z) - 1, z, B.TERRA_BROWN); } }
    // Gumdrops, candy canes, lollipop trees and cotton candy clouds.
    scatter(C, 30, 6, 2, (x, z) => { const g = C.G(x, z), c = C.pick([B.GLASS_RED, B.GLASS_LIME, B.GLASS_YELLOW, B.GLASS_PURPLE, B.GLASS_ORANGE]); blob(C, x, g + 0.5, z, 2.2, 2.4, 2.2, c); });
    scatter(C, 26, 6, 1, (x, z) => { const g = C.G(x, z), hgt = 4 + Math.floor(C.r() * 4); for (let y = 1; y <= hgt; y++) C.put(x, g + y, z, y % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE); C.put(x + 1, g + hgt, z, B.CONCRETE_RED); C.put(x + 1, g + hgt - 1, z, B.CONCRETE_WHITE); });
    scatter(C, 22, 7, 3, (x, z) => {
      const g = C.G(x, z), hgt = 6 + Math.floor(C.r() * 5), c = C.pick([B.CONCRETE_PINK, B.CONCRETE_LIGHT_BLUE, B.CONCRETE_YELLOW, B.CONCRETE_LIME]);
      for (let y = 1; y <= hgt; y++) C.put(x, g + y, z, B.CONCRETE_WHITE);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) C.put(x + dx, g + hgt + 2 + dy, z, (Math.abs(dx) + Math.abs(dy)) % 2 ? c : B.CONCRETE_WHITE);
    });
    for (let k = 0; k < 18; k++) { const x = Math.floor(C.r() * SX), z = Math.floor(C.r() * SZ), y = 44 + Math.floor(C.r() * 10); blob(C, x, y, z, 4 + C.r() * 4, 1.6, 2.5 + C.r() * 2, C.r() < 0.5 ? B.FLUFF_PINK : B.FLUFF_LIGHT_BLUE); }
  },
  dress(C, st) {
    const { P, Pd, f0, f1, l0, l1, xz } = frame(C, st);
    const y = st.y, k = st.k;
    switch (st.role) {
      case 'beam': {
        // A candy cane bar.
        for (let f = f0; f <= f1; f++) P(f, l0, y, (f % 2) ? B.CONCRETE_RED : B.CONCRETE_WHITE);
        for (const f of [f0, f1]) { const [x, z] = xz(f, l0); C.down(x, y - 1, z, (yy) => (yy % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE), true); }
        break;
      }
      case 'post': C.down(st.x0, y, st.z0, (yy) => (yy === y ? B.CONCRETE_RED : yy % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE), true); break;
      case 'stub': C.down(st.x0, y, st.z0, (yy) => (yy === y ? B.FLUFF_WHITE : B.TERRA_PINK), true); break;
      case 'wall': for (const [x, z] of cellsOf(st)) C.down(x, y, z, (yy) => (yy === y ? B.CONCRETE_BROWN : yy % 3 === 0 ? B.TERRA_BROWN : B.CONCRETE_BROWN)); break;
      case 'under': for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); C.down(x, y, z, (yy) => (yy === y ? B.FLUFF_WHITE : B.CONCRETE_BROWN)); } break;
      case 'ledge': case 'ledgecp': {
        const fr = FROST[(st.lap * 2 + (st.corner ? 1 : 0)) % FROST.length];
        for (const [x, z] of st.cells) { C.put(x, y, z, fr); C.put(x, y - 1, z, fr); if (hash(x, 2, z) < 0.6) C.deco(x + DIRS[st.out][0], y - 1 - Math.floor(hash(z, 2, x) * 2), z + DIRS[st.out][1], fr); }
        break;
      }
      default: {
        const kind = st.role === 'run' ? 'bar' : st.role === 'tall' || st.role === 'high' || st.role === 'turn' || st.role === 'start' ? 'cupcake' : ['cupcake', 'lolly', 'cupcake', 'bar'][k % 4];
        if (kind === 'cupcake') {
          const fr = FROST[k % FROST.length], wrap = [B.TERRA_PINK, B.TERRA_LIGHT_BLUE, B.TERRA_YELLOW, B.TERRA_PURPLE][k % 4];
          for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); C.put(x, y, z, hash(x, y, z) < 0.12 ? SPRINKLE[Math.floor(hash(z, y, x) * 5)] : fr); C.put(x, y - 1, z, fr); }
          for (let f = f0 - 1; f <= f1 + 1; f++) for (let l = l0 - 1; l <= l1 + 1; l++) {
            if (f >= f0 && f <= f1 && l >= l0 && l <= l1) continue;
            P(f, l, y - 1, fr);
            const [x, z] = xz(f, l);
            if (hash(x, 4, z) < 0.5) C.deco(x, y - 2, z, fr);
            for (let yy = y - 2 - (hash(x, 4, z) < 0.5 ? 1 : 0); yy > C.G(x, z); yy--) C.put(x, yy, z, (f + l) % 2 ? wrap : B.TERRA_WHITE);
          }
          for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); C.down(x, y - 2, z, B.TERRA_BROWN); }
        } else if (kind === 'lolly') {
          const c = [B.CONCRETE_PINK, B.CONCRETE_LIGHT_BLUE, B.CONCRETE_LIME, B.CONCRETE_PURPLE][(k >> 2) % 4];
          capPillar(C, st, { cap: (f, l) => ((f + l) % 2 ? c : B.CONCRETE_WHITE), rim: (f, l) => ((f + l) % 2 ? B.CONCRETE_WHITE : c), stem: () => B.CONCRETE_WHITE, thin: true });
        } else {
          // A chocolate bar standing on end, segments marked.
          for (let f = f0; f <= f1; f++) for (let l = l0; l <= l1; l++) { const [x, z] = xz(f, l); C.down(x, y, z, (yy) => (yy === y ? ((f - f0) % 2 ? B.CONCRETE_BROWN : B.TERRA_BROWN) : (yy % 4 === 0 ? B.TERRA_BROWN : B.CONCRETE_BROWN))); }
          for (let f = f0; f <= f1; f++) for (const l of [l0 - 1, l1 + 1]) { const [x, z] = xz(f, l); for (let yy = C.G(x, z) + 1; yy <= y - 3; yy++) if (yy % 5 === 0) C.put(x, yy, z, B.CONCRETE_WHITE); }
        }
      }
    }
  },
  landmark(C, L) {
    const { cx, cz, R, ytop } = L;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === R || Math.abs(dz) === R;
      const g = C.G(x, z);
      for (let y = g + 1; y <= ytop; y++) {
        if (!edge && y < ytop - 1) continue;
        const layer = Math.floor((y - g) / 6), band = (y - g) % 6 === 0;
        C.put(x, y, z, y === ytop ? (Math.max(Math.abs(dx), Math.abs(dz)) <= 1 ? B.FLUFF_WHITE : B.FLUFF_PINK) : band ? B.FLUFF_WHITE : [B.CONCRETE_PINK, B.TERRA_YELLOW, B.CONCRETE_BROWN, B.CONCRETE_LIGHT_BLUE][layer % 4]);
      }
      // Frosting drips on the outside under each cream band.
      if (edge) for (let y = g + 6; y < ytop; y += 6) if (hash(x, y, z) < 0.5) { const o = Math.abs(dx) === R ? [Math.sign(dx), 0] : [0, Math.sign(dz)]; if (Math.abs(dx) === R && Math.abs(dz) === R) continue; if (!C.get(x + o[0], y, z + o[1])) C.deco(x + o[0], y, z + o[1], B.FLUFF_WHITE); }
    }
    // Candles round the rim and a cherry.
    topRim(C, L, (x, y, z, corner, odd) => {
      if (!odd) return 0;
      C.put(x, y + 1, z, B.CONCRETE_WHITE); C.put(x, y + 2, z, B.LAMP_YELLOW);
      return B.CONCRETE_RED;
    });
    blob(C, cx - 2.5, ytop + 2, cz + 2.5, 1.6, 1.6, 1.6, B.CONCRETE_RED);
  },
};

// ---------------- Neon Rooftops
const NEON = [B.LAMP_CYAN, B.LAMP_MAGENTA, B.LAMP_PINK, B.LAMP_PURPLE, B.LAMP_LIGHT_BLUE, B.LAMP_YELLOW];
const neon = {
  seed: 9707, ystart: 18, fail: [B.ASPHALT, B.PAVEMENT, B.ROAD_LINE], accent: '#c45aff', rgb: [196, 90, 255], atmosphere: 'neonNight',
  stages: ['Downtown', 'Sky Signs', 'Spire'], ladderWall: B.CONCRETE_BLACK,
  terrain(C) {
    const { SX, SZ } = C;
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) C.setG(x, z, 5);
    C.ground((x, y, z, g) => { if (y < g) return B.STONE; const d = C.D(x, z); return d > 6 && d < 11 ? (Math.floor(d) === 8 && (x + z) % 4 < 2 ? B.ROAD_LINE : B.ASPHALT) : B.PAVEMENT; });
    // Office towers with lit window rows.
    scatter(C, 36, 9, 4, (x, z) => {
      const wx = 2 + Math.floor(C.r() * 3), wz = 2 + Math.floor(C.r() * 3), hgt = 14 + Math.floor(C.r() * 30);
      if (!C.free(x, z, Math.max(wx, wz) + 1)) return false;
      const lamp = NEON[Math.floor(C.r() * NEON.length)], g = C.G(x, z);
      for (let dz = -wz; dz <= wz; dz++) for (let dx = -wx; dx <= wx; dx++) {
        const edge = Math.abs(dx) === wx || Math.abs(dz) === wz;
        for (let y = g + 1; y <= g + hgt; y++) {
          if (!edge && y < g + hgt) continue;
          C.put(x + dx, y, z + dz, y === g + hgt ? (edge ? lamp : B.CONCRETE_GRAY) : (y - g) % 3 === 0 && !(Math.abs(dx) === wx && Math.abs(dz) === wz) ? (hash(x + dx, y, z + dz) < 0.55 ? B.GLASS_LIGHT_BLUE : B.LAMP_YELLOW) : B.CONCRETE_BLACK);
        }
      }
    });
    scatter(C, 40, 7, 0, (x, z) => { C.put(x, C.G(x, z) + 1, z, C.pick([B.STREET_LAMP, B.BOLLARD, B.HYDRANT, B.TRASH_CAN, B.STREET_LAMP])); });
  },
  dress(C, st) {
    const { P, Pd, f0, f1, l0, l1, xz, gmin } = frame(C, st);
    const y = st.y, k = st.k, glow = NEON[k % NEON.length];
    switch (st.role) {
      case 'beam': {
        // A glowing sign gantry.
        for (let f = f0; f <= f1; f++) P(f, l0, y, B.STEEL_PLATE);
        for (let f = f0; f <= f1; f++) { const [x, z] = xz(f, l0); for (let yy = y - 1; yy >= y - 3; yy--) C.deco(x, yy, z, yy === y - 2 ? NEON[(f + k) % NEON.length] : B.CONCRETE_BLACK); }
        for (const f of [f0, f1]) { const [x, z] = xz(f, l0); C.down(x, y - 4, z, B.PIPE_STEEL, true); }
        break;
      }
      case 'post': C.down(st.x0, y, st.z0, (yy) => (yy === y ? glow : B.PIPE_STEEL), true); break;
      case 'stub': C.down(st.x0, y, st.z0, (yy) => (yy === y ? B.STEEL_PLATE : B.CONCRETE_BLACK), true); break;
      case 'wall': for (const [x, z] of cellsOf(st)) C.down(x, y, z, (yy) => (yy === y ? glow : (yy % 3 === 0 ? glow : B.CONCRETE_BLACK))); break;
      case 'ledge': case 'ledgecp':
        for (const [x, z] of st.cells) { C.put(x, y, z, st.role === 'ledgecp' ? B.TREAD_PLATE : B.STEEL_PLATE); C.put(x, y - 1, z, NEON[(st.k + (st.lap ? 3 : 0)) % NEON.length]); }
        break;
      default: {
        // A dark tower block with a flat roof, a glowing trim round the
        // roof edge and lit window rows; signs on some sides.
        const g = gmin(1);
        for (let f = f0 - 1; f <= f1 + 1; f++) for (let l = l0 - 1; l <= l1 + 1; l++) {
          const edgeF = f < f0 || f > f1, edgeL = l < l0 || l > l1;
          if (!edgeF && !edgeL) { P(f, l, y, (f + l) % 2 ? B.CONCRETE_GRAY : B.CONCRETE_LIGHT_GRAY); P(f, l, y - 1, B.CONCRETE_BLACK); continue; }
          for (let yy = g + 1; yy <= y - 1; yy++) P(f, l, yy, yy === y - 1 ? glow : (yy - g) % 3 === 0 && !(edgeF && edgeL) ? (hash(f, yy, l) < 0.6 ? B.LAMP_YELLOW : B.GLASS_BLUE) : B.CONCRETE_BLACK);
        }
        if (k % 3 === 0) { const side = l1 + 2; for (let f = f0; f <= f1; f++) for (let yy = y - 6; yy <= y - 3; yy++) Pd(f, side, yy, NEON[(k + 2) % NEON.length]); }
      }
    }
  },
  landmark(C, L) {
    const { cx, cz, R, ytop } = L;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === R || Math.abs(dz) === R, corner = Math.abs(dx) === R && Math.abs(dz) === R;
      const g = C.G(x, z);
      for (let y = g + 1; y <= ytop; y++) {
        if (!edge && y < ytop - 1) continue;
        C.put(x, y, z, y === ytop ? B.TREAD_PLATE : corner ? NEON[Math.floor(y / 4) % NEON.length] : (y - g) % 3 === 0 ? B.GLASS_LIGHT_BLUE : B.CONCRETE_BLACK);
      }
    }
    topRim(C, L, (x, y, z, corner) => (corner ? B.LAMP_MAGENTA : B.GLASS_RAILING));
    for (let y = 1; y <= 14; y++) C.put(cx - 3, ytop + y, cz + 3, y % 4 === 0 ? B.LAMP_CYAN : B.PIPE_STEEL);
  },
};

export const THEMES = { village, castle, falls: isles, mesa: canyon, grove, candy, skyline: neon };
