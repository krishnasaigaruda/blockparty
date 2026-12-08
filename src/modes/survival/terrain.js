// Survival terrain: rolling land with biomes (plains, forest, desert, snow,
// mountains, beaches, oceans), worm caves with lava lakes at the bottom, ore
// veins at Minecraft-like depths, trees and plants per biome, and a few old
// ruins with loot chests. The same generator makes Dino Survival's jungle
// island (island: true, jungle: true) with a volcano in the middle.
// Deterministic: everything comes from the seed (generate runs on every
// machine and again when a saved world is loaded).
import { B } from '../../engine/world/blocks.js';
import { mulberry32, noise2, tree, jungleTree } from '../../game/worldgen.js';
import { SB } from './items.js';

export const BIOME = { OCEAN: 0, BEACH: 1, PLAINS: 2, FOREST: 3, DESERT: 4, SNOW: 5, MOUNTAIN: 6, JUNGLE: 7, VOLCANO: 8, SWAMP: 9, SAVANNA: 10, CHERRY: 11, BADLANDS: 12, MUSHROOM: 13, TAIGA: 14, ICE_SPIKES: 15 };
export const BIOME_NAMES = ['Ocean', 'Beach', 'Plains', 'Forest', 'Desert', 'Snowy Taiga', 'Mountains', 'Jungle', 'Volcano', 'Swamp', 'Savanna', 'Cherry Grove', 'Badlands', 'Mushroom Fields', 'Taiga', 'Ice Spikes'];
const NS = 3.4;   // noise2 is roughly +-0.3; this brings it to about +-1

const smooth = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

