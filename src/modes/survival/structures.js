// Generated structures for the endless Survival World (chunkgen.js):
// villages (plains / desert / snow themes), castles, camps, abandoned mines,
// desert pyramids, overgrown forest temples, watchtowers, ruined arches and
// hexer huts.
//
// Same rules as the rest of chunkgen: plans are made per region from pure
// inputs only (the height/biome function and the seed), cached, and every
// column builds each piece whose box reaches it, writing only its own cells
// (put() clips). Builders may read cells (get) only in their own column.
import { B, pairCell } from '../../engine/world/blocks.js';
import { mulberry32 } from '../../game/worldgen.js';
import { BIOME } from './terrain.js';
import { SB } from './items.js';

const BIG = 192, SMALL = 80, MINE = 112;
const NATURAL = new Set([B.TURF, B.LOAM, B.SAND, B.SNOW, B.PODZOL, B.MYCELIUM, B.RED_SAND, B.MUD, B.BAMBOO, B.VINE, B.LILY_PAD, B.GRAVEL, B.STONE, B.SANDSTONE, B.TALL_GRASS, B.FERN, B.FLOWER_RED, B.FLOWER_YELLOW, B.DEAD_BUSH, B.MUSHROOM,
  B.OAK_LEAF, B.LEAF, B.LEAF_AUTUMN, B.JUNGLE_LEAF, B.CHERRY_LEAF, B.ACACIA_LEAF, B.MANGROVE_LEAF, B.CACTUS, B.PUMPKIN]);
const PLANT = new Set([B.TALL_GRASS, B.FERN, B.FLOWER_RED, B.FLOWER_YELLOW, B.DEAD_BUSH, B.MUSHROOM, B.PUMPKIN, B.CACTUS,
  B.OAK_LEAF, B.LEAF, B.LEAF_AUTUMN, B.JUNGLE_LEAF, B.CHERRY_LEAF, B.ACACIA_LEAF, B.MANGROVE_LEAF, B.OAK_LOG, B.LOG, B.LOG_DARK, B.CHERRY_LOG, B.ACACIA_LOG, B.MANGROVE_LOG]);
// Stair facing = side of the high step: 0 +x, 1 -x, 2 +z, 3 -z.
const DIRS = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

// Village materials per biome.
const THEME = {
  [BIOME.PLAINS]: { wall: B.PLANKS, post: B.OAK_LOG, floor: B.PLANKS_DARK, base: B.COBBLE, stair: B.STAIRS_PLANK, slab: B.SLAB_PLANK, flat: false, carpet: 0, win: B.PANE },
  [BIOME.SNOW]: { wall: B.PLANKS_DARK, post: B.LOG_DARK, floor: B.PLANKS, base: B.COBBLE, stair: B.STAIRS_STONE, slab: B.SLAB_STONE, flat: false, carpet: 1, win: B.PANE },
  [BIOME.DESERT]: { wall: B.SANDSTONE, post: B.PILLAR, floor: B.TERRACOTTA_BRICKS, base: B.SANDSTONE, stair: B.STAIRS_STONE, slab: B.SLAB_STONE, flat: true, carpet: 3, win: B.WINDOW },
  [BIOME.SAVANNA]: { wall: B.ACACIA_PLANKS, post: B.ACACIA_LOG, floor: B.PLANKS, base: B.COBBLE, stair: B.STAIRS_ACACIA, slab: B.SLAB_ACACIA, flat: false, carpet: 3, win: B.PANE },
  [BIOME.TAIGA]: { wall: B.PLANKS_DARK, post: B.LOG_DARK, floor: B.PLANKS, base: B.COBBLE, stair: B.STAIRS_DARK, slab: B.SLAB_DARK, flat: false, carpet: 7, win: B.PANE },
  [BIOME.CHERRY]: { wall: B.CHERRY_PLANKS, post: B.CHERRY_LOG, floor: B.PLANKS_DARK, base: B.SMOOTH_STONE, stair: B.STAIRS_CHERRY, slab: B.SLAB_CHERRY, flat: false, carpet: 6, win: B.PANE },
};
const GREEN = new Set([BIOME.PLAINS, BIOME.FOREST, BIOME.SNOW, BIOME.TAIGA, BIOME.CHERRY]);

