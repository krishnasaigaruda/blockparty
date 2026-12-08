// Endless Survival terrain, one 16 x sy x 16 column at a time (for
// ChunkedWorld). Same look as terrain.js (the fixed-size generator Dino
// Survival and old saved worlds still use), plus more biomes (jungle, swamp,
// savanna, cherry grove, badlands, mushroom fields, taiga, ice spikes),
// ponds and lava pools, deep lava pockets and springs on cliffs and cave walls.
//
// Everything is deterministic per column from the seed, so any column can be
// generated (or regenerated) alone, in any order, on any machine:
//  - height and biome are pure noise functions of (x, z);
//  - per-cell randomness comes from a hash of (x, z);
//  - features that span several columns (trees, ore veins, caves, ruins,
//    ponds) are decided from a seed of the cell / chunk / region they start
//    in, using only pure inputs, and each column simulates every feature that
//    can reach it but writes only its own cells.
import { B } from '../../engine/world/blocks.js';
import { mulberry32, noise2, tree, jungleTree } from '../../game/worldgen.js';
import { BIOME, cottage, shrine, spruce } from './terrain.js';
import { createStructures } from './structures.js';

const NS = 3.4;
const smooth = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

// 32-bit hash of up to three ints -> [0, 1) or an int seed.
function hashInt(a, b, c) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 15)) >>> 0;
}
const hash01 = (a, b, c) => hashInt(a, b, c) / 4294967296;

const M = 4;                 // margin of columns around a chunk for trees
const W = 16 + 2 * M;
const M2 = 7;                // wider ring checked only for big trees
const RUIN_REGION = 64;
const POND_REGION = 40;
const LAKE_REGION = 96;      // deep water (gen 3): at most one lake per 96 x 96 region
const RUIN_OK = [BIOME.PLAINS, BIOME.FOREST, BIOME.DESERT, BIOME.SNOW, BIOME.TAIGA, BIOME.SAVANNA, BIOME.CHERRY];
const POND_CHANCE = { [BIOME.PLAINS]: 0.5, [BIOME.FOREST]: 0.45, [BIOME.TAIGA]: 0.45, [BIOME.CHERRY]: 0.5, [BIOME.JUNGLE]: 0.45, [BIOME.MUSHROOM]: 0.4, [BIOME.SAVANNA]: 0.35, [BIOME.SNOW]: 0.25, [BIOME.DESERT]: 0.18, [BIOME.BADLANDS]: 0.25, [BIOME.MOUNTAIN]: 0.2 };
const LAVA_CHANCE = { [BIOME.DESERT]: 0.4, [BIOME.BADLANDS]: 0.45, [BIOME.SAVANNA]: 0.15, [BIOME.MOUNTAIN]: 0.3 };
const BANDS = [B.TERRACOTTA, B.TERRA_ORANGE, B.TERRA_CREAM, B.TERRACOTTA, B.TERRA_BROWN, B.TERRA_ORANGE, B.TERRACOTTA, B.TERRA_CREAM, B.RED_SAND, B.TERRA_ORANGE];

// Savanna tree: a trunk that leans off to one side and a flat, wide crown.
function acacia(w, x, y, z, r) {
  const h = 4 + Math.floor(r() * 2), dir = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)];
  let X = x, Z = z, Y = y;
  for (let i = 0; i < h; i++) { w.put(X, Y, Z, B.ACACIA_LOG); if (i >= h - 2) { X += dir[0]; Z += dir[1]; } Y++; }
  w.put(X, Y - 1, Z, B.ACACIA_LOG);
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    if (Math.abs(dx) + Math.abs(dz) > 4) continue;
    if (!w.get(X + dx, Y, Z + dz)) w.put(X + dx, Y, Z + dz, B.ACACIA_LEAF);
    if (Math.abs(dx) + Math.abs(dz) <= 2 && !w.get(X + dx, Y + 1, Z + dz)) w.put(X + dx, Y + 1, Z + dz, B.ACACIA_LEAF);
  }
}
// Giant mushroom: a pale stem with a red dome or a flat brown cap.
function giantShroom(w, x, y, z, r) {
  const h = 4 + Math.floor(r() * 3), red = r() < 0.5;
  for (let i = 0; i < h; i++) w.put(x, y + i, z, B.MUSH_STEM);
  const cap = red ? B.CAP_RED : B.CAP_BROWN, top = y + h;
  if (red) {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      w.put(x + dx, top, z + dz, cap);
      if (Math.abs(dx) === 2 || Math.abs(dz) === 2) { w.put(x + dx, top - 1, z + dz, cap); w.put(x + dx, top - 2, z + dz, cap); }
    }
  } else {
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) + Math.abs(dz) <= 4) w.put(x + dx, top, z + dz, cap);
  }
}