export function generateTerrain(w, seed, o = {}) {
  const sea = o.sea ?? 30;
  const jungle = !!o.jungle, island = !!o.island;
  const sx = w.sx, sz = w.sz, sy = w.sy;
  const nC = noise2(seed * 7 + 1), nH = noise2(seed * 7 + 2), nR = noise2(seed * 7 + 3);
  const nT = noise2(seed * 7 + 4), nW = noise2(seed * 7 + 5), nD = noise2(seed * 7 + 6);
  const r = mulberry32(seed * 13 + 5);
  const H = new Int16Array(sx * sz);
  const BIO = new Uint8Array(sx * sz);
  const cx = sx / 2, cz = sz / 2;
  const at = (x, z) => z * sx + x;

  // ---------------------------------------------------------- height + biome
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const c = nC(x, z, 3, 0.0055) * NS;
    const hl = nH(x, z, 4, 0.018) * NS;
    const rg = nR(x, z, 4, 0.008) * NS;
    const fine = nD(x, z, 2, 0.06) * NS;
    const mount = Math.max(0, rg - 0.04) * smooth(-0.35, 0.1, c);
    let h = sea + 4 + c * 15 + hl * (4 + 4 * smooth(-0.2, 0.6, c)) + fine * 1.2 + Math.pow(mount, 1.35) * 54;
    let volcano = 0;
    if (island) {
      const d = Math.hypot(x - cx, z - cz) / (Math.min(sx, sz) / 2);
      const edge = 0.9 + nD(x, z, 2, 0.02) * NS * 0.06;
      h = h * (1 - smooth(edge - 0.25, edge, d)) + (sea - 9) * smooth(edge - 0.25, edge, d);
      h = Math.max(h, sea + 2 + (1 - smooth(0, edge - 0.25, d)) * 4 + hl * 2);
      if (d > edge) h = Math.min(h, sea - 6 - (d - edge) * 20);
      if (o.volcano) {
        const dv = Math.hypot(x - cx, z - cz);
        const R = 26;
        if (dv < R) {
          volcano = Math.pow(1 - dv / R, 1.25);
          h = Math.max(h, sea + 4 + volcano * 38 + hl * 1.5);
          if (dv < 4.5) h = sea + 4 + 38 * Math.pow(1 - 4.5 / R, 1.25) - (4.5 - dv) * 2.4;
        }
      }
    }
    h = Math.max(3, Math.min(sy - 16, Math.round(h)));
    H[at(x, z)] = h;
    const temp = nT(x, z, 3, 0.0075) * NS - Math.max(0, h - (sea + 22)) * 0.04;
    const hum = nW(x, z, 3, 0.008) * NS;
    let bio;
    if (volcano > 0.12) bio = BIOME.VOLCANO;
    else if (h <= sea) bio = BIOME.OCEAN;
    else if (h <= sea + 1 && temp > -0.45) bio = BIOME.BEACH;
    else if (jungle) bio = BIOME.JUNGLE;
    else if (h > sea + 27 + hl * 2) bio = BIOME.MOUNTAIN;
    else if (temp < -0.3) bio = BIOME.SNOW;
    else if (temp > 0.25 && hum < 0.05) bio = BIOME.DESERT;
    else if (hum > 0.0) bio = BIOME.FOREST;
    else bio = BIOME.PLAINS;
    BIO[at(x, z)] = bio;
  }

  // ---------------------------------------------------------- columns
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const h = H[at(x, z)], bio = BIO[at(x, z)];
    w.put(x, 0, z, B.BEDROCK);
    if (r() < 0.5) w.put(x, 1, z, B.BEDROCK);
    let top, sub, deep = B.STONE, subDepth = 3;
    switch (bio) {
      case BIOME.OCEAN: top = h < sea - 6 ? (r() < 0.5 ? B.GRAVEL : B.SAND) : B.SAND; sub = B.SAND; break;
      case BIOME.BEACH: top = B.SAND; sub = B.SAND; break;
      case BIOME.DESERT: top = B.SAND; sub = B.SAND; subDepth = 4; deep = B.SANDSTONE; break;
      case BIOME.SNOW: top = B.SNOW; sub = B.LOAM; break;
      case BIOME.MOUNTAIN: top = h > sea + 40 ? B.SNOW : (r() < 0.12 ? B.GRAVEL : B.STONE); sub = B.STONE; break;
      case BIOME.JUNGLE: top = h <= sea + 2 && r() < 0.6 ? B.MUD : (r() < 0.04 ? B.MOSS : B.TURF); sub = B.LOAM; break;
      case BIOME.VOLCANO: top = r() < 0.25 ? B.DARK_STONE : r() < 0.1 ? B.OBSIDIAN : B.STONE; sub = B.STONE; break;
      default: top = B.TURF; sub = B.LOAM;
    }
    for (let y = 1 + (w.get(x, 1, z) ? 1 : 0); y <= h; y++) {
      let id;
      if (y === h) id = top;
      else if (y > h - subDepth) id = sub;
      else if (deep === B.SANDSTONE && y > h - subDepth - 3) id = B.SANDSTONE;
      else id = B.STONE;
      w.put(x, y, z, id);
    }
    for (let y = h + 1; y <= sea; y++) w.put(x, y, z, y === sea && (bio === BIOME.SNOW || (bio === BIOME.OCEAN && BIO[at(x, z)] === BIOME.SNOW)) ? B.ICE : B.WATER);
  }
  // Frozen seas next to snow.
  for (let z = 1; z < sz - 1; z++) for (let x = 1; x < sx - 1; x++) {
    if (BIO[at(x, z)] !== BIOME.OCEAN) continue;
    let snow = 0;
    for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (BIO[at(Math.max(0, Math.min(sx - 1, x + dx)), Math.max(0, Math.min(sz - 1, z + dz)))] === BIOME.SNOW) snow++;
    if (snow >= 1 && w.get(x, sea, z) === B.WATER) w.put(x, sea, z, B.ICE);
  }
  if (o.volcano) {
    for (let z = -6; z <= 6; z++) for (let x = -6; x <= 6; x++) {
      const d = Math.hypot(x, z);
      if (d > 4.6) continue;
      const X = Math.floor(cx + x), Z = Math.floor(cz + z), h = H[at(X, Z)];
      for (let y = h - 1; y <= h; y++) w.put(X, y, Z, B.LAVA);
      w.put(X, h - 2, Z, B.OBSIDIAN);
    }
  }

  // ---------------------------------------------------------- ore veins
  const area = sx * sz;
  const vein = (id, count, size, ymin, ymax, only = B.STONE) => {
    for (let i = 0; i < count; i++) {
      let x = Math.floor(r() * sx), z = Math.floor(r() * sz);
      const top = Math.min(ymax, H[at(x, z)] - 3);
      if (top <= ymin) continue;
      let y = Math.floor(ymin + r() * (top - ymin));
      const n = size[0] + Math.floor(r() * (size[1] - size[0] + 1));
      for (let k = 0; k < n; k++) {
        if (w.get(x, y, z) === only) w.put(x, y, z, id);
        const d = Math.floor(r() * 6);
        if (d === 0) x++; else if (d === 1) x--; else if (d === 2) z++; else if (d === 3) z--; else if (d === 4) y++; else y--;
      }
    }
  };
  vein(B.LOAM, Math.round(area / 900), [12, 24], 4, 70);
  vein(B.GRAVEL, Math.round(area / 1000), [10, 20], 4, 70);
  vein(B.COAL_ORE, Math.round(area / 330), [6, 14], 5, 90);
  vein(B.IRON_ORE, Math.round(area / 560), [4, 9], 4, sea + 20);
  vein(B.GOLD_ORE, Math.round(area / 2000), [3, 7], 3, sea - 4);
  vein(B.DIAMOND_ORE, Math.round(area / 3800), [2, 6], 2, 15);
  vein(B.EMERALD_ORE, Math.round(area / 6000), [1, 2], 4, sea + 50);

  // ---------------------------------------------------------- caves
  const carve = (fx, fy, fz, rad) => {
    const R = Math.ceil(rad);
    for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy * 1.6 + dz * dz > rad * rad) continue;
      const x = Math.floor(fx + dx), y = Math.floor(fy + dy), z = Math.floor(fz + dz);
      if (x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1 || y < 2) continue;
      const id = w.get(x, y, z);
      if (id === B.BEDROCK || id === B.WATER || id === B.ICE || id === B.LAVA || id === B.AIR) continue;
      const h = H[at(x, z)];
      if (h <= sea + 1 && y >= h - 3) continue;   // never open caves under water or beaches
      if (w.get(x, y + 1, z) === B.WATER || w.get(x + 1, y, z) === B.WATER || w.get(x - 1, y, z) === B.WATER || w.get(x, y, z + 1) === B.WATER || w.get(x, y, z - 1) === B.WATER) continue;
      w.put(x, y, z, y <= 6 ? B.LAVA : B.AIR);
    }
  };
  const worms = Math.round(area / (jungle ? 1500 : 1000));
  for (let i = 0; i < worms; i++) {
    let x = 4 + r() * (sx - 8), z = 4 + r() * (sz - 8);
    const h0 = H[at(Math.floor(x), Math.floor(z))];
    let y = 6 + r() * Math.max(2, h0 - 8);
    let yaw = r() * Math.PI * 2, pitch = (r() - 0.5) * 0.7;
    const len = 50 + Math.floor(r() * 150), rad0 = 1.25 + r() * 1.5;
    for (let s = 0; s < len; s++) {
      x += Math.cos(yaw) * Math.cos(pitch);
      z += Math.sin(yaw) * Math.cos(pitch);
      y += Math.sin(pitch);
      yaw += (r() - 0.5) * 0.4;
      pitch = Math.max(-0.7, Math.min(0.7, pitch * 0.92 + (r() - 0.5) * 0.28));
      if (y < 5) pitch = Math.abs(pitch) + 0.05;
      if (x < 2 || z < 2 || x > sx - 3 || z > sz - 3) break;
      const rad = rad0 * (0.75 + 0.45 * Math.sin(s * 0.13 + i));
      carve(x, y, z, rad);
      // Now and then a big room.
      if (r() < 0.006) carve(x, y, z, rad0 * 2.4);
    }
  }

  // ---------------------------------------------------------- plants & trees
  const free = (x, y, z) => w.get(x, y, z) === B.AIR;
  for (let z = 3; z < sz - 3; z++) for (let x = 3; x < sx - 3; x++) {
    const h = H[at(x, z)], bio = BIO[at(x, z)];
    const top = w.get(x, h, z);
    if (!free(x, h + 1, z)) continue;
    const k = r();
    if (top === B.TURF || top === B.MUD || top === B.MOSS) {
      if (bio === BIOME.PLAINS) {
        if (k < 0.0035) tree(w, x, h + 1, z, r);
        else if (k < 0.15) w.put(x, h + 1, z, B.TALL_GRASS);
        else if (k < 0.175) w.put(x, h + 1, z, r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
        else if (k < 0.1756) w.put(x, h + 1, z, B.PUMPKIN);
      } else if (bio === BIOME.FOREST) {
        if (k < 0.042) { const q = r(); tree(w, x, h + 1, z, r, q < 0.55 ? {} : q < 0.88 ? { log: B.LOG, leaf: B.LEAF, h: 5 + Math.floor(r() * 3) } : { log: B.OAK_LOG, leaf: B.LEAF_AUTUMN }); }
        else if (k < 0.12) w.put(x, h + 1, z, B.TALL_GRASS);
        else if (k < 0.15) w.put(x, h + 1, z, B.FERN);
        else if (k < 0.16) w.put(x, h + 1, z, B.MUSHROOM);
        else if (k < 0.165) w.put(x, h + 1, z, B.FLOWER_RED);
      } else if (bio === BIOME.JUNGLE) {
        if (k < 0.007 && free(x + 1, h + 1, z + 1)) jungleTree(w, x, h + 1, z, r);
        else if (k < 0.034) tree(w, x, h + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.JUNGLE_LEAF, h: 5 + Math.floor(r() * 4) });
        else if (k < 0.16) w.put(x, h + 1, z, B.FERN);
        else if (k < 0.24) w.put(x, h + 1, z, B.TALL_GRASS);
        else if (k < 0.243) w.put(x, h + 1, z, B.MELON);
        else if (k < 0.248) w.put(x, h + 1, z, r() < 0.5 ? B.FLOWER_RED : B.MUSHROOM);
      }
    } else if (top === B.SNOW) {
      if (bio === BIOME.SNOW && k < 0.018) spruce(w, x, h + 1, z, r);
      else if (bio === BIOME.SNOW && k < 0.03) w.put(x, h + 1, z, B.FERN);
    } else if (top === B.SAND) {
      if (bio === BIOME.DESERT) {
        if (k < 0.004 && free(x + 1, h + 1, z) && free(x - 1, h + 1, z) && free(x, h + 1, z + 1) && free(x, h + 1, z - 1)) {
          for (let i = 1; i <= 2 + Math.floor(r() * 2); i++) w.put(x, h + i, z, B.CACTUS);
        } else if (k < 0.012) w.put(x, h + 1, z, B.DEAD_BUSH);
      }
    } else if (top === B.STONE && bio === BIOME.MOUNTAIN && k < 0.004) spruce(w, x, h + 1, z, r);
  }

  // ---------------------------------------------------------- ruins
  const loot = [];
  const ruins = o.ruins ?? 6;
  let tries = 0;
  const placed = [];
  while (placed.length < ruins && tries++ < 400) {
    const x0 = 8 + Math.floor(r() * (sx - 24)), z0 = 8 + Math.floor(r() * (sz - 24));
    const bio = BIO[at(x0 + 4, z0 + 4)];
    if (![BIOME.PLAINS, BIOME.FOREST, BIOME.DESERT, BIOME.SNOW, BIOME.JUNGLE].includes(bio)) continue;
    if (placed.some((p) => Math.hypot(p.x - x0, p.z - z0) < 40)) continue;
    if (o.avoid && Math.hypot(o.avoid.x - x0, o.avoid.z - z0) < (o.avoid.r ?? 20)) continue;
    let lo = 999, hi = -1;
    for (let z = z0; z < z0 + 9; z++) for (let x = x0; x < x0 + 9; x++) { const h = H[at(x, z)]; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (hi - lo > 3 || lo <= sea + 1) continue;
    const y = Math.round((lo + hi) / 2);
    const key = bio === BIOME.DESERT ? shrine(w, x0, y, z0, r) : bio === BIOME.JUNGLE ? temple(w, x0, y, z0, r) : cottage(w, x0, y, z0, r, bio);
    loot.push(key);
    placed.push({ x: x0 + 4, z: z0 + 4, y, bio });
  }

  // ---------------------------------------------------------- spawn
  let spawn = null;
  const goodSpawn = (x, z) => {
    const b = BIO[at(x, z)], h = H[at(x, z)];
    const ok = (bb) => bb === BIOME.PLAINS || bb === BIOME.FOREST || bb === BIOME.JUNGLE;
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) if (!ok(BIO[at(Math.max(0, Math.min(sx - 1, x + dx)), Math.max(0, Math.min(sz - 1, z + dz)))])) return false;
    return ok(b) && h > sea + 1 && h < sea + 18 && w.get(x, h, z) !== B.WATER && free(x, h + 1, z) && free(x, h + 2, z);
  };
  const sc = o.spawnAt ?? { x: cx, z: cz };
  for (let rad = 0; rad < Math.max(sx, sz) / 2 && !spawn; rad += 2) {
    for (let k = 0; k < Math.max(8, rad * 3); k++) {
      const a = (k / Math.max(8, rad * 3)) * Math.PI * 2;
      const x = Math.floor(sc.x + Math.cos(a) * rad), z = Math.floor(sc.z + Math.sin(a) * rad);
      if (x < 4 || z < 4 || x >= sx - 4 || z >= sz - 4) continue;
      if (goodSpawn(x, z)) { spawn = { x: x + 0.5, y: H[at(x, z)] + 1, z: z + 0.5 }; break; }
    }
  }
  spawn ??= { x: cx + 0.5, y: H[at(Math.floor(cx), Math.floor(cz))] + 1, z: cz + 0.5 };

  const clampX = (x) => Math.max(0, Math.min(sx - 1, Math.floor(x))), clampZ = (z) => Math.max(0, Math.min(sz - 1, Math.floor(z)));
  return {
    sea, H, BIO, spawn, loot, ruins: placed,
    height: (x, z) => H[at(clampX(x), clampZ(z))],
    biome: (x, z) => BIO[at(clampX(x), clampZ(z))],
  };
}