export function createStructures({ S, sea, shape, hashInt }) {
  const H = (x, z) => shape(x, z) >> 4, BIO = (x, z) => shape(x, z) & 15;

  // Height spread over a rectangle (sampled every 2 cells).
  const spread = (x0, z0, x1, z1) => {
    let lo = 999, hi = -999, sum = 0, n = 0;
    for (let z = z0; z <= z1; z += 2) for (let x = x0; x <= x1; x += 2) { const h = H(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++; }
    return { lo, hi, avg: Math.round(sum / n) };
  };
  const overl = (a, b, g = 0) => a.x0 - g <= b.x1 && b.x0 - g <= a.x1 && a.z0 - g <= b.z1 && b.z0 - g <= a.z1;

  // ---------------------------------------------------------- big plans
  const bigCache = new Map();
  function bigPlan(rx, rz) {
    const k = rz * 65536 + rx;
    if (bigCache.has(k)) return bigCache.get(k);
    const r = mulberry32(hashInt(rx, rz, S + 9001));
    let plan = null;
    const roll = r();
    for (let t = 0; t < 4 && !plan; t++) {
      const cx = rx * BIG + 48 + Math.floor(r() * (BIG - 96)), cz = rz * BIG + 48 + Math.floor(r() * (BIG - 96));
      const bio = BIO(cx, cz);
      if (roll < 0.5 && THEME[bio]) plan = village(cx, cz, bio, r);
      else if (roll >= 0.5 && roll < 0.62 && GREEN.has(bio)) plan = castle(cx, cz, bio, r);
      else if (roll >= 0.5 && roll < 0.75 && (bio === BIOME.DESERT || bio === BIOME.BADLANDS)) plan = pyramid(cx, cz, r);
      else if (roll >= 0.62 && ((roll < 0.74 && bio === BIOME.FOREST) || (roll < 0.85 && bio === BIOME.JUNGLE))) plan = forestTemple(cx, cz, r);
    }
    if (bigCache.size > 1024) bigCache.clear();
    bigCache.set(k, plan);
    return plan;
  }

  // ---------------------------------------------------------- small plans
  const smallCache = new Map();
  function smallPlan(rx, rz) {
    const k = rz * 65536 + rx;
    if (smallCache.has(k)) return smallCache.get(k);
    const r = mulberry32(hashInt(rx, rz, S + 9107));
    let plan = null;
    const roll = r();
    const cx = rx * SMALL + 14 + Math.floor(r() * (SMALL - 28)), cz = rz * SMALL + 14 + Math.floor(r() * (SMALL - 28));
    const bio = BIO(cx, cz), h = H(cx, cz);
    if (h > sea + 1 && !nearBig(cx - 12, cz - 12, cx + 12, cz + 12)) {
      if (roll < 0.16 && (GREEN.has(bio) || bio === BIOME.SAVANNA)) plan = camp(cx, cz, bio === BIOME.TAIGA ? BIOME.SNOW : GREEN.has(bio) ? bio : BIOME.PLAINS, r);
      else if (roll < 0.25 && bio !== BIOME.DESERT && bio !== BIOME.SWAMP && bio !== BIOME.MUSHROOM && bio !== BIOME.ICE_SPIKES) plan = watchtower(cx, cz, r);
      else if (roll < 0.3 && bio !== BIOME.SWAMP) plan = arch(cx, cz, r);
      else if (roll < 0.4 && (bio === BIOME.FOREST || bio === BIOME.SWAMP)) plan = hut(cx, cz, r);
    }
    if (smallCache.size > 2048) smallCache.clear();
    smallCache.set(k, plan);
    return plan;
  }
  function nearBig(x0, z0, x1, z1) {
    const box = { x0, z0, x1, z1 };
    for (let rz = Math.floor((z0 - 40) / BIG); rz <= Math.floor((z1 + 40) / BIG); rz++) for (let rx = Math.floor((x0 - 40) / BIG); rx <= Math.floor((x1 + 40) / BIG); rx++) {
      const p = bigPlan(rx, rz);
      if (p && overl(p, box, 6)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------- mines
  const mineCache = new Map();
  function minePlan(rx, rz) {
    const k = rz * 65536 + rx;
    if (mineCache.has(k)) return mineCache.get(k);
    const r = mulberry32(hashInt(rx, rz, S + 9203));
    let plan = null;
    if (r() < 0.4) {
      const mx = rx * MINE + 40 + Math.floor(r() * (MINE - 80)), mz = rz * MINE + 40 + Math.floor(r() * (MINE - 80));
      const sp = spread(mx - 16, mz - 16, mx + 16, mz + 16);
      const y = Math.min(sp.lo - 14, 14 + Math.floor(r() * 18));
      if (y >= 9) plan = mine(mx, mz, y, r);
    }
    if (mineCache.size > 1024) mineCache.clear();
    mineCache.set(k, plan);
    return plan;
  }

  // Pieces whose box reaches column (X0, Z0) .. (X0+15, Z0+15), in a fixed order.
  function forColumn(X0, Z0) {
    const out = [];
    const col = { x0: X0, z0: Z0, x1: X0 + 15, z1: Z0 + 15 };
    const add = (plan) => { if (plan && overl(plan, col)) for (const p of plan.pieces) if (overl(p, col)) out.push(p); };
    const scan = (R, fn, pad) => {
      for (let rz = Math.floor((Z0 - pad) / R); rz <= Math.floor((Z0 + 15 + pad) / R); rz++) for (let rx = Math.floor((X0 - pad) / R); rx <= Math.floor((X0 + 15 + pad) / R); rx++) add(fn(rx, rz));
    };
    scan(MINE, minePlan, 60);
    scan(BIG, bigPlan, 60);
    scan(SMALL, smallPlan, 20);
    return out;
  }

  // ================================================================ plans

  function village(cx, cz, bio, r) {
    const y0 = H(cx, cz);
    if (y0 <= sea + 1) return null;
    const sp = spread(cx - 20, cz - 20, cx + 20, cz + 20);
    if (sp.hi - sp.lo > 10) return null;
    const T = THEME[bio];
    const rects = [{ x0: cx - 3, z0: cz - 3, x1: cx + 3, z1: cz + 3 }];
    const kinds = ['smithy', 'house', 'farm', 'library', 'house', 'butcher', 'healer', 'farm', 'bighouse', 'house'];
    const SIZE = { house: [7, 7], bighouse: [9, 7], smithy: [9, 7], library: [9, 9], butcher: [7, 7], healer: [7, 7], farm: [11, 9] };
    const PROF = { house: 'farmer', bighouse: 'farmer', smithy: 'smith', library: 'librarian', butcher: 'butcher', healer: 'healer' };
    const blds = [];
    const want = 6 + Math.floor(r() * 4);
    for (const kind of kinds) {
      if (blds.length >= want) break;
      for (let t = 0; t < 12; t++) {
        const ang = r() * Math.PI * 2, dist = 10 + r() * 18;
        const [w, d] = SIZE[kind];
        const bx = Math.round(cx + Math.cos(ang) * dist), bz = Math.round(cz + Math.sin(ang) * dist);
        const dx = cx - bx, dz = cz - bz;
        const f = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? '+x' : '-x') : (dz > 0 ? '+z' : '-z');
        const W = f[1] === 'z' ? w : d, D = f[1] === 'z' ? d : w;
        const rc = { x0: bx - (W >> 1), z0: bz - (D >> 1), x1: bx - (W >> 1) + W - 1, z1: bz - (D >> 1) + D - 1 };
        if (rects.some((o) => overl(o, rc, 3))) continue;
        const s = spread(rc.x0, rc.z0, rc.x1, rc.z1);
        if (s.hi - s.lo > 4 || s.lo <= sea) continue;
        rects.push(rc);
        blds.push({ kind, f, w, d, ...rc, y: kind === 'farm' ? s.avg : Math.max(s.avg, s.lo + 1), prof: PROF[kind] });
        break;
      }
    }
    if (blds.length < 4) return null;
    const pieces = [];
    const v = { key: `v${cx},${cz}`, x: cx + 0.5, z: cz + 0.5, y: y0 + 1, houses: [] };
    // Paths from the well to every door, lamp posts along them.
    for (const b of blds) {
      const [fx, fz] = DIRS[b.f];
      const doorX = b.f[1] === 'z' ? (b.x0 + b.x1) >> 1 : fx > 0 ? b.x1 + 1 : b.x0 - 1;
      const doorZ = b.f[1] === 'x' ? (b.z0 + b.z1) >> 1 : fz > 0 ? b.z1 + 1 : b.z0 - 1;
      b.door = { x: doorX, z: doorZ };
      const cells = [];
      let x = cx, z = cz;
      const along = b.f[1] === 'z';   // approach the door straight on
      if (along) { while (x !== doorX) { cells.push([x, z]); x += Math.sign(doorX - x); } while (z !== doorZ) { cells.push([x, z]); z += Math.sign(doorZ - z); } }
      else { while (z !== doorZ) { cells.push([x, z]); z += Math.sign(doorZ - z); } while (x !== doorX) { cells.push([x, z]); x += Math.sign(doorX - x); } }
      cells.push([doorX, doorZ]);
      const xs = cells.map((c) => c[0]), zs = cells.map((c) => c[1]);
      pieces.push({ x0: Math.min(...xs) - 3, z0: Math.min(...zs) - 3, x1: Math.max(...xs) + 3, z1: Math.max(...zs) + 3, build: (P) => villagePath(P, cells, bio) });
    }
    pieces.push({ x0: cx - 3, z0: cz - 3, x1: cx + 3, z1: cz + 3, build: (P) => well(P, cx, cz, y0, T) });
    for (const b of blds) {
      pieces.push({ x0: b.x0 - 2, z0: b.z0 - 2, x1: b.x1 + 2, z1: b.z1 + 2, build: (P) => (b.kind === 'farm' ? farm(P, b, T) : house(P, b, T, bio)) });
      if (b.prof) {
        const ins = b.inside;
        v.houses.push({ prof: b.prof, x: (b.x0 + b.x1) / 2 + 0.5, y: b.y + 1, z: (b.z0 + b.z1) / 2 + 0.5 });
        void ins;
      }
    }
    // Make sure the five trades are present: give the plain houses the missing ones.
    const have = new Set(v.houses.map((h) => h.prof));
    for (const p of ['smith', 'librarian', 'butcher', 'healer']) if (!have.has(p)) { const h = v.houses.find((q) => q.prof === 'farmer' && q !== v.houses[0]); if (h) h.prof = p; }
    for (const p of pieces) p.village = v;
    const all = [...rects, ...pieces];
    return { type: 'village', village: v, pieces, x0: Math.min(...all.map((p) => p.x0)), z0: Math.min(...all.map((p) => p.z0)), x1: Math.max(...all.map((p) => p.x1)), z1: Math.max(...all.map((p) => p.z1)) };
  }

  function castle(cx, cz, bio, r) {
    const N = 33, x0 = cx - 16, z0 = cz - 16;
    const s = spread(x0, z0, x0 + N - 1, z0 + N - 1);
    if (s.hi - s.lo > 9 || s.lo <= sea + 1) return null;
    const y = s.avg;
    const box = { x0: x0 - 2, z0: z0 - 2, x1: x0 + N + 1, z1: z0 + N + 1 };
    return { type: 'castle', ...box, pieces: [{ ...box, build: (P) => buildCastle(P, x0, y, z0, N, bio, mulberry32(hashInt(x0, z0, S + 31))) }] };
  }

  function pyramid(cx, cz, r) {
    const N = 23, x0 = cx - 11, z0 = cz - 11;
    const s = spread(x0, z0, x0 + N - 1, z0 + N - 1);
    if (s.hi - s.lo > 6 || s.lo <= sea + 1) return null;
    const box = { x0: x0 - 3, z0: z0 - 4, x1: x0 + N + 2, z1: x0 + N + 2 - x0 + z0 };
    return { type: 'pyramid', ...box, pieces: [{ ...box, build: (P) => buildPyramid(P, x0, s.avg, z0, N) }] };
  }

  function forestTemple(cx, cz, r) {
    const N = 15, x0 = cx - 7, z0 = cz - 7;
    const s = spread(x0, z0, x0 + N - 1, z0 + N - 1);
    if (s.hi - s.lo > 6 || s.lo <= sea + 1) return null;
    const box = { x0: x0 - 2, z0: z0 - 4, x1: x0 + N + 1, z1: z0 + N + 1 };
    return { type: 'ftemple', ...box, pieces: [{ ...box, build: (P) => buildForestTemple(P, x0, s.avg, z0, N, mulberry32(hashInt(x0, z0, S + 41))) }] };
  }

  function camp(cx, cz, bio, r) {
    const s = spread(cx - 6, cz - 6, cx + 6, cz + 6);
    if (s.hi - s.lo > 3) return null;
    const box = { x0: cx - 7, z0: cz - 7, x1: cx + 7, z1: cz + 7 };
    return { type: 'camp', ...box, pieces: [{ ...box, build: (P) => buildCamp(P, cx, cz, mulberry32(hashInt(cx, cz, S + 51))) }] };
  }

  function watchtower(cx, cz, r) {
    const s = spread(cx - 2, cz - 2, cx + 2, cz + 2);
    if (s.hi - s.lo > 4 || s.lo <= sea) return null;
    const box = { x0: cx - 4, z0: cz - 5, x1: cx + 4, z1: cz + 4 };
    return { type: 'tower', ...box, pieces: [{ ...box, build: (P) => buildTower(P, cx, s.hi, cz) }] };
  }

  function arch(cx, cz, r) {
    const box = { x0: cx - 5, z0: cz - 5, x1: cx + 5, z1: cz + 5 };
    return { type: 'arch', ...box, pieces: [{ ...box, build: (P) => buildArch(P, cx, H(cx, cz), cz, mulberry32(hashInt(cx, cz, S + 61))) }] };
  }

  function hut(cx, cz, r) {
    const box = { x0: cx - 5, z0: cz - 5, x1: cx + 5, z1: cz + 5 };
    return { type: 'hut', ...box, pieces: [{ ...box, build: (P) => buildHut(P, cx, H(cx, cz), cz) }] };
  }

  function mine(mx, mz, y, r) {
    const segs = [];
    const arms = [['+x', 18 + r() * 22], ['-x', 18 + r() * 22], ['+z', 18 + r() * 22], ['-z', 18 + r() * 22]];
    for (const [d, len] of arms) {
      if (r() < 0.15) continue;
      const [dx, dz] = DIRS[d];
      const L = Math.floor(len);
      segs.push({ ax: mx + dx * 4, az: mz + dz * 4, bx: mx + dx * (4 + L), bz: mz + dz * (4 + L) });
      for (let b = 0; b < 2; b++) {
        if (r() < 0.35) continue;
        const at = 8 + Math.floor(r() * (L - 6)), side = r() < 0.5 ? 1 : -1, bl = 8 + Math.floor(r() * 14);
        const sx = mx + dx * (4 + at), sz = mz + dz * (4 + at);
        segs.push({ ax: sx, az: sz, bx: sx + (dz !== 0 ? side * bl : 0), bz: sz + (dx !== 0 ? side * bl : 0) });
      }
    }
    const pieces = [];
    const sx = mx + 2, sz = mz + 2, hs = H(sx, sz);
    pieces.push({ x0: mx - 4, z0: mz - 4, x1: mx + 4, z1: mz + 4, build: (P) => mineHub(P, mx, y, mz, sx, sz, hs) });
    segs.forEach((g, i) => {
      pieces.push({ x0: Math.min(g.ax, g.bx) - 3, z0: Math.min(g.az, g.bz) - 3, x1: Math.max(g.ax, g.bx) + 3, z1: Math.max(g.az, g.bz) + 3, build: (P) => mineTunnel(P, g, y, i) });
    });
    return { type: 'mine', pieces, x0: Math.min(...pieces.map((p) => p.x0)), z0: Math.min(...pieces.map((p) => p.z0)), x1: Math.max(...pieces.map((p) => p.x1)), z1: Math.max(...pieces.map((p) => p.z1)) };
  }

  // ================================================================ builders

  // Fill under a cell down to the ground (through cave holes too) and clear
  // the space above it.
  function ground(P, x, z, y, mat, clearTo) {
    if (!P.inC(x, z)) return;
    const h = P.hAt(x, z);
    for (let yy = y - 1; yy > Math.min(h, y) - 8 && yy > 1; yy--) {
      const id = P.get(x, yy, z);
      if (yy > h || id === B.AIR || id === B.WATER || PLANT.has(id)) P.put(x, yy, z, yy === y - 1 || yy < h - 1 ? mat : mat);
      else break;
    }
    if (clearTo) for (let yy = y + 1; yy <= clearTo; yy++) P.put(x, yy, z, B.AIR);
  }

  function villagePath(P, cells, bio) {
    let i = 0;
    for (const [x, z] of cells) {
      i++;
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1]]) {
        const X = x + ox, Z = z + oz;
        if (!P.inC(X, Z)) continue;
        const h = P.hAt(X, Z);
        if (h <= sea) { P.put(X, sea, Z, B.PLANKS); for (let k = 1; k <= 3; k++) P.put(X, sea + k, Z, B.AIR); continue; }
        const top = P.get(X, h, Z);
        if (NATURAL.has(top) || top === B.AIR) P.put(X, h, Z, bio === BIOME.DESERT ? (P.hash(X, Z) < 0.5 ? B.SANDSTONE : B.GRAVEL) : B.PATH);
        for (let k = 1; k <= 4; k++) { const id = P.get(X, h + k, Z); if (PLANT.has(id) || id === B.SNOW) P.put(X, h + k, Z, B.AIR); }
      }
      if (i % 8 === 4) {   // lamp post beside the path
        const X = x + (cells.length > 1 && cells[Math.min(i, cells.length - 1)][0] !== x ? 0 : 2), Z = z + (X === x ? 2 : 0);
        if (!P.inC(X, Z)) continue;
        const h = P.hAt(X, Z);
        if (h <= sea) continue;
        for (let k = 1; k <= 3; k++) P.put(X, h + k, Z, B.FENCE);
        P.put(X, h + 4, Z, B.LANTERN);
      }
    }
  }

  function well(P, cx, cz, y, T) {
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, z = cz + dz;
      if (!P.inC(x, z)) continue;
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      ground(P, x, z, y, T.base, y + 6);
      if (ring === 3) { P.put(x, y, z, B.PATH); continue; }
      if (ring <= 1) { for (let k = -4; k <= 0; k++) P.put(x, y + k, z, B.WATER); P.put(x, y - 5, z, T.base); continue; }
      P.put(x, y, z, T.base); P.put(x, y + 1, z, T.base);
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) { P.put(x, y + 2, z, B.FENCE); P.put(x, y + 3, z, B.FENCE); }
      for (let k = -4; k < 0; k++) P.put(x, y + k, z, T.base);
    }
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) P.put(cx + dx, y + 4, cz + dz, T.slab);
    P.put(cx, y + 3, cz, B.LANTERN_HANG);
  }

  // Local (u across, v deep from the door) -> world for a building.
  function local(b) {
    const W = b.f[1] === 'z' ? b.w : b.d, D = b.f[1] === 'z' ? b.d : b.w;
    void W; void D;
    return (u, v) => {
      switch (b.f) {
        case '-z': return [b.x0 + u, b.z0 + v];
        case '+z': return [b.x1 - u, b.z1 - v];
        case '-x': return [b.x0 + v, b.z1 - u];
        default: return [b.x1 - v, b.z0 + u];
      }
    };
  }
  // World facing of a local direction (+v = into the building).
  const FACE = { '-z': { in: 2, out: 3, right: 0, left: 1 }, '+z': { in: 3, out: 2, right: 1, left: 0 }, '-x': { in: 0, out: 1, right: 3, left: 2 }, '+x': { in: 1, out: 0, right: 2, left: 3 } };

  function roof(P, x0, z0, x1, z1, y, T, mat) {
    if (T.flat) {
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        P.put(x, y, z, mat);
        if (x === x0 || x === x1 || z === z0 || z === z1) P.put(x, y + 1, z, T.slab);
      }
      return;
    }
    const alongX = x1 - x0 >= z1 - z0;
    const a0 = alongX ? z0 - 1 : x0 - 1, a1 = alongX ? z1 + 1 : x1 + 1;
    const b0 = alongX ? x0 - 1 : z0 - 1, b1 = alongX ? x1 + 1 : z1 + 1;
    for (let k = 0; a0 + k <= a1 - k; k++) {
      const lo = a0 + k, hi = a1 - k, yy = y + k;
      for (let b = b0; b <= b1; b++) {
        const put = (a, id) => (alongX ? P.put(b, yy, a, id) : P.put(a, yy, b, id));
        if (lo === hi) put(lo, T.slab);
        else { put(lo, T.stair + (alongX ? 2 : 0)); put(hi, T.stair + (alongX ? 3 : 1)); }
        // Gable ends.
        if ((b === b0 + 1 || b === b1 - 1) && hi - lo > 1) for (let a = lo + 1; a < hi; a++) put(a, mat);
      }
    }
  }

  function house(P, b, T, bio) {
    const L = local(b), F = FACE[b.f], y = b.y;
    const tall = b.kind === 'healer' ? 6 : b.kind === 'library' ? 5 : 4;
    const mat = b.kind === 'smithy' ? B.COBBLE : b.kind === 'healer' && bio !== BIOME.DESERT ? B.WHITE_BRICKS : T.wall;
    for (let z = b.z0 - 1; z <= b.z1 + 1; z++) for (let x = b.x0 - 1; x <= b.x1 + 1; x++) {
      const edge = x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1;
      ground(P, x, z, edge ? Math.min(y, P.hAt(x, z) + 1) : y, T.base, y + tall + 8);
      if (!edge) P.put(x, y, z, T.floor);
    }
    for (let v = 0; v < b.d; v++) for (let u = 0; u < b.w; u++) {
      const [x, z] = L(u, v);
      const edgeU = u === 0 || u === b.w - 1, edgeV = v === 0 || v === b.d - 1;
      if (!edgeU && !edgeV) continue;
      for (let k = 1; k <= tall; k++) {
        let id = edgeU && edgeV ? T.post : mat;
        if (!(edgeU && edgeV) && k === 2 && ((edgeV && u % 2 === 0) || (edgeU && v % 2 === 0)) && u !== (b.w >> 1)) id = T.win;
        if (b.kind === 'smithy' && v === 0 && !edgeU && k <= 3) id = B.AIR;   // open forge front
        P.put(x, y + k, z, id);
      }
    }
    const mid = b.w >> 1;
    const [dx, dz] = L(mid, 0);
    P.put(dx, y + 1, dz, B.AIR); P.put(dx, y + 2, dz, B.AIR);
    const [ox, oz] = L(mid, -1);
    if (P.inC(ox, oz) && P.hAt(ox, oz) < y) { P.put(ox, y, oz, T.stair + F.in); ground(P, ox, oz, y, T.base, y + 3); P.put(ox, y, oz, T.stair + F.in); }
    roof(P, b.x0, b.z0, b.x1, b.z1, y + tall + 1, T, mat);
    // Inside.
    const at = (u, v, k, id) => { const [x, z] = L(u, v); P.put(x, y + k, z, id); };
    // A two-block bed: head at (u, v), foot one cell along facing f.
    const bed = (u, v, f) => { const [x, z] = L(u, v), c = pairCell(x, y + 1, z, SB.BED_HEAD + f); P.put(x, y + 1, z, SB.BED_HEAD + f); P.put(c[0], c[1], c[2], c[3]); };
    at(mid, (b.d >> 1), tall, B.LANTERN_HANG);
    const back = b.d - 2;
    switch (b.kind) {
      case 'smithy':
        at(1, back, 1, B.FURNACE); at(2, back, 1, B.FURNACE); at(b.w - 2, back, 1, B.CHEST_SMALL); P.chestAt(L(b.w - 2, back), y + 1, 'smith');
        at(b.w - 3, back, 1, B.BARREL); at(mid, back - 1, 1, B.POLISHED); at(1, 1, 1, B.CRAFTING); at(b.w - 2, 1, 1, B.LAVA);
        for (let u = 1; u < b.w - 1; u++) at(u, 0, 0, B.STONE_TILES);
        break;
      case 'library':
        for (let u = 1; u < b.w - 1; u++) { at(u, back, 1, B.BOOKSHELF); at(u, back, 2, B.BOOKSHELF); }
        for (let v = 2; v < back; v++) { at(1, v, 1, B.BOOKSHELF); at(b.w - 2, v, 1, B.SHELF); }
        at(mid, back - 2, 1, B.TABLE); at(mid - 1, back - 2, 1, B.CHAIR + F.right); at(mid + 1, back - 2, 1, B.LAMP);
        at(b.w - 3, 1, 1, B.CHEST_SMALL); P.chestAt(L(b.w - 3, 1), y + 1, 'library');
        at(mid, 2, 1, B.CARPET_COLOR + 1);
        break;
      case 'butcher':
        at(1, back, 1, SB.STOVE); at(2, back, 1, B.TABLE); at(b.w - 2, back, 1, B.BARREL); at(b.w - 2, back - 1, 1, B.BARREL);
        at(1, 1, 1, B.CHEST_SMALL); P.chestAt(L(1, 1), y + 1, 'butcher'); at(mid, back - 1, 1, B.CHAIR + F.out);
        break;
      case 'healer':
        at(mid, back, 1, SB.BREWING); at(1, back, 1, B.SHELF); at(b.w - 2, back, 1, B.SHELF);
        at(b.w - 2, 1, 1, B.CHEST_SMALL); P.chestAt(L(b.w - 2, 1), y + 1, 'healer'); bed(1, 1, F.in);
        at(mid, 2, 1, B.CARPET_COLOR + 6); at(mid, tall - 1, 3, B.LANTERN_HANG);
        break;
      default: {
        bed(1, back, F.out); at(b.w - 2, back, 1, B.BARREL);
        at(b.w - 2, back - 1, 1, B.TABLE); at(b.w - 3, back - 1, 1, B.CHAIR + F.right);
        for (let v = 2; v < back; v++) at(mid, v, 0 + 1, B.CARPET_COLOR + T.carpet);
        if (b.kind === 'bighouse') { at(1, 1, 1, B.CRAFTING); at(b.w - 2, 1, 1, B.CHEST_SMALL); P.chestAt(L(b.w - 2, 1), y + 1, 'village'); bed(2, back, F.out); }
        else if (P.hash(b.x0, b.z0) < 0.5) { at(1, 1, 1, B.CHEST_SMALL); P.chestAt(L(1, 1), y + 1, 'village'); }
        else at(1, 1, 1, B.HAY);
      }
    }
    // Building-set touches: a lantern by the door, a wall shelf, a potted plant, a crate.
    at(mid + 1, -1, 2, B.WALL_LANTERN + F.out);
    if (b.kind !== 'library') at(1, 2, 2, B.WALL_SHELF + F.right);
    if (back >= 4) at(b.w - 2, 2, 1, P.hash(b.x1, b.z1) < 0.5 ? B.POT_FERN : B.POT_RED);
    if (b.kind === 'smithy') { at(b.w - 3, back - 1, 1, B.TOOL_RACK + F.out); at(2, 1, 1, B.CRATE_DARK); }   // rack on the back wall, facing into the room
    if (b.kind === 'butcher') at(2, back - 1, 1, B.CRATE_FRUIT);
  }

  function farm(P, b, T) {
    const y = b.y, alongX = b.x1 - b.x0 >= b.z1 - b.z0;
    const crops = [B.TALL_GRASS, B.PUMPKIN, B.TALL_GRASS, B.MELON, B.FERN];
    for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) {
      if (!P.inC(x, z)) continue;
      ground(P, x, z, y + 1, B.LOAM, y + 4);
      const edge = x === b.x0 || x === b.x1 || z === b.z0 || z === b.z1;
      if (edge) { P.put(x, y, z, T.post === B.PILLAR ? B.SANDSTONE : B.OAK_LOG); P.put(x, y + 1, z, (x + z) % 7 === 0 ? B.HAY : B.AIR); continue; }
      const row = alongX ? z - b.z0 : x - b.x0, mid = alongX ? (b.z1 - b.z0) >> 1 : (b.x1 - b.x0) >> 1;
      if (row === mid) { P.put(x, y, z, B.WATER); continue; }
      P.put(x, y, z, B.LOAM);
      const c = crops[(Math.floor((alongX ? x : z) / 3) + row) % crops.length];
      P.put(x, y + 1, z, P.hash(x, z) < 0.85 ? (c === B.MELON || c === B.PUMPKIN ? (P.hash(z, x) < 0.35 ? c : B.TALL_GRASS) : c) : B.AIR);
    }
    const hx = alongX ? b.x0 : b.x0 + 1, hz = alongX ? b.z0 + 1 : b.z0;
    P.put(hx - (alongX ? 1 : 0), y + 1, hz - (alongX ? 0 : 1), B.HAY);
    P.put(b.x1 + (alongX ? 1 : 0), y + 1, b.z1 + (alongX ? 0 : 1), B.BARREL);
  }

  function buildCastle(P, x0, y, z0, N, bio, r) {
    const stone = bio === BIOME.SNOW ? B.BRICKS : B.COBBLE, trim = B.BRICKS_MOSSY, x1 = x0 + N - 1, z1 = z0 + N - 1;
    const banner = B.FLUFF + (bio === BIOME.SNOW ? 1 : 0);
    // Ground and clearing.
    for (let z = z0 - 1; z <= z1 + 1; z++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      if (!P.inC(x, z)) continue;
      ground(P, x, z, y, stone, y + 24);
      P.put(x, y, z, x < x0 || x > x1 || z < z0 || z > z1 ? B.PATH : P.hash(x, z) < 0.3 ? B.GRAVEL : B.PATH);
    }
    const wallH = 7, towerH = 12, T = 7;
    const inTower = (x, z) => (x - x0 < T || x1 - x < T) && (z - z0 < T || z1 - z < T);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (!P.inC(x, z)) continue;
      const tw = inTower(x, z);
      const tx = x - x0 < T ? x - x0 : x1 - x, tz = z - z0 < T ? z - z0 : z1 - z;
      if (tw) {
        const shell = tx === 0 || tz === 0 || tx === T - 1 || tz === T - 1;
        for (let k = 1; k <= towerH; k++) {
          if (shell) P.put(x, y + k, z, k % 4 === 0 ? trim : stone);
          else if (k % 4 === 0) P.put(x, y + k, z, B.PLANKS);   // floors
        }
        if (shell && (tx + tz) % 2 === 0) P.put(x, y + towerH + 1, z, stone);
        if (shell && tx === 3 && P.hash(x, z) < 1) for (const k of [3, 7, 10]) P.put(x, y + k, z, B.IRON_BARS);
        if (!shell && tx === 1 && tz === 1) for (let k = 1; k <= towerH; k++) P.put(x, y + k, z, B.LADDER + (x - x0 < T ? 0 : 1));
        if (shell && tx === T - 1 && tz === 3) { P.put(x, y + 1, z, B.AIR); P.put(x, y + 2, z, B.AIR); }
        if (!shell && tx === 3 && tz === 3) P.put(x, y + 3, z, B.LANTERN_HANG);
        continue;
      }
      const wall = x === x0 || x === x1 || z === z0 || z === z1, wall2 = x === x0 + 1 || x === x1 - 1 || z === z0 + 1 || z === z1 - 1;
      if (wall || wall2) {
        for (let k = 1; k <= wallH; k++) P.put(x, y + k, z, k === wallH ? B.STONE_TILES : stone);
        if (wall && (x + z) % 2 === 0) P.put(x, y + wallH + 1, z, stone);
      }
    }
    // Gate (south, +z side) with a half-raised portcullis.
    const gx = (x0 + x1) >> 1;
    for (let dx = -1; dx <= 1; dx++) for (const z of [z1, z1 - 1]) { for (let k = 1; k <= 4; k++) P.put(gx + dx, y + k, z, B.AIR); P.put(gx + dx, y + 4, z1, B.IRON_BARS); }
    for (const dx of [-2, 2]) { P.put(gx + dx, y + 5, z1 + 1, B.LANTERN_HANG); }
    // Banners on the towers and beside the gate.
    for (const [bx, bz] of [[x0 + 3, z1 + 1], [x1 - 3, z1 + 1], [gx - 3, z1 + 1], [gx + 3, z1 + 1], [x0 + 3, z0 - 1], [x1 - 3, z0 - 1]]) {
      for (let k = 0; k < 4; k++) P.put(bx, y + wallH + 1 - k + (bz === z0 - 1 ? 4 : 0), bz, k === 3 ? B.FLUFF + 3 : banner);
    }
    // Keep in the middle.
    const K = 11, kx = gx - 5, kz = ((z0 + z1) >> 1) - 7, kh = 13;
    for (let z = kz; z < kz + K; z++) for (let x = kx; x < kx + K; x++) {
      const shell = x === kx || z === kz || x === kx + K - 1 || z === kz + K - 1;
      for (let k = 1; k <= kh; k++) {
        if (shell) P.put(x, y + k, z, (k === 3 || k === 8) && (x + z) % 3 === 0 ? B.PANE : k % 5 === 0 ? trim : B.BRICKS);
        else if (k === 5 || k === 10) P.put(x, y + k, z, B.PLANKS_DARK);
        else P.put(x, y + k, z, B.AIR);
      }
      if (shell && (x + z) % 2 === 0) P.put(x, y + kh + 1, z, B.BRICKS);
      if (!shell) P.put(x, y + kh, z, B.STONE_TILES);
      if (!shell) P.put(x, y, z, B.STONE_TILES);
    }
    const kcx = kx + 5;
    for (let k = 1; k <= 3; k++) P.put(kcx, y + k, kz + K - 1, k < 3 ? B.AIR : B.BRICKS);
    for (let k = 1; k < kh; k++) P.put(kx + 1, y + k, kz + 1, B.LADDER + 0);
    for (const k of [5, 10, kh]) P.put(kx + 1, y + k, kz + 1, B.LADDER + 0);
    // Hall: carpet, tables and chairs; upstairs: the treasure.
    for (let z = kz + 2; z < kz + K - 2; z++) P.put(kcx, y + 1, z, B.CARPET_COLOR + 0);
    P.put(kcx - 2, y + 1, kz + 4, B.TABLE); P.put(kcx - 2, y + 1, kz + 5, B.TABLE); P.put(kcx - 3, y + 1, kz + 4, B.CHAIR + 0); P.put(kcx - 3, y + 1, kz + 5, B.CHAIR + 0);
    P.put(kcx + 2, y + 1, kz + 4, B.TABLE); P.put(kcx + 2, y + 1, kz + 5, B.TABLE); P.put(kcx + 3, y + 1, kz + 4, B.CHAIR + 1); P.put(kcx + 3, y + 1, kz + 5, B.CHAIR + 1);
    P.put(kcx, y + 1, kz + 1, B.CHAIR + 2); P.put(kcx, y + 4, kz + 5, B.LANTERN_HANG); P.put(kcx, y + 9, kz + 5, B.LANTERN_HANG);
    P.put(kcx, y + 11, kz + 2, B.CHEST_SMALL); P.chestAt([kcx, kz + 2], y + 11, 'castle');
    P.put(kcx - 2, y + 11, kz + 2, B.GOLD_BLOCK); P.put(kcx + 2, y + 11, kz + 2, B.GOLD_BLOCK);
    P.put(kx + K - 2, y + 6, kz + K - 2, B.CHEST_SMALL); P.chestAt([kx + K - 2, kz + K - 2], y + 6, 'castle');
    for (let x = kx + 2; x < kx + K - 2; x++) P.put(x, y + 6, kz + 1, B.BARREL);
    // Courtyard: hay, barrels, lamp posts.
    for (const [lx, lz] of [[x0 + 9, z1 - 4], [x1 - 9, z1 - 4], [x0 + 4, kz + 5], [x1 - 4, kz + 5]]) { for (let k = 1; k <= 3; k++) P.put(lx, y + k, lz, B.FENCE); P.put(lx, y + 4, lz, B.LANTERN); }
    for (let i = 0; i < 3; i++) { P.put(x0 + 8 + i, y + 1, z0 + 3, B.HAY); P.put(x1 - 8 - i, y + 1, z0 + 3, B.BARREL); }
    void r;
  }

  function buildPyramid(P, x0, y, z0, N) {
    const x1 = x0 + N - 1, z1 = z0 + N - 1, c = x0 + (N >> 1), cz = z0 + (N >> 1);
    for (let z = z0 - 2; z <= z1 + 2; z++) for (let x = x0 - 2; x <= x1 + 2; x++) { if (!P.inC(x, z)) continue; ground(P, x, z, y, B.SANDSTONE, y + 14); P.put(x, y, z, B.SANDSTONE); }
    for (let k = 1; k <= (N >> 1) + 1; k++) {
      for (let z = z0 + k - 1; z <= z1 - k + 1; z++) for (let x = x0 + k - 1; x <= x1 - k + 1; x++) {
        const ring = Math.min(x - (x0 + k - 1), (x1 - k + 1) - x, z - (z0 + k - 1), (z1 - k + 1) - z);
        const hollow = k <= 6 && ring >= 2 && Math.abs(x - c) <= 7 && Math.abs(z - cz) <= 7;
        if (hollow) { P.put(x, y + k, z, B.AIR); continue; }
        P.put(x, y + k, z, ring === 0 && k % 3 === 0 ? B.TERRACOTTA : ring === 0 && k % 3 === 1 ? B.SANDSTONE : B.SANDSTONE);
      }
    }
    P.put(c, y + (N >> 1) + 2, cz, B.GOLD_BLOCK);
    // Entrance tunnel on the +z face with stairs up to it.
    for (let z = cz + 5; z <= z1 + 1; z++) for (let dx = -1; dx <= 1; dx++) for (let k = 1; k <= 3; k++) P.put(c + dx, y + k, z, B.AIR);
    for (let dx = -1; dx <= 1; dx++) { P.put(c + dx, y + 4, z1 - 1, B.TERRACOTTA_BRICKS); P.put(c + dx, y + 1, z1 + 2, B.STAIRS_STONE + 3); }
    // Hall: pillars, patterned floor, torches, two chests.
    for (let z = cz - 6; z <= cz + 6; z++) for (let x = c - 6; x <= c + 6; x++) P.put(x, y, z, (x + z) % 2 ? B.TERRACOTTA_BRICKS : B.SANDSTONE);
    for (const [px, pz] of [[c - 3, cz - 3], [c + 3, cz - 3], [c - 3, cz + 3], [c + 3, cz + 3]]) { for (let k = 1; k <= 6; k++) P.put(px, y + k, pz, B.PILLAR); P.put(px, y + 1, pz + (pz < cz ? -1 : 1), SB.TORCH); }
    P.put(c - 6, y + 1, cz - 6, B.CHEST_SMALL); P.chestAt([c - 6, cz - 6], y + 1, 'temple');
    P.put(c + 6, y + 1, cz - 6, B.CHEST_SMALL); P.chestAt([c + 6, cz - 6], y + 1, 'temple');
    // Hidden vault under the middle, reached by a ladder.
    for (let z = cz - 2; z <= cz + 2; z++) for (let x = c - 2; x <= c + 2; x++) for (let k = -5; k <= -2; k++) {
      const shell = Math.abs(x - c) === 2 || Math.abs(z - cz) === 2 || k === -5;
      P.put(x, y + k, z, shell ? B.TERRACOTTA_BRICKS : B.AIR);
    }
    for (let k = -4; k <= 0; k++) P.put(c, y + k, cz + 1, k === 0 ? B.AIR : B.LADDER + 3);
    P.put(c, y - 1, cz + 2, B.TERRACOTTA_BRICKS);
    P.put(c - 1, y - 4, cz - 1, B.CHEST_SMALL); P.chestAt([c - 1, cz - 1], y - 4, 'temple');
    P.put(c + 1, y - 4, cz - 1, B.CHEST_SMALL); P.chestAt([c + 1, cz - 1], y - 4, 'temple');
    P.put(c, y - 4, cz - 1, B.GOLD_BLOCK); P.put(c, y - 2, cz, B.LANTERN_HANG);
  }

  function buildForestTemple(P, x0, y, z0, N, r) {
    const x1 = x0 + N - 1, z1 = z0 + N - 1, c = x0 + (N >> 1), cz = z0 + (N >> 1);
    for (let z = z0 - 1; z <= z1 + 1; z++) for (let x = x0 - 1; x <= x1 + 1; x++) { if (!P.inC(x, z)) continue; ground(P, x, z, y, B.COBBLE, y + 14); P.put(x, y, z, B.MOSS); }
    const mossy = (x, z, k) => { const q = P.hash(x * 3 + k, z); return q < 0.45 ? B.BRICKS_MOSSY : q < 0.75 ? B.COBBLE : q < 0.9 ? B.MOSS : B.BRICKS; };
    for (let t = 0; t < 4; t++) {
      const lo = t * 2, kh = t === 0 ? 5 : 2;
      for (let z = z0 + lo; z <= z1 - lo; z++) for (let x = x0 + lo; x <= x1 - lo; x++) {
        const shell = x === x0 + lo || x === x1 - lo || z === z0 + lo || z === z1 - lo;
        const base = t === 0 ? 0 : 5 + (t - 1) * 2;
        for (let k = 1; k <= kh; k++) {
          const yy = y + base + k;
          if (t === 0 && !shell && k < kh) P.put(x, yy, z, B.AIR);
          else P.put(x, yy, z, mossy(x, z, yy));
        }
      }
    }
    for (let k = 1; k <= 3; k++) for (let dx = -1; dx <= 1; dx++) P.put(c + dx, y + k, z1, B.AIR);
    for (let k = 1; k <= 3; k++) P.put(c, y + k, z1 + k - 4 + 4, B.AIR);
    P.put(c, y, z1 + 1, B.STAIRS_STONE + 3);
    P.put(c, y + 1, cz - 3, B.CHEST_SMALL); P.chestAt([c, cz - 3], y + 1, 'temple');
    P.put(c - 4, y + 1, cz - 4, B.COBWEB); P.put(c + 4, y + 3, cz + 2, B.COBWEB); P.put(c + 3, y + 1, cz - 4, SB.TORCH); P.put(c - 3, y + 1, cz - 4, SB.TORCH);
    P.put(c, y + 4, cz, B.LANTERN_HANG);
    const top = y + 12;
    P.put(c, top, cz, B.CHEST_SMALL); P.chestAt([c, cz], top, 'temple');
    P.put(c - 1, top, cz, SB.TORCH); P.put(c + 1, top, cz, SB.TORCH);
    // Steps up the front and vines of leaves.
    for (let k = 1; k <= 11; k++) { const z = z1 + 1 - Math.ceil(k * 0.75); if (k > 5) P.put(c, y + k, z, B.STAIRS_STONE + 3); }
    for (let i = 0; i < 26; i++) { const x = x0 + Math.floor(r() * N), z = z0 + Math.floor(r() * N), k = 2 + Math.floor(r() * 9); if (P.get(x, y + k, z) === B.AIR) P.put(x, y + k, z, B.JUNGLE_LEAF); }
  }

  function buildCamp(P, cx, cz, r) {
    const y = P.hAt(cx, cz);
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      const x = cx + dx, z = cz + dz;
      if (!P.inC(x, z) || dx * dx + dz * dz > 30) continue;
      const h = P.hAt(x, z);
      for (let k = 1; k <= 5; k++) { const id = P.get(x, h + k, z); if (PLANT.has(id)) P.put(x, h + k, z, B.AIR); }
    }
    P.put(cx, y + 1, cz, SB.CAMPFIRE);
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2]]) P.put(cx + dx, P.hAt(cx + dx, cz + dz) + 1, cz + dz, B.OAK_LOG);
    const colors = [0, 1, 3, 2, 6];
    const tents = [[-4, -3, 'z'], [3, -4, 'z'], [4, 3, 'x']];
    tents.forEach(([tx, tz, ax], i) => {
      const col = B.FLUFF + colors[(i + Math.floor(r() * 5)) % 5];
      for (let l = 0; l < 4; l++) for (let u = -1; u <= 1; u++) {
        const x = cx + tx + (ax === 'z' ? u : l), z = cz + tz + (ax === 'z' ? l : u);
        const h = P.hAt(cx + tx, cz + tz);
        ground(P, x, z, h + 1, B.LOAM, h + 3);
        if (u !== 0) P.put(x, h + 1, z, col);
        else { P.put(x, h + 2, z, col); P.put(x, h + 1, z, l === 3 ? col : l === 1 ? B.CARPET_COLOR + colors[i] : B.AIR); }
      }
    });
    const h1 = P.hAt(cx - 4, cz - 1);
    P.put(cx - 4, h1 + 1, cz - 1, B.CHEST_SMALL); P.chestAt([cx - 4, cz - 1], h1 + 1, 'camp');
    P.put(cx + 1, P.hAt(cx + 1, cz - 2) + 1, cz - 2, B.BARREL);
    P.put(cx - 1, P.hAt(cx - 1, cz + 3) + 1, cz + 3, B.CRATE_SMALL);
    const lx = cx + 2, lz = cz + 2, lh = P.hAt(lx, lz);
    P.put(lx, lh + 1, lz, B.FENCE); P.put(lx, lh + 2, lz, B.LANTERN);
  }

  function buildTower(P, cx, y, cz) {
    const top = y + 10;
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      const x = cx + dx, z = cz + dz;
      if (!P.inC(x, z)) continue;
      ground(P, x, z, P.hAt(x, z) + 1, B.COBBLE, 0);
      for (let yy = P.hAt(x, z) + 1; yy <= top + 3; yy++) P.put(x, yy, z, B.OAK_LOG);
    }
    for (let k = 3; k < 10; k += 3) for (let d = -1; d <= 1; d++) { P.put(cx + d, y + k, cz - 2, B.FENCE); P.put(cx + d, y + k, cz + 2, B.FENCE); P.put(cx - 2, y + k, cz + d, B.FENCE); P.put(cx + 2, y + k, cz + d, B.FENCE); }
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      P.put(x, top, z, B.PLANKS);
      if (edge) P.put(x, top + 1, z, B.FENCE);
      P.put(x, top + 4, z, edge ? B.SLAB_PLANK : B.PLANKS);
    }
    // Ladder up the north side on a log column.
    const lz = cz - 3, gh = P.hAt(cx, cz - 2);
    for (let yy = P.hAt(cx, cz - 2) + 1; yy < top; yy++) P.put(cx, yy, cz - 2, B.OAK_LOG);
    for (let yy = P.hAt(cx, lz) + 1; yy <= top + 1; yy++) P.put(cx, yy, lz, B.LADDER + 3);
    void gh;
    P.put(cx, top + 3, cz, B.LANTERN_HANG);
    P.put(cx + 1, top + 1, cz + 1, B.CHEST_SMALL); P.chestAt([cx + 1, cz + 1], top + 1, 'tower');
    P.put(cx - 1, top + 1, cz + 1, B.BARREL);
  }

  function buildArch(P, cx, y, cz, r) {
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, z = cz + dz;
      if (!P.inC(x, z) || dx * dx + dz * dz > 18) continue;
      const h = P.hAt(x, z);
      if (h <= sea) continue;
      const q = P.hash(x, z);
      P.put(x, h, z, q < 0.45 ? B.DARK_STONE : q < 0.6 ? B.OBSIDIAN : q < 0.8 ? B.GRAVEL : B.COBBLE);
      for (let k = 1; k <= 7; k++) if (PLANT.has(P.get(x, h + k, z))) P.put(x, h + k, z, B.AIR);
    }
    for (let u = -2; u <= 2; u++) for (let k = 0; k <= 6; k++) {
      const frame = Math.abs(u) === 2 || k === 0 || k === 6;
      if (!frame) continue;
      if (P.hash(cx + u * 7, k + cz) < 0.22 && k > 0) continue;
      P.put(cx + u, y + 1 + k, cz, P.hash(u, k * 5 + cz) < 0.2 ? B.DARK_STONE : B.OBSIDIAN);
    }
    P.put(cx + 3, y + 1, cz + 1, B.GOLD_BLOCK);
    P.put(cx - 3, y, cz - 2, B.LAVA);
    P.put(cx + 1, P.hAt(cx + 1, cz + 2) + 1, cz + 2, B.CHEST_SMALL); P.chestAt([cx + 1, cz + 2], P.hAt(cx + 1, cz + 2) + 1, 'arch');
    void r;
  }

  function buildHut(P, cx, y, cz) {
    const fy = y + 3, x0 = cx - 3, z0 = cz - 2, x1 = cx + 3, z1 = cz + 2;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { if (!P.inC(x, z)) continue; for (let yy = P.hAt(x, z) - 1; yy < fy; yy++) P.put(x, yy, z, B.MANGROVE_LOG); }
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      P.put(x, fy, z, B.MANGROVE_PLANKS);
      for (let k = 1; k <= 6; k++) P.put(x, fy + k, z, B.AIR);
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (edge) for (let k = 1; k <= 3; k++) P.put(x, fy + k, z, k === 2 && (x === cx || z === cz) ? B.PANE : B.MANGROVE_PLANKS);
    }
    for (let k = 1; k <= 2; k++) P.put(cx, fy + k, z1, B.AIR);
    for (let yy = P.hAt(cx, z1 + 1) + 1; yy <= fy; yy++) P.put(cx, yy, z1 + 1, B.LADDER + 2);
    roof(P, x0, z0, x1, z1, fy + 4, { flat: false, stair: B.STAIRS_PLANK, slab: B.SLAB_PLANK }, B.MANGROVE_PLANKS);
    P.put(x0 + 1, fy + 1, z0 + 1, SB.BREWING); P.put(x1 - 1, fy + 1, z0 + 1, B.BARREL); P.put(x1 - 1, fy + 1, z1 - 1, B.CHEST_SMALL); P.chestAt([x1 - 1, z1 - 1], fy + 1, 'witch');
    P.put(x0 + 1, fy + 1, z1 - 1, B.SHELF); P.put(cx, fy + 3, cz, B.LANTERN_HANG); P.put(cx, fy + 1, cz, B.CARPET_COLOR + 2);
  }

  function mineHub(P, mx, y, mz, sx, sz, hs) {
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = mx + dx, z = mz + dz;
      if (!P.inC(x, z) || y + 4 >= P.hAt(x, z) - 2) continue;
      for (let k = 0; k <= 3; k++) P.put(x, y + k, z, B.AIR);
      P.put(x, y - 1, z, B.PLANKS_DARK);
      if (Math.abs(dx) === 3 && Math.abs(dz) === 3) for (let k = 0; k <= 3; k++) P.put(x, y + k, z, B.OAK_LOG);
    }
    P.put(mx, y + 3, mz, B.LANTERN_HANG);
    P.put(mx - 2, y, mz - 2, B.CHEST_SMALL); P.chestAt([mx - 2, mz - 2], y, 'mine');
    P.put(mx + 2, y, mz - 2, B.CRATE_SMALL); P.put(mx - 2, y, mz + 2, B.BARREL); P.put(mx - 1, y, mz - 2, B.TABLE);
    // Shaft to the surface with a ladder and a little head frame.
    if (hs <= sea + 1) return;
    for (let yy = y; yy <= hs + 2; yy++) {
      P.put(sx, yy, sz, yy <= hs ? B.LADDER + 1 : B.AIR);
      if (yy <= hs + 1 && P.inC(sx + 1, sz)) { const id = P.get(sx + 1, yy, sz); if (id === B.AIR || id === B.WATER) P.put(sx + 1, yy, sz, B.PLANKS); }
    }
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = sx + dx, z = sz + dz, h = P.hAt(x, z);
      if (!P.inC(x, z)) continue;
      for (let k = 1; k <= 3; k++) P.put(x, h + k, z, B.OAK_LOG);
      P.put(x, Math.max(h, hs) + 4, z, B.PLANKS);
    }
    for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1]]) P.put(sx + dx, hs + 4, sz + dz, B.PLANKS);
    P.put(sx, hs + 3, sz, B.LANTERN_HANG);
  }

  function mineTunnel(P, g, y, idx) {
    const dx = Math.sign(g.bx - g.ax), dz = Math.sign(g.bz - g.az), len = Math.max(Math.abs(g.bx - g.ax), Math.abs(g.bz - g.az));
    const px = dz, pz = dx;    // perpendicular
    const ORES = [B.COAL_ORE, B.COAL_ORE, B.COAL_ORE, B.IRON_ORE, B.IRON_ORE, B.COPPER_ORE, B.GOLD_ORE, y < 18 ? B.DIAMOND_ORE : B.IRON_ORE];
    for (let s = 0; s <= len; s++) {
      const cx = g.ax + dx * s, cz = g.az + dz * s;
      for (let w = -2; w <= 2; w++) {
        const x = cx + px * w, z = cz + pz * w;
        if (!P.inC(x, z)) continue;
        if (y + 5 >= P.hAt(x, z) - 1) continue;    // never break the surface or a sea floor
        const q = P.hash(x * 7 + y, z * 3);
        if (Math.abs(w) === 2) {
          for (let k = 0; k <= 2; k++) if (P.get(x, y + k, z) === B.STONE && P.hash(x + k * 31, z - k * 17) < 0.11) P.put(x, y + k, z, ORES[Math.floor(q * ORES.length)]);
          continue;
        }
        for (let k = 0; k <= 2; k++) P.put(x, y + k, z, B.AIR);
        const fl = P.get(x, y - 1, z);
        if (fl === B.AIR || fl === B.LAVA || fl === B.WATER || w === 0) P.put(x, y - 1, z, w === 0 ? B.PLANKS_DARK : B.PLANKS);
        if (P.get(x, y + 3, z) === B.STONE && q < 0.08) P.put(x, y + 3, z, ORES[Math.floor(P.hash(z, x) * ORES.length)]);
        // Supports every 4 blocks: posts, a beam, sometimes a lantern.
        if (s % 4 === 2) {
          if (w !== 0) { P.put(x, y, z, B.FENCE); P.put(x, y + 1, z, B.FENCE); }
          P.put(x, y + 2, z, B.PLANKS);
          if (w === 0 && s % 8 === 2) P.put(x, y + 1, z, B.LANTERN_HANG);
        } else if (w !== 0 && s % 4 === 0 && q < 0.04) P.put(x, y + 2, z, B.COBWEB);
        else if (w !== 0 && s % 4 === 0 && q > 0.985) P.put(x, y, z, B.CRATE_SMALL);
      }
      if (s === Math.floor(len * 0.6) && P.hash(idx, g.ax + g.az) < 0.6) {
        const x = cx + px, z = cz + pz;
        if (P.inC(x, z) && y + 5 < P.hAt(x, z) - 1) { P.put(x, y, z, B.CHEST_SMALL); P.chestAt([x, z], y, 'mine'); }
      }
    }
  }

  return { forColumn, busy: (x0, z0, x1, z1) => nearBig(x0, z0, x1, z1) };
}
