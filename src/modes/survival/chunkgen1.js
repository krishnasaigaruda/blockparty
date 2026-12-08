// LEGACY generator (kept unchanged for endless worlds saved before the
// biome / pond update, so their unexplored land still matches). New worlds
// use chunkgen.js.
//
// Endless Survival terrain, one 16 x sy x 16 column at a time (for
// ChunkedWorld). Same look as terrain.js (the fixed-size generator Dino
// Survival and old saved worlds still use): biomes, worm caves with lava at
// the bottom, ore veins, trees and plants, ruins with loot chests.
//
// Everything is deterministic per column from the seed, so any column can be
// generated (or regenerated) alone, in any order, on any machine:
//  - height and biome are pure noise functions of (x, z);
//  - per-cell randomness comes from a hash of (x, z);
//  - features that span several columns (trees, ore veins, caves, ruins) are
//    decided from a seed of the cell / chunk / region they start in, using
//    only pure inputs, and each column simulates every feature that can reach
//    it but writes only its own cells.
import { B } from '../../engine/world/blocks.js';
import { mulberry32, noise2, tree } from '../../game/worldgen.js';
import { BIOME, cottage, shrine, spruce, temple } from './terrain.js';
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
const RUIN_REGION = 64;
const RUIN_OK = [BIOME.PLAINS, BIOME.FOREST, BIOME.DESERT, BIOME.SNOW];