// A cone-shaped dark tree for snowy and mountain biomes.
export function spruce(w, x, y, z, r) {
  const h = 6 + Math.floor(r() * 4);
  for (let i = 0; i < h; i++) w.put(x, y + i, z, B.LOG_DARK);
  for (let dy = 2; dy <= h; dy++) {
    const rr = Math.max(0, Math.round((h - dy) * 0.45)) - (dy % 2 === 0 ? 0 : 1);
    for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      if (Math.abs(dx) + Math.abs(dz) > rr + 0.5) continue;
      if (!w.get(x + dx, y + dy, z + dz)) w.put(x + dx, y + dy, z + dz, B.OAK_LEAF);
    }
  }
  w.put(x, y + h, z, B.OAK_LEAF);
  w.put(x, y + h + 1, z, B.OAK_LEAF);
}

// ------------------------------------------------------------ ruins

function clearPad(w, x0, y, z0, n, floor) {
  for (let z = z0 - 1; z <= z0 + n; z++) for (let x = x0 - 1; x <= x0 + n; x++) {
    for (let yy = y + 1; yy <= y + 9; yy++) w.put(x, yy, z, B.AIR);
    for (let yy = y - 3; yy < y; yy++) if (!w.get(x, yy, z) || w.get(x, yy, z) === B.WATER) w.put(x, yy, z, B.LOAM);
    w.put(x, y, z, floor);
  }
}