export function createChunkTerrain(world, seed, o = {}) {
  const sea = o.sea ?? 30, sy = world.sy;
  const bs = o.biomeScale ?? 1;          // < 1 = bigger biomes (Raid uses 0.33)
  const nC = noise2(seed * 7 + 1), nH = noise2(seed * 7 + 2), nR = noise2(seed * 7 + 3);
  const nT = noise2(seed * 7 + 4), nW = noise2(seed * 7 + 5), nD = noise2(seed * 7 + 6), nV = noise2(seed * 7 + 8);
  const S = seed | 0;
  // Gen 3 worlds (o.deep): deeper oceans, rivers, lakes and deeper ponds.
  // Older saved worlds keep shallow water so new chunks still match theirs.
  const deep = !!o.deep;
  const nRv = noise2(seed * 7 + 11);
  const structs = createStructures({ S, sea, shape: (x, z) => shapeC(x, z), hashInt });

  // Height (top solid y) and biome at a column.
  const shape = (x, z) => {
    const c = nC(x, z, 3, 0.0055) * NS;
    const hl = nH(x, z, 4, 0.018) * NS;
    const rg = nR(x, z, 4, 0.008) * NS;
    const fine = nD(x, z, 2, 0.06) * NS;
    const mount = Math.max(0, rg - 0.04) * smooth(-0.35, 0.1, c);
    let h = sea + 4 + c * 15 + hl * (4 + 4 * smooth(-0.2, 0.6, c)) + fine * 1.2 + Math.pow(mount, 1.35) * 54;
    // Deeper seas: the sea floor drops away faster past the shallows.
    if (deep && h < sea - 1) h = sea - 1 - (sea - 1 - h) * 1.8;
    const t0 = nT(x, z, 3, 0.0075 * bs) * NS;
    const hum = nW(x, z, 3, 0.008 * bs) * NS;
    const v = nV(x, z, 2, 0.006 * bs) * NS;
    // Wet, warm lowlands sink to the waterline (swamps).
    const sw = smooth(0.28, 0.42, hum) * smooth(0.0, 0.12, t0) * smooth(sea + 9, sea + 4, h);
    if (sw > 0) h += (sea - 0.3 + fine * 1.6 - h) * sw;
    // Hot, dry badlands rise in stepped mesas.
    const bd = smooth(0.3, 0.42, t0) * smooth(0.0, -0.12, hum) * smooth(-0.1, -0.25, v);
    if (bd > 0 && h > sea + 2) h += Math.floor(Math.max(0, bd * (9 + hl * 9)) / 3) * 3;
    // Rivers: winding lines where a noise crosses zero, cut through the
    // lowlands down to 2-4 blocks under the sea level (they fade out in hills).
    if (deep && sw < 0.5) {
      const rv = Math.abs(nRv(x, z, 3, 0.0032) * NS);
      const k = smooth(0.075, 0.03, rv) * smooth(sea + 14, sea + 6, h);
      if (k > 0) {
        const bed = sea - 1 - 3 * smooth(0.03, 0.0, rv);
        if (bed < h) h += (bed - h) * k;
      }
    }
    h = Math.max(deep ? 6 : 3, Math.min(sy - 16, Math.round(h)));
    const temp = t0 - Math.max(0, h - (sea + 22)) * 0.04;
    let bio;
    if (sw > 0.5 && h >= sea - 2 && h <= sea + 3) bio = BIOME.SWAMP;
    else if (h <= sea) bio = BIOME.OCEAN;
    else if (h <= sea + 1 && temp > -0.45) bio = BIOME.BEACH;
    else if (bd > 0.5) bio = BIOME.BADLANDS;
    else if (h > sea + 27 + hl * 2) bio = BIOME.MOUNTAIN;
    else if (v > 0.5 && hum > 0.05 && h < sea + 14) bio = BIOME.MUSHROOM;
    else if (temp < -0.3) bio = v > 0.18 ? BIOME.ICE_SPIKES : BIOME.SNOW;
    else if (temp < -0.12) bio = BIOME.TAIGA;
    else if (temp > 0.25 && hum < 0.05) bio = BIOME.DESERT;
    else if (temp > 0.1 && hum < -0.05) bio = BIOME.SAVANNA;
    else if (hum > 0.25 && temp > 0.12) bio = BIOME.JUNGLE;
    else if (hum > 0.0) bio = v < -0.28 ? BIOME.CHERRY : BIOME.FOREST;
    else bio = BIOME.PLAINS;
    return (h << 4) | bio;
  };
  // Small cache for the HUD / spawning queries (height(), biome()).
  const cache = new Map();
  const shapeC = (x, z) => {
    x = Math.floor(x); z = Math.floor(z);
    const k = z * 65536 + x;
    let v = cache.get(k);
    if (v === undefined) { if (cache.size > 8192) cache.clear(); v = shape(x, z); cache.set(k, v); }
    return v;
  };
  const heightAt = (x, z) => shapeC(x, z) >> 4;
  const biomeAt = (x, z) => shapeC(x, z) & 15;

  // Surface block of a column (pure).
  const surf = (x, z, h, bio) => {
    switch (bio) {
      case BIOME.OCEAN: return { top: h < sea - 6 ? (hash01(x, z, S + 2) < 0.5 ? B.GRAVEL : B.SAND) : B.SAND, sub: B.SAND, subDepth: 3, deep: B.STONE };
      case BIOME.BEACH: return { top: B.SAND, sub: B.SAND, subDepth: 3, deep: B.STONE };
      case BIOME.DESERT: return { top: B.SAND, sub: B.SAND, subDepth: 4, deep: B.SANDSTONE };
      case BIOME.SNOW: case BIOME.ICE_SPIKES: return { top: B.SNOW, sub: B.LOAM, subDepth: 3, deep: B.STONE };
      case BIOME.MOUNTAIN: return { top: h > sea + 40 ? B.SNOW : (hash01(x, z, S + 2) < 0.12 ? B.GRAVEL : B.STONE), sub: B.STONE, subDepth: 3, deep: B.STONE };
      case BIOME.SWAMP: return { top: h <= sea ? B.MUD : (hash01(x, z, S + 2) < 0.2 ? B.MUD : B.TURF), sub: B.LOAM, subDepth: 3, deep: B.STONE };
      case BIOME.BADLANDS: return { top: B.RED_SAND, sub: B.RED_SAND, subDepth: 2, deep: 'bands' };
      case BIOME.MUSHROOM: return { top: B.MYCELIUM, sub: B.LOAM, subDepth: 3, deep: B.STONE };
      case BIOME.TAIGA: return { top: hash01(x, z, S + 2) < 0.35 ? B.PODZOL : B.TURF, sub: B.LOAM, subDepth: 3, deep: B.STONE };
      default: return { top: B.TURF, sub: B.LOAM, subDepth: 3, deep: B.STONE };
    }
  };

  // Ruins: at most one per 64 x 64 region, decided from pure inputs.
  const ruinCache = new Map();
  const ruinOf = (rx, rz) => {
    const k = rz * 4096 + rx;
    if (ruinCache.has(k)) return ruinCache.get(k);
    let res = null;
    const r = mulberry32(hashInt(rx, rz, S + 555));
    if (r() < 0.55) {
      for (let t = 0; t < 6 && !res; t++) {
        const x0 = rx * RUIN_REGION + 8 + Math.floor(r() * (RUIN_REGION - 25));
        const z0 = rz * RUIN_REGION + 8 + Math.floor(r() * (RUIN_REGION - 25));
        const bio = biomeAt(x0 + 4, z0 + 4);
        if (!RUIN_OK.includes(bio)) continue;
        let lo = 999, hi = -1;
        for (let z = z0; z < z0 + 9; z += 2) for (let x = x0; x < x0 + 9; x += 2) { const h = shape(x, z) >> 4; lo = Math.min(lo, h); hi = Math.max(hi, h); }
        if (hi - lo > 3 || lo <= sea + 1) continue;
        if (structs.busy(x0 - 4, z0 - 4, x0 + 13, z0 + 13)) continue;
        res = { x0, z0, y: Math.round((lo + hi) / 2), bio, x: x0 + 4, z: z0 + 4 };
      }
    }
    if (ruinCache.size > 2048) ruinCache.clear();
    ruinCache.set(k, res);
    return res;
  };
  const ruinNear = (x, z) => {
    for (let rz = Math.floor((z - 12) / RUIN_REGION); rz <= Math.floor((z + 2) / RUIN_REGION); rz++) for (let rx = Math.floor((x - 12) / RUIN_REGION); rx <= Math.floor((x + 2) / RUIN_REGION); rx++) {
      const ru = ruinOf(rx, rz);
      if (ru && x >= ru.x0 - 2 && x <= ru.x0 + 11 && z >= ru.z0 - 2 && z <= ru.z0 + 11) return true;
    }
    return false;
  };

  // Ponds and surface lava pools: at most one per 40 x 40 region. The water
  // level is the lowest ground around the pool, so it never spills.
  const pondCache = new Map();
  const pondOf = (rx, rz) => {
    const k = rz * 4096 + rx;
    if (pondCache.has(k)) return pondCache.get(k);
    let res = null;
    const r = mulberry32(hashInt(rx, rz, S + 3131));
    const roll = r();
    const cx = rx * POND_REGION + 9 + Math.floor(r() * (POND_REGION - 18)), cz = rz * POND_REGION + 9 + Math.floor(r() * (POND_REGION - 18));
    const ax = 2 + Math.floor(r() * 4), az = 2 + Math.floor(r() * 4), dr = r(), lr = r();
    const bio = biomeAt(cx, cz);
    if (roll < (POND_CHANCE[bio] ?? 0)) {
      let lo = 999, hi = -1;
      for (let dz = -az - 1; dz <= az + 1; dz++) for (let dx = -ax - 1; dx <= ax + 1; dx++) {
        if ((dx / (ax + 1)) ** 2 + (dz / (az + 1)) ** 2 > 1) continue;
        const h = shapeC(cx + dx, cz + dz) >> 4;
        lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      const lava = lr < (LAVA_CHANCE[bio] ?? 0.03);
      if (hi - lo <= 3 && lo > sea + 1 && !structs.busy(cx - ax - 3, cz - az - 3, cx + ax + 3, cz + az + 3) && !ruinNear(cx, cz)) {
        res = { cx, cz, ax, az, level: lo, depth: lava ? 1 + Math.floor(dr * 2) : deep ? 2 + Math.floor(dr * 3) : 1 + Math.floor(dr * 3), lava };
      }
    }
    if (pondCache.size > 4096) pondCache.clear();
    pondCache.set(k, res);
    return res;
  };
  // Lakes (gen 3 only): big, 4-8 deep in the middle, the bottom sloping up
  // to the shore, sand and gravel underfoot. Same rules as ponds.
  const LAKE_CHANCE = { [BIOME.PLAINS]: 0.55, [BIOME.FOREST]: 0.5, [BIOME.TAIGA]: 0.5, [BIOME.CHERRY]: 0.45, [BIOME.SNOW]: 0.35, [BIOME.SAVANNA]: 0.3, [BIOME.JUNGLE]: 0.4, [BIOME.MUSHROOM]: 0.3 };
  const lakeOf = (rx, rz) => {
    const k = rz * 4096 + rx;
    if (pondCache.has('L' + k)) return pondCache.get('L' + k);
    let res = null;
    const r = mulberry32(hashInt(rx, rz, S + 7177));
    const roll = r();
    const cx = rx * LAKE_REGION + 18 + Math.floor(r() * (LAKE_REGION - 36)), cz = rz * LAKE_REGION + 18 + Math.floor(r() * (LAKE_REGION - 36));
    const ax = 6 + Math.floor(r() * 8), az = 6 + Math.floor(r() * 8), dr = r();
    const bio = biomeAt(cx, cz);
    if (deep && roll < (LAKE_CHANCE[bio] ?? 0)) {
      let lo = 999, hi = -1;
      for (let dz = -az - 1; dz <= az + 1; dz += 2) for (let dx = -ax - 1; dx <= ax + 1; dx += 2) {
        if ((dx / (ax + 1)) ** 2 + (dz / (az + 1)) ** 2 > 1) continue;
        const h = shapeC(cx + dx, cz + dz) >> 4;
        lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      // The water level is the lowest ground on the rim.
      let rim = 999;
      for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; rim = Math.min(rim, shapeC(cx + Math.round(Math.cos(t) * (ax + 1)), cz + Math.round(Math.sin(t) * (az + 1))) >> 4); }
      if (hi - lo <= 6 && rim > sea + 1 && !structs.busy(cx - ax - 3, cz - az - 3, cx + ax + 3, cz + az + 3) && !ruinNear(cx, cz)) {
        res = { cx, cz, ax, az, level: Math.min(rim, lo + 2), depth: 4 + Math.floor(dr * 5), lava: false, lake: true };
      }
    }
    pondCache.set('L' + k, res);
    return res;
  };
  const pondsIn = (x0, z0, x1, z1) => {
    const out = [];
    for (let rz = Math.floor((z0 - 8) / POND_REGION); rz <= Math.floor((z1 + 8) / POND_REGION); rz++) for (let rx = Math.floor((x0 - 8) / POND_REGION); rx <= Math.floor((x1 + 8) / POND_REGION); rx++) {
      const p = pondOf(rx, rz);
      if (p && p.cx + p.ax >= x0 && p.cx - p.ax <= x1 && p.cz + p.az >= z0 && p.cz - p.az <= z1) out.push(p);
    }
    if (deep) for (let rz = Math.floor((z0 - 16) / LAKE_REGION); rz <= Math.floor((z1 + 16) / LAKE_REGION); rz++) for (let rx = Math.floor((x0 - 16) / LAKE_REGION); rx <= Math.floor((x1 + 16) / LAKE_REGION); rx++) {
      const p = lakeOf(rx, rz);
      if (p && p.cx + p.ax >= x0 && p.cx - p.ax <= x1 && p.cz + p.az >= z0 && p.cz - p.az <= z1) out.push(p);
    }
    return out;
  };
  const inPond = (p, x, z) => ((x - p.cx) / p.ax) ** 2 + ((z - p.cz) / p.az) ** 2 <= 1;
  const pondAt = (x, z) => { for (const p of pondsIn(x, z, x, z)) if (inPond(p, x, z)) return p; return null; };

  const loot = new Set();
  const ruins = [];
  const lootKind = new Map();     // chest key -> loot theme (structures)
  const villages = [], vseen = new Set();
  const springs = [];             // spring source blocks to start flowing (host fluids)

  // ------------------------------------------------------------ one column
  function fill(data, cx, cz) {
    const X0 = cx * 16, Z0 = cz * 16;
    const H = new Int16Array(W * W), BIO = new Uint8Array(W * W), PW = new Int16Array(W * W);
    for (let lz = 0; lz < W; lz++) for (let lx = 0; lx < W; lx++) {
      const v = shape(X0 - M + lx, Z0 - M + lz);
      H[lz * W + lx] = v >> 4; BIO[lz * W + lx] = v & 15;
    }
    const at = (x, z) => (z - Z0 + M) * W + (x - X0 + M);   // x, z within the margin
    const inM = (x, z) => x >= X0 - M && x < X0 + 16 + M && z >= Z0 - M && z < Z0 + 16 + M;
    const inC = (x, z) => x >= X0 && x < X0 + 16 && z >= Z0 && z < Z0 + 16;
    const L = (x, y, z) => (y << 8) | ((z - Z0) << 4) | (x - X0);
    const get = (x, y, z) => (inC(x, z) && y >= 0 && y < sy ? data[L(x, y, z)] : B.AIR);
    const put = (x, y, z, id) => { if (inC(x, z) && y >= 0 && y < sy) data[L(x, y, z)] = id; };
    const clip = { sx: world.sx, sy, sz: world.sz, get, put };
    const hAt = (x, z) => (inM(x, z) ? H[at(x, z)] : shape(x, z) >> 4);
    const pwAt = (x, z) => (inM(x, z) ? PW[at(x, z)] : 0);
    const ponds = pondsIn(X0 - M, Z0 - M, X0 + 15 + M, Z0 + 15 + M);
    const lavaPond = new Set();

    // -------------------------------------------------- ponds (shape the ground first)
    const orig = H.slice();
    for (const p of ponds) {
      for (let z = Math.max(Z0 - M, p.cz - p.az); z <= Math.min(Z0 + 15 + M, p.cz + p.az); z++) for (let x = Math.max(X0 - M, p.cx - p.ax); x <= Math.min(X0 + 15 + M, p.cx + p.ax); x++) {
        const e = ((x - p.cx) / p.ax) ** 2 + ((z - p.cz) / p.az) ** 2;
        if (e > 1) continue;
        const i = at(x, z);
        // Lakes: a bowl that slopes up to the shore; ponds: a shallow dish.
        const d = p.lake ? Math.max(1, Math.round(p.depth * Math.sqrt(1 - e) + 0.3)) : Math.max(1, Math.round(p.depth * (deep ? Math.sqrt(1 - e) : 1 - e) + 0.4));
        H[i] = Math.min(H[i], p.level - d);
        PW[i] = p.level;
        if (p.lava) lavaPond.add(i);
      }
    }

    // -------------------------------------------------- columns
    for (let z = Z0; z < Z0 + 16; z++) for (let x = X0; x < X0 + 16; x++) {
      const i = at(x, z), h = H[i], bio = BIO[i], pw = PW[i];
      const s = surf(x, z, orig[i], bio);
      put(x, 0, z, B.BEDROCK);
      const b1 = hash01(x, z, S + 1) < 0.5;
      if (b1) put(x, 1, z, B.BEDROCK);
      const band = Math.floor(hash01(x >> 3, z >> 3, S + 9) * 3);
      for (let y = b1 ? 2 : 1; y <= h; y++) {
        let id;
        if (y === h) id = pw ? (lavaPond.has(i) ? B.STONE : (hash01(x, z, S + 12) < 0.6 ? B.SAND : B.GRAVEL)) : s.top;
        else if (pw && deep && !lavaPond.has(i) && y > h - 3) id = B.SAND;   // sandy beds under deep water
        else if (deep && h < sea - 1 && y > h - 3 && !pw) id = B.SAND;   // river and sea beds
        else if (y > h - s.subDepth) id = s.sub;
        else if (s.deep === B.SANDSTONE && y > h - s.subDepth - 3) id = B.SANDSTONE;
        else if (s.deep === 'bands' && y > h - s.subDepth - 22) id = BANDS[(y + band) % BANDS.length];
        else id = B.STONE;
        put(x, y, z, id);
      }
      if (pw) for (let y = h + 1; y <= pw; y++) put(x, y, z, lavaPond.has(i) ? B.LAVA : B.WATER);
      const frozen = bio === BIOME.SNOW || bio === BIOME.ICE_SPIKES;
      for (let y = h + 1; y <= sea; y++) put(x, y, z, y === sea && frozen ? B.ICE : B.WATER);
      if (pw && frozen && !lavaPond.has(i)) put(x, pw, z, B.ICE);
      // Frozen seas next to snow.
      if (bio === BIOME.OCEAN && get(x, sea, z) === B.WATER) {
        for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) { const nb = BIO[at(x + dx, z + dz)]; if (nb === BIOME.SNOW || nb === BIOME.ICE_SPIKES) { put(x, sea, z, B.ICE); break; } }
      }
    }

    // -------------------------------------------------- ore veins
    const VEINS = [
      [B.LOAM, 900, 12, 24, 4, 70], [B.GRAVEL, 1000, 10, 20, 4, 70], [B.COAL_ORE, 330, 6, 14, 5, 90],
      [B.IRON_ORE, 560, 4, 9, 4, sea + 20], [B.GOLD_ORE, 2000, 3, 7, 3, sea - 4],
      [B.DIAMOND_ORE, 3800, 2, 6, 2, 15], [B.EMERALD_ORE, 6000, 1, 2, 4, sea + 50],
      [B.COPPER_ORE, 700, 4, 10, 6, sea + 30], [B.QUARTZ_ORE, 2400, 3, 7, 4, sea],
      [B.RUBY_ORE, 5200, 1, 4, 2, 18], [B.SAPPHIRE_ORE, 5200, 1, 4, 2, 18], [B.AMETHYST, 4200, 3, 8, 3, 26],
    ];
    for (let t = 0; t < VEINS.length; t++) {
      const [id, div, s0, s1, ymin, ymax] = VEINS[t];
      const per = 256 / div;
      for (let ocz = cz - 2; ocz <= cz + 2; ocz++) for (let ocx = cx - 2; ocx <= cx + 2; ocx++) {
        const r = mulberry32(hashInt(ocx, ocz, S * 31 + t * 7919 + 13));
        const count = Math.floor(per) + (r() < per - Math.floor(per) ? 1 : 0);
        const mx = ocx * 16 + 8, mz = ocz * 16 + 8;
        for (let i = 0; i < count; i++) {
          let x = ocx * 16 + Math.floor(r() * 16), z = ocz * 16 + Math.floor(r() * 16);
          const top = Math.min(ymax, hAt(x, z) - 3);
          const ry = r(), rn = r();
          if (top <= ymin) continue;
          let y = Math.floor(ymin + ry * (top - ymin));
          const n = s0 + Math.floor(rn * (s1 - s0 + 1));
          for (let k = 0; k < n; k++) {
            if (Math.abs(x - mx) > 24 || Math.abs(z - mz) > 24) break;
            if (inC(x, z) && get(x, y, z) === B.STONE) put(x, y, z, id);
            const d = Math.floor(r() * 6);
            if (d === 0) x++; else if (d === 1) x--; else if (d === 2) z++; else if (d === 3) z--; else if (d === 4) y++; else y--;
          }
        }
      }
    }

    // -------------------------------------------------- caves
    const wet = (x, y, z) => y > hAt(x, z) && (y <= sea || y <= pwAt(x, z));
    const carve = (fx, fy, fz, rad) => {
      const R = Math.ceil(rad);
      if (fx + R < X0 || fx - R >= X0 + 16 || fz + R < Z0 || fz - R >= Z0 + 16) return;
      for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy * 1.6 + dz * dz > rad * rad) continue;
        const x = Math.floor(fx + dx), y = Math.floor(fy + dy), z = Math.floor(fz + dz);
        if (!inC(x, z) || y < 2 || y >= sy) continue;
        const id = data[L(x, y, z)];
        if (id === B.BEDROCK || id === B.WATER || id === B.ICE || id === B.LAVA || id === B.AIR) continue;
        const h = H[at(x, z)];
        if ((h <= sea + 1 || PW[at(x, z)]) && y >= h - 3) continue;   // never open caves under water or beaches
        if (wet(x, y + 1, z) || wet(x + 1, y, z) || wet(x - 1, y, z) || wet(x, y, z + 1) || wet(x, y, z - 1)) continue;
        data[L(x, y, z)] = y <= 6 ? B.LAVA : B.AIR;
      }
    };
    for (let ocz = cz - 3; ocz <= cz + 3; ocz++) for (let ocx = cx - 3; ocx <= cx + 3; ocx++) {
      const r = mulberry32(hashInt(ocx, ocz, S * 17 + 99));
      const worms = Math.floor(0.27 + r());
      const mx = ocx * 16 + 8, mz = ocz * 16 + 8;
      for (let i = 0; i < worms; i++) {
        let x = ocx * 16 + r() * 16, z = ocz * 16 + r() * 16;
        const h0 = hAt(Math.floor(x), Math.floor(z));
        let y = 6 + r() * Math.max(2, h0 - 8);
        let yaw = r() * Math.PI * 2, pitch = (r() - 0.5) * 0.7;
        const len = 50 + Math.floor(r() * 150), rad0 = 1.25 + r() * 1.5;
        const ph = hashInt(ocx, ocz, i) % 64;
        for (let s = 0; s < len; s++) {
          x += Math.cos(yaw) * Math.cos(pitch);
          z += Math.sin(yaw) * Math.cos(pitch);
          y += Math.sin(pitch);
          yaw += (r() - 0.5) * 0.4;
          pitch = Math.max(-0.7, Math.min(0.7, pitch * 0.92 + (r() - 0.5) * 0.28));
          if (y < 5) pitch = Math.abs(pitch) + 0.05;
          if (Math.abs(x - mx) > 40 || Math.abs(z - mz) > 40) break;
          const rad = rad0 * (0.75 + 0.45 * Math.sin(s * 0.13 + ph));
          carve(x, y, z, rad);
          if (r() < 0.006) carve(x, y, z, rad0 * 2.4);
        }
      }
    }

    // -------------------------------------------------- deep lava pockets
    for (let ocz = cz - 1; ocz <= cz + 1; ocz++) for (let ocx = cx - 1; ocx <= cx + 1; ocx++) {
      const r = mulberry32(hashInt(ocx, ocz, S + 6161));
      if (r() > 0.1) continue;
      const px = ocx * 16 + Math.floor(r() * 16), pz = ocz * 16 + Math.floor(r() * 16), py = 9 + Math.floor(r() * 12);
      const ax = 3 + r() * 3, az = 3 + r() * 3, ay = 2 + r() * 1.5;
      if (py > hAt(px, pz) - 10) continue;
      for (let z = Math.max(Z0, Math.floor(pz - az)); z <= Math.min(Z0 + 15, Math.ceil(pz + az)); z++) for (let x = Math.max(X0, Math.floor(px - ax)); x <= Math.min(X0 + 15, Math.ceil(px + ax)); x++) {
        for (let y = Math.floor(py - ay); y <= Math.ceil(py + ay); y++) {
          if (((x - px) / ax) ** 2 + ((y - py) / ay) ** 2 + ((z - pz) / az) ** 2 > 1) continue;
          const id = data[L(x, y, z)];
          if (id === B.BEDROCK || id === B.WATER || y < 2) continue;
          data[L(x, y, z)] = y <= py ? B.LAVA : B.AIR;
        }
      }
    }

    // -------------------------------------------------- springs on cliffs and cave walls
    {
      const r = mulberry32(hashInt(cx, cz, S + 4545));
      let made = 0;
      const solid = (id) => id !== B.AIR && id !== B.WATER && id !== B.LAVA && id !== B.ICE;
      for (let t = r() < 0.5 ? 0 : 99; t < 12 && made < 1; t++) {
        const x = X0 + 1 + Math.floor(r() * 14), z = Z0 + 1 + Math.floor(r() * 14);
        const top = H[at(x, z)];
        const y = 6 + Math.floor(r() * Math.max(1, top - 7)), lavaRoll = r();
        if (!solid(get(x, y, z)) || !solid(get(x, y + 1, z)) || !solid(get(x, y - 1, z))) continue;
        let open = 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (get(x + dx, y, z + dz) === B.AIR) open++;
        if (open !== 1) continue;
        const lava = y < 26 && lavaRoll < 0.35;
        put(x, y, z, lava ? B.LAVA : B.WATER);
        springs.push([x, y, z]);
        made++;
      }
    }

    // -------------------------------------------------- plants & trees
    const free = (x, y, z) => get(x, y, z) === B.AIR;
    for (let z = Z0 - M2; z < Z0 + 16 + M2; z++) for (let x = X0 - M2; x < X0 + 16 + M2; x++) {
      const k = hash01(x, z, S + 3);
      const ring = !inM(x, z);
      // Out past the margin only the big trees (jungle giants, acacias) can reach us.
      if (ring && k >= 0.012) continue;
      let h, bio;
      if (ring) { const v = shapeC(x, z); h = v >> 4; bio = v & 15; if (bio !== BIOME.JUNGLE && bio !== BIOME.SAVANNA) continue; if (pondAt(x, z)) continue; }
      else { h = H[at(x, z)]; bio = BIO[at(x, z)]; if (PW[at(x, z)]) { if (inC(x, z) && !lavaPond.has(at(x, z)) && k < 0.07 && get(x, PW[at(x, z)] + 1, z) === B.AIR && get(x, PW[at(x, z)], z) === B.WATER) put(x, PW[at(x, z)] + 1, z, B.LILY_PAD); continue; } }
      const top = surf(x, z, h, bio).top;
      const here = inC(x, z);
      const tr = () => mulberry32(hashInt(x, z, S + 7));
      // Trees: decided from pure inputs only (they can reach other columns).
      if (top === B.TURF && bio === BIOME.PLAINS && k < 0.0035) { const r = tr(); tree(clip, x, h + 1, z, r, r() < 0.35 ? { log: B.ACACIA_LOG, leaf: B.ACACIA_LEAF } : {}); continue; }
      if (top === B.TURF && bio === BIOME.FOREST && k < 0.042) {
        const r = tr(), q = r();
        tree(clip, x, h + 1, z, r, q < 0.5 ? {} : q < 0.78 ? { log: B.LOG, leaf: B.LEAF, h: 5 + Math.floor(r() * 3) } : q < 0.88 ? { log: B.CHERRY_LOG, leaf: B.CHERRY_LEAF } : { log: B.OAK_LOG, leaf: B.LEAF_AUTUMN });
        continue;
      }
      if (top === B.TURF && bio === BIOME.JUNGLE && k < 0.06) {
        const r = tr();
        if (k < 0.012) jungleTree(clip, x, h + 1, z, r);
        else if (!ring) tree(clip, x, h + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.JUNGLE_LEAF, h: 6 + Math.floor(r() * 4) });
        continue;
      }
      if (top === B.TURF && bio === BIOME.SAVANNA && k < 0.0075) { acacia(clip, x, h + 1, z, tr()); continue; }
      if (ring) continue;
      if (top === B.TURF && bio === BIOME.CHERRY && k < 0.028) { const r = tr(); tree(clip, x, h + 1, z, r, { log: B.CHERRY_LOG, leaf: B.CHERRY_LEAF, h: 5 + Math.floor(r() * 2) }); continue; }
      if ((top === B.TURF || top === B.MUD) && bio === BIOME.SWAMP && h > sea && k < 0.022) { const r = tr(); tree(clip, x, h + 1, z, r, { log: B.MANGROVE_LOG, leaf: B.MANGROVE_LEAF, h: 4 + Math.floor(r() * 3) }); continue; }
      if (top === B.MYCELIUM && k < 0.005) { giantShroom(clip, x, h + 1, z, tr()); continue; }
      if (((top === B.TURF || top === B.PODZOL) && bio === BIOME.TAIGA && k < 0.035) || (top === B.SNOW && bio === BIOME.SNOW && k < 0.018) || (top === B.STONE && bio === BIOME.MOUNTAIN && k < 0.004)) { spruce(clip, x, h + 1, z, tr()); continue; }
      // Small plants touch only their own column.
      if (!here) continue;
      const k2 = hash01(x, z, S + 4);
      // Swamp water: lily pads.
      if (bio === BIOME.SWAMP && h < sea) { if (k < 0.08 && get(x, sea, z) === B.WATER && free(x, sea + 1, z)) put(x, sea + 1, z, B.LILY_PAD); continue; }
      // Ice spikes: tall packed-ice needles with a wider foot.
      if (bio === BIOME.ICE_SPIKES) {
        let n = 0;
        if (k < 0.014) n = 5 + Math.floor(k2 * (k2 < 0.15 ? 18 : 9));
        else for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (hash01(x + dx, z + dz, S + 3) < 0.014) n = Math.max(n, Math.floor((5 + Math.floor(hash01(x + dx, z + dz, S + 4) * 9)) * 0.35));
        }
        for (let i = 1; i <= n; i++) put(x, h + i, z, B.PACKED_ICE);
        if (n) continue;
      }
      if (get(x, h, z) !== top || !free(x, h + 1, z)) continue;
      if (top === B.TURF) {
        if (bio === BIOME.PLAINS) {
          if (k < 0.15) put(x, h + 1, z, B.TALL_GRASS);
          else if (k < 0.175) put(x, h + 1, z, k2 < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
          else if (k < 0.1756) put(x, h + 1, z, B.PUMPKIN);
        } else if (bio === BIOME.FOREST) {
          if (k < 0.12) put(x, h + 1, z, B.TALL_GRASS);
          else if (k < 0.15) put(x, h + 1, z, B.FERN);
          else if (k < 0.16) put(x, h + 1, z, B.MUSHROOM);
          else if (k < 0.165) put(x, h + 1, z, B.FLOWER_RED);
        } else if (bio === BIOME.JUNGLE) {
          if (k < 0.1) { if (k2 < 0.45) { const n = 3 + Math.floor(k2 * 12); for (let i = 1; i <= n; i++) put(x, h + i, z, B.BAMBOO); } }
          else if (k < 0.3) put(x, h + 1, z, k2 < 0.6 ? B.FERN : B.TALL_GRASS);
          else if (k < 0.304) put(x, h + 1, z, B.MELON);
        } else if (bio === BIOME.SAVANNA) {
          if (k < 0.3) put(x, h + 1, z, B.TALL_GRASS);
        } else if (bio === BIOME.CHERRY) {
          if (k < 0.12) put(x, h + 1, z, B.TALL_GRASS);
          else if (k < 0.2) put(x, h + 1, z, k2 < 0.7 ? B.FLOWER_RED : B.FLOWER_YELLOW);
        } else if (bio === BIOME.SWAMP) {
          if (k < 0.1) put(x, h + 1, z, B.TALL_GRASS);
          else if (k < 0.12) put(x, h + 1, z, B.MUSHROOM);
        } else if (bio === BIOME.TAIGA) {
          if (k < 0.1) put(x, h + 1, z, B.FERN);
          else if (k < 0.14) put(x, h + 1, z, B.TALL_GRASS);
        }
      } else if (top === B.PODZOL) {
        if (k < 0.12) put(x, h + 1, z, B.FERN);
      } else if (top === B.MYCELIUM) {
        if (k < 0.04) put(x, h + 1, z, B.MUSHROOM);
      } else if (top === B.SNOW) {
        if (bio === BIOME.SNOW && k < 0.03) put(x, h + 1, z, B.FERN);
      } else if ((top === B.SAND && bio === BIOME.DESERT) || (top === B.RED_SAND && bio === BIOME.BADLANDS)) {
        if (k < 0.004) {
          let ok = true;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (hash01(x + dx, z + dz, S + 3) < 0.012) ok = false;
          if (ok) for (let i = 1; i <= 2 + Math.floor(k2 * 2); i++) put(x, h + i, z, B.CACTUS);
        } else if (k < (bio === BIOME.BADLANDS ? 0.02 : 0.012)) put(x, h + 1, z, B.DEAD_BUSH);
      }
    }
    // Vines hang from the jungle canopy.
    for (let z = Z0; z < Z0 + 16; z++) for (let x = X0; x < X0 + 16; x++) {
      if (BIO[at(x, z)] !== BIOME.JUNGLE || hash01(x, z, S + 21) > 0.22) continue;
      const h = H[at(x, z)];
      for (let y = Math.min(sy - 2, h + 22); y > h + 3; y--) {
        if (get(x, y, z) !== B.JUNGLE_LEAF || get(x, y - 1, z) !== B.AIR) continue;
        const n = 1 + Math.floor(hash01(x, z, S + 22) * 5);
        for (let i = 1; i <= n && get(x, y - i, z) === B.AIR && y - i > h + 1; i++) put(x, y - i, z, B.VINE);
        break;
      }
    }

    // -------------------------------------------------- ruins
    const rx0 = Math.floor((X0 - 12) / RUIN_REGION), rx1 = Math.floor((X0 + 28) / RUIN_REGION);
    const rz0 = Math.floor((Z0 - 12) / RUIN_REGION), rz1 = Math.floor((Z0 + 28) / RUIN_REGION);
    for (let rz = rz0; rz <= rz1; rz++) for (let rx = rx0; rx <= rx1; rx++) {
      const ru = ruinOf(rx, rz);
      if (!ru) continue;
      if (ru.x0 + 10 < X0 || ru.x0 - 1 >= X0 + 16 || ru.z0 + 10 < Z0 || ru.z0 - 1 >= Z0 + 16) continue;
      const r = mulberry32(hashInt(ru.x0, ru.z0, S + 777));
      const key = ru.bio === BIOME.DESERT ? shrine(clip, ru.x0, ru.y, ru.z0, r) : cottage(clip, ru.x0, ru.y, ru.z0, r, ru.bio === BIOME.TAIGA ? BIOME.SNOW : ru.bio === BIOME.SAVANNA || ru.bio === BIOME.CHERRY ? BIOME.PLAINS : ru.bio);
      if (!loot.has(key)) { loot.add(key); ruins.push(ru); }
    }

    // -------------------------------------------------- structures
    const pieces = structs.forColumn(X0, Z0);
    if (pieces.length) {
      const P = {
        put, get, inC, hAt, hash: (x, z) => hash01(x, z, S + 4242),
        chestAt: ([x, z], y, theme) => { const key = `${x},${y},${z}`; loot.add(key); lootKind.set(key, theme); },
      };
      for (const p of pieces) {
        p.build(P);
        if (p.village && !vseen.has(p.village.key)) { vseen.add(p.village.key); villages.push(p.village); }
      }
    }
  }

  // ------------------------------------------------------------ spawn
  // A grassy spot near (cx, cz), checked with pure inputs, then confirmed in
  // the world (which generates just those columns).
  function findSpawn(cx, cz) {
    const ok = (b) => b === BIOME.PLAINS || b === BIOME.FOREST || b === BIOME.CHERRY;
    for (let rad = 0; rad < 1200; rad += 3) {
      const n = Math.max(8, Math.floor(rad * 1.5));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const x = Math.floor(cx + Math.cos(a) * rad), z = Math.floor(cz + Math.sin(a) * rad);
        const v = shapeC(x, z), h = v >> 4;
        if (!ok(v & 15) || h <= sea + 1 || h >= sea + 18) continue;
        if (![[4, 0], [-4, 0], [0, 4], [0, -4]].every(([dx, dz]) => ok(biomeAt(x + dx, z + dz)))) continue;
        if (pondAt(x, z)) continue;
        if (world.get(x, h, z) === B.WATER || world.get(x, h + 1, z) !== B.AIR || world.get(x, h + 2, z) !== B.AIR) continue;
        return { x: x + 0.5, y: h + 1, z: z + 0.5 };
      }
    }
    return { x: cx + 0.5, y: heightAt(cx, cz) + 1, z: cz + 0.5 };
  }

  return { sea, fill, findSpawn, loot, lootKind, villages, ruins, springs, height: heightAt, biome: biomeAt, chunked: true };
}