export function createChunkTerrainV1(world, seed, o = {}) {
  const sea = o.sea ?? 30, sy = world.sy;
  const nC = noise2(seed * 7 + 1), nH = noise2(seed * 7 + 2), nR = noise2(seed * 7 + 3);
  const nT = noise2(seed * 7 + 4), nW = noise2(seed * 7 + 5), nD = noise2(seed * 7 + 6);
  const S = seed | 0;
  const structs = createStructures({ S, sea, shape: (x, z) => shapeC(x, z), hashInt });

  // Height (top solid y) and biome at a column. Same formulas as terrain.js.
  const shape = (x, z) => {
    const c = nC(x, z, 3, 0.0055) * NS;
    const hl = nH(x, z, 4, 0.018) * NS;
    const rg = nR(x, z, 4, 0.008) * NS;
    const fine = nD(x, z, 2, 0.06) * NS;
    const mount = Math.max(0, rg - 0.04) * smooth(-0.35, 0.1, c);
    let h = sea + 4 + c * 15 + hl * (4 + 4 * smooth(-0.2, 0.6, c)) + fine * 1.2 + Math.pow(mount, 1.35) * 54;
    h = Math.max(3, Math.min(sy - 16, Math.round(h)));
    const temp = nT(x, z, 3, 0.0075) * NS - Math.max(0, h - (sea + 22)) * 0.04;
    const hum = nW(x, z, 3, 0.008) * NS;
    let bio;
    if (h <= sea) bio = BIOME.OCEAN;
    else if (h <= sea + 1 && temp > -0.45) bio = BIOME.BEACH;
    else if (h > sea + 27 + hl * 2) bio = BIOME.MOUNTAIN;
    else if (temp < -0.3) bio = BIOME.SNOW;
    else if (temp > 0.25 && hum < 0.05) bio = BIOME.DESERT;
    else if (hum > 0.0) bio = BIOME.FOREST;
    else bio = BIOME.PLAINS;
    return (h << 4) | bio;
  };
  // Small cache for the HUD / spawning queries (height(), biome()).
  const cache = new Map();
  const shapeC = (x, z) => {
    x = Math.floor(x); z = Math.floor(z);
    const k = z * 65536 + x;
    let v = cache.get(k);
    if (v === undefined) { if (cache.size > 4096) cache.clear(); v = shape(x, z); cache.set(k, v); }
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
      case BIOME.SNOW: return { top: B.SNOW, sub: B.LOAM, subDepth: 3, deep: B.STONE };
      case BIOME.MOUNTAIN: return { top: h > sea + 40 ? B.SNOW : (hash01(x, z, S + 2) < 0.12 ? B.GRAVEL : B.STONE), sub: B.STONE, subDepth: 3, deep: B.STONE };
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

  const loot = new Set();
  const ruins = [];
  const lootKind = new Map();     // chest key -> loot theme (structures)
  const villages = [], vseen = new Set();

  // ------------------------------------------------------------ one column
  function fill(data, cx, cz) {
    const X0 = cx * 16, Z0 = cz * 16;
    const H = new Int16Array(W * W), BIO = new Uint8Array(W * W);
    for (let lz = 0; lz < W; lz++) for (let lx = 0; lx < W; lx++) {
      const v = shape(X0 - M + lx, Z0 - M + lz);
      H[lz * W + lx] = v >> 4; BIO[lz * W + lx] = v & 15;
    }
    const at = (x, z) => (z - Z0 + M) * W + (x - X0 + M);   // x, z within the margin
    const inC = (x, z) => x >= X0 && x < X0 + 16 && z >= Z0 && z < Z0 + 16;
    const L = (x, y, z) => (y << 8) | ((z - Z0) << 4) | (x - X0);
    const get = (x, y, z) => (inC(x, z) && y >= 0 && y < sy ? data[L(x, y, z)] : B.AIR);
    const put = (x, y, z, id) => { if (inC(x, z) && y >= 0 && y < sy) data[L(x, y, z)] = id; };
    const clip = { sx: world.sx, sy, sz: world.sz, get, put };
    const hAt = (x, z) => (Math.abs(x - X0 - 8) < 8 + M && Math.abs(z - Z0 - 8) < 8 + M ? H[at(x, z)] : shape(x, z) >> 4);

    // -------------------------------------------------- columns
    for (let z = Z0; z < Z0 + 16; z++) for (let x = X0; x < X0 + 16; x++) {
      const h = H[at(x, z)], bio = BIO[at(x, z)];
      const s = surf(x, z, h, bio);
      put(x, 0, z, B.BEDROCK);
      const b1 = hash01(x, z, S + 1) < 0.5;
      if (b1) put(x, 1, z, B.BEDROCK);
      for (let y = b1 ? 2 : 1; y <= h; y++) {
        let id;
        if (y === h) id = s.top;
        else if (y > h - s.subDepth) id = s.sub;
        else if (s.deep === B.SANDSTONE && y > h - s.subDepth - 3) id = B.SANDSTONE;
        else id = B.STONE;
        put(x, y, z, id);
      }
      for (let y = h + 1; y <= sea; y++) put(x, y, z, y === sea && bio === BIOME.SNOW ? B.ICE : B.WATER);
      // Frozen seas next to snow.
      if (bio === BIOME.OCEAN && get(x, sea, z) === B.WATER) {
        for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (BIO[at(x + dx, z + dz)] === BIOME.SNOW) { put(x, sea, z, B.ICE); break; }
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
    const wet = (x, y, z) => y > hAt(x, z) && y <= sea;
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
        if (h <= sea + 1 && y >= h - 3) continue;   // never open caves under water or beaches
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

    // -------------------------------------------------- plants & trees
    const free = (x, y, z) => get(x, y, z) === B.AIR;
    for (let z = Z0 - M; z < Z0 + 16 + M; z++) for (let x = X0 - M; x < X0 + 16 + M; x++) {
      const h = H[at(x, z)], bio = BIO[at(x, z)];
      const top = surf(x, z, h, bio).top;
      const k = hash01(x, z, S + 3);
      const here = inC(x, z);
      const tr = () => mulberry32(hashInt(x, z, S + 7));
      // Trees: decided from pure inputs only (they can reach other columns).
      if (top === B.TURF && bio === BIOME.PLAINS && k < 0.0035) { const r = tr(); tree(clip, x, h + 1, z, r, r() < 0.35 ? { log: B.ACACIA_LOG, leaf: B.ACACIA_LEAF } : {}); continue; }
      if (top === B.TURF && bio === BIOME.FOREST && k < 0.042) {
        const r = tr(), q = r();
        tree(clip, x, h + 1, z, r, q < 0.45 ? {} : q < 0.7 ? { log: B.LOG, leaf: B.LEAF, h: 5 + Math.floor(r() * 3) } : q < 0.82 ? { log: B.CHERRY_LOG, leaf: B.CHERRY_LEAF } : q < 0.92 ? { log: B.OAK_LOG, leaf: B.LEAF_AUTUMN } : { log: B.MANGROVE_LOG, leaf: B.MANGROVE_LEAF });
        continue;
      }
      if ((top === B.SNOW && bio === BIOME.SNOW && k < 0.018) || (top === B.STONE && bio === BIOME.MOUNTAIN && k < 0.004)) { spruce(clip, x, h + 1, z, tr()); continue; }
      // Small plants touch only their own column.
      if (!here || get(x, h, z) !== top || !free(x, h + 1, z)) continue;
      const k2 = hash01(x, z, S + 4);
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
        }
      } else if (top === B.SNOW) {
        if (bio === BIOME.SNOW && k < 0.03) put(x, h + 1, z, B.FERN);
      } else if (top === B.SAND && bio === BIOME.DESERT) {
        if (k < 0.004) {
          let ok = true;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (hash01(x + dx, z + dz, S + 3) < 0.012) ok = false;
          if (ok) for (let i = 1; i <= 2 + Math.floor(k2 * 2); i++) put(x, h + i, z, B.CACTUS);
        } else if (k < 0.012) put(x, h + 1, z, B.DEAD_BUSH);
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
      const key = ru.bio === BIOME.DESERT ? shrine(clip, ru.x0, ru.y, ru.z0, r) : cottage(clip, ru.x0, ru.y, ru.z0, r, ru.bio);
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
    const ok = (b) => b === BIOME.PLAINS || b === BIOME.FOREST;
    for (let rad = 0; rad < 1200; rad += 3) {
      const n = Math.max(8, Math.floor(rad * 1.5));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const x = Math.floor(cx + Math.cos(a) * rad), z = Math.floor(cz + Math.sin(a) * rad);
        const v = shapeC(x, z), h = v >> 4;
        if (!ok(v & 15) || h <= sea + 1 || h >= sea + 18) continue;
        if (![[4, 0], [-4, 0], [0, 4], [0, -4]].every(([dx, dz]) => ok(biomeAt(x + dx, z + dz)))) continue;
        if (world.get(x, h, z) === B.WATER || world.get(x, h + 1, z) !== B.AIR || world.get(x, h + 2, z) !== B.AIR) continue;
        return { x: x + 0.5, y: h + 1, z: z + 0.5 };
      }
    }
    return { x: cx + 0.5, y: heightAt(cx, cz) + 1, z: cz + 0.5 };
  }

  return { sea, fill, findSpawn, loot, lootKind, villages, ruins, height: heightAt, biome: biomeAt, chunked: true };
}