// A broken cobble cottage with a chest, a crafting table and cobwebs.
export function cottage(w, x0, y, z0, r, bio) {
  clearPad(w, x0, y, z0, 9, bio === BIOME.SNOW ? B.SNOW : B.TURF);
  for (let z = z0 + 1; z < z0 + 8; z++) for (let x = x0 + 1; x < x0 + 8; x++) w.put(x, y, z, r() < 0.2 ? B.COBBLE : B.PLANKS_DARK);
  for (let z = z0; z < z0 + 9; z++) for (let x = x0; x < x0 + 9; x++) {
    const edge = x === x0 || x === x0 + 8 || z === z0 || z === z0 + 8;
    if (!edge) continue;
    const corner = (x === x0 || x === x0 + 8) && (z === z0 || z === z0 + 8);
    const hgt = corner ? 4 : 1 + Math.floor(r() * 3.2);
    for (let k = 1; k <= hgt; k++) {
      if (!corner && k === 2 && (x === x0 + 4 || z === z0 + 4) && r() < 0.7) continue;   // windows
      w.put(x, y + k, z, corner ? B.OAK_LOG : r() < 0.4 ? B.BRICKS_MOSSY : B.COBBLE);
    }
  }
  w.put(x0 + 4, y + 1, z0, B.AIR); w.put(x0 + 4, y + 2, z0, B.AIR);   // doorway
  w.put(x0 + 6, y + 1, z0 + 6, B.CHEST_SMALL);
  w.put(x0 + 2, y + 1, z0 + 6, B.CRAFTING);
  w.put(x0 + 1, y + 3, z0 + 7, B.COBWEB);
  w.put(x0 + 7, y + 1, z0 + 1, B.COBWEB);
  w.put(x0 + 2, y + 1, z0 + 2, B.BARREL);
  if (r() < 0.6) w.put(x0 + 5, y + 1, z0 + 2, B.FURNACE);
  return `${x0 + 6},${y + 1},${z0 + 6}`;
}

// A small sandstone shrine with a sunken chest.
export function shrine(w, x0, y, z0, r) {
  clearPad(w, x0, y, z0, 9, B.SAND);
  for (let z = z0; z < z0 + 9; z++) for (let x = x0; x < x0 + 9; x++) w.put(x, y, z, B.SANDSTONE);
  for (const [px, pz] of [[x0 + 1, z0 + 1], [x0 + 7, z0 + 1], [x0 + 1, z0 + 7], [x0 + 7, z0 + 7]]) {
    const hgt = 3 + Math.floor(r() * 2);
    for (let k = 1; k <= hgt; k++) w.put(px, y + k, pz, k === hgt ? B.TERRACOTTA : B.PILLAR);
  }
  for (let k = 0; k < 3; k++) for (let z = z0 + 1 + k; z < z0 + 8 - k; z++) for (let x = x0 + 1 + k; x < x0 + 8 - k; x++) {
    if (k === 0 && r() < 0.3) continue;
    w.put(x, y + 5 + k, z, k === 2 ? B.TERRACOTTA_BRICKS : B.SANDSTONE);
  }
  w.put(x0 + 4, y, z0 + 4, B.AIR);
  w.put(x0 + 4, y - 1, z0 + 4, B.CHEST_SMALL);
  w.put(x0 + 4, y - 2, z0 + 4, B.SANDSTONE);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) w.put(x0 + 4 + dx, y - 1, z0 + 4 + dz, B.SANDSTONE);
  return `${x0 + 4},${y - 1},${z0 + 4}`;
}

// Overgrown jungle temple steps with a chest on top.
export function temple(w, x0, y, z0, r) {
  clearPad(w, x0, y, z0, 9, B.MOSS);
  for (let k = 0; k < 4; k++) for (let z = z0 + k; z < z0 + 9 - k; z++) for (let x = x0 + k; x < x0 + 9 - k; x++) {
    if (r() < 0.06) continue;
    w.put(x, y + 1 + k, z, r() < 0.45 ? B.BRICKS_MOSSY : r() < 0.5 ? B.COBBLE : B.MOSS);
  }
  for (let k = 1; k <= 4; k++) w.put(x0 + 4, y + k, z0 + k - 1, B.STAIRS_STONE + 2);
  w.put(x0 + 4, y + 5, z0 + 4, B.CHEST_SMALL);
  w.put(x0 + 3, y + 5, z0 + 3, SB.TORCH);
  w.put(x0 + 5, y + 5, z0 + 5, SB.TORCH);
  for (let i = 0; i < 6; i++) w.put(x0 + Math.floor(r() * 9), y + 2 + Math.floor(r() * 3), z0 + Math.floor(r() * 9), B.JUNGLE_LEAF);
  return `${x0 + 4},${y + 5},${z0 + 4}`;
}
