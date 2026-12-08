// Shared world-building helpers for the modes: noise, terrain, trees,
// floating islands, simple houses and loot chests.
import { B } from '../engine/world/blocks.js';
import { mulberry32 } from '../engine/world/textures.js';

export { mulberry32 };

// Smooth 2D value noise with fractal octaves. Returns fn(x, z) -> ~[-1, 1].
export function noise2(seed) {
  const r = mulberry32(seed);
  const P = new Uint8Array(512);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  const grad = (h, x, y) => { const g = h & 7; const u = g < 4 ? x : y, v = g < 4 ? y : x; return ((g & 1) ? -u : u) + ((g & 2) ? -2 * v : 2 * v); };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a = P[X] + Y, b = P[X + 1] + Y;
    const l = (t, a1, b1) => a1 + t * (b1 - a1);
    return l(v, l(u, grad(P[a], x, y), grad(P[b], x - 1, y)), l(u, grad(P[a + 1], x, y - 1), grad(P[b + 1], x - 1, y - 1))) * 0.25;
  };
  return (x, z, oct = 4, scale = 0.02) => {
    let s = 0, amp = 1, f = scale, n = 0;
    for (let i = 0; i < oct; i++) { s += perlin(x * f, z * f) * amp; n += amp; amp *= 0.5; f *= 2; }
    return s / n;
  };
}

export function fill(w, x0, y0, z0, x1, y1, z1, id) {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) w.put(x, y, z, id);
}

export function hollow(w, x0, y0, z0, x1, y1, z1, wall, floor = wall, roof = wall) {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1;
    if (y === y0) w.put(x, y, z, floor);
    else if (y === y1) w.put(x, y, z, roof);
    else w.put(x, y, z, edge ? wall : B.AIR);
  }
}

export function tree(w, x, y, z, r, { log = B.OAK_LOG, leaf = B.OAK_LEAF, h = 4 + Math.floor(r() * 3), big = false } = {}) {
  for (let i = 0; i < h; i++) w.put(x, y + i, z, log);
  const rad = big ? 3 : 2;
  for (let dy = h - 2; dy <= h + 1; dy++) {
    const rr = dy >= h ? rad - 1 : rad;
    for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      if (Math.abs(dx) === rr && Math.abs(dz) === rr && r() < 0.5) continue;
      if (!w.get(x + dx, y + dy, z + dz)) w.put(x + dx, y + dy, z + dz, leaf);
    }
  }
}

// Big jungle tree: thick trunk, wide canopy, hanging leaves.
export function jungleTree(w, x, y, z, r) {
  const h = 10 + Math.floor(r() * 8);
  for (let i = 0; i < h; i++) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) w.put(x + dx, y + i, z + dz, B.JUNGLE_LOG);
  for (let dy = -2; dy <= 2; dy++) {
    const rr = 5 - Math.abs(dy);
    for (let dz = -rr; dz <= rr + 1; dz++) for (let dx = -rr; dx <= rr + 1; dx++) {
      if (Math.hypot(dx - 0.5, dz - 0.5) > rr + 0.5 || r() < 0.12) continue;
      if (!w.get(x + dx, y + h + dy, z + dz)) w.put(x + dx, y + h + dy, z + dz, B.JUNGLE_LEAF);
    }
  }
  for (let i = 0; i < 10; i++) {
    const dx = Math.floor((r() - 0.5) * 10), dz = Math.floor((r() - 0.5) * 10);
    for (let k = 1; k < 2 + r() * 4; k++) if (!w.get(x + dx, y + h - 2 - k, z + dz)) w.put(x + dx, y + h - 2 - k, z + dz, B.JUNGLE_LEAF);
  }
}

// Floating island: an upside-down cone of stone/dirt with a grass top.
// Returns the top surface y (walkable y = top + 1).
export function island(w, cx, top, cz, radius, r, { grass = B.TURF, dirt = B.LOAM, stone = B.STONE, depth = 1.2, ores = 0.04, deco = true } = {}) {
  const R = radius;
  for (let z = -R - 2; z <= R + 2; z++) for (let x = -R - 2; x <= R + 2; x++) {
    const ang = Math.atan2(z, x);
    const edge = R + Math.sin(ang * 3 + cx) * 1.2 + Math.sin(ang * 7 + cz) * 0.7;
    const d = Math.hypot(x, z);
    if (d > edge) continue;
    const below = Math.floor((edge - d) * depth + 1 + r() * 1.5);
    for (let y = top - below; y <= top; y++) {
      let id = y === top ? grass : y > top - 3 ? dirt : stone;
      if (id === stone && r() < ores) id = r() < 0.5 ? B.COAL_ORE : r() < 0.7 ? B.IRON_ORE : r() < 0.85 ? B.GOLD_ORE : B.DIAMOND_ORE;
      w.put(cx + x, y, cz + z, id);
    }
    if (deco && grass === B.TURF && r() < 0.06) w.put(cx + x, top + 1, cz + z, r() < 0.7 ? B.TALL_GRASS : r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
  }
  return top;
}

// Rolling terrain over the whole world. Returns heightmap(x, z).
export function terrain(w, seed, { base = 40, amp = 14, water = 36, biome = 'plains', trees = 0.012, flowers = 0.05 } = {}) {
  const n = noise2(seed), m = noise2(seed + 1), r = mulberry32(seed + 2);
  const H = new Int16Array(w.sx * w.sz);
  for (let z = 0; z < w.sz; z++) for (let x = 0; x < w.sx; x++) {
    const hills = n(x, z, 5, 0.012) * amp * 2 + m(x, z, 3, 0.004) * amp * 1.5;
    const h = Math.max(4, Math.min(w.sy - 20, Math.floor(base + hills)));
    H[z * w.sx + x] = h;
    const beach = h <= water + 1;
    const top = biome === 'jungle' ? (beach ? B.MUD : B.TURF) : biome === 'desert' ? B.SAND : biome === 'snow' ? B.SNOW : (beach ? B.SAND : B.TURF);
    const sub = top === B.SAND ? B.SAND : biome === 'jungle' && beach ? B.MUD : B.LOAM;
    w.put(x, 0, z, B.BEDROCK);
    for (let y = 1; y <= h; y++) {
      let id = y === h ? top : y > h - 4 ? sub : B.STONE;
      if (id === B.STONE) {
        const o = r();
        if (o < 0.012) id = B.COAL_ORE;
        else if (o < 0.019 && y < base) id = B.IRON_ORE;
        else if (o < 0.0215 && y < base - 10) id = B.GOLD_ORE;
        else if (o < 0.0225 && y < base - 18) id = B.DIAMOND_ORE;
        else if (o < 0.024) id = B.GRAVEL;
      }
      w.put(x, y, z, id);
    }
    for (let y = h + 1; y <= water; y++) w.put(x, y, z, B.WATER);
  }
  // Decoration pass.
  for (let z = 3; z < w.sz - 3; z++) for (let x = 3; x < w.sx - 3; x++) {
    const h = H[z * w.sx + x];
    if (h <= water) continue;
    const top = w.get(x, h, z);
    if (top === B.TURF || top === B.SNOW) {
      const k = r();
      if (k < trees) {
        if (biome === 'jungle') { if (r() < 0.35) jungleTree(w, x, h + 1, z, r); else tree(w, x, h + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.JUNGLE_LEAF, h: 5 + Math.floor(r() * 4) }); }
        else tree(w, x, h + 1, z, r, r() < 0.3 ? { log: B.LOG, leaf: B.LEAF } : {});
      } else if (k < trees + flowers) {
        w.put(x, h + 1, z, biome === 'jungle' ? (r() < 0.5 ? B.FERN : B.TALL_GRASS) : r() < 0.7 ? B.TALL_GRASS : [B.FLOWER_RED, B.FLOWER_YELLOW, B.MUSHROOM][Math.floor(r() * 3)]);
      }
    } else if (top === B.SAND && biome === 'desert' && r() < 0.006) {
      for (let i = 1; i <= 2 + Math.floor(r() * 2); i++) w.put(x, h + i, z, B.CACTUS);
    } else if (top === B.SAND && r() < 0.01) w.put(x, h + 1, z, B.DEAD_BUSH);
  }
  return (x, z) => H[Math.max(0, Math.min(w.sz - 1, Math.floor(z))) * w.sx + Math.max(0, Math.min(w.sx - 1, Math.floor(x)))];
}

// A small cottage with a door gap, windows and a roof.
export function house(w, x, y, z, r, { wall = B.PLANKS, roof = B.ROOF, w0 = 7, d0 = 6, h = 4 } = {}) {
  hollow(w, x, y, z, x + w0 - 1, y + h, z + d0 - 1, wall, B.PLANKS_DARK, wall);
  for (const [cx, cz] of [[x, z], [x + w0 - 1, z], [x, z + d0 - 1], [x + w0 - 1, z + d0 - 1]]) for (let k = 1; k < h; k++) w.put(cx, y + k, cz, B.OAK_LOG);
  const door = x + Math.floor(w0 / 2);
  w.put(door, y + 1, z, B.AIR); w.put(door, y + 2, z, B.AIR);
  w.put(x, y + 2, z + 2, B.GLASS); w.put(x + w0 - 1, y + 2, z + 2, B.GLASS);
  for (let k = 0; k <= Math.ceil(w0 / 2); k++) for (let zz = z - 1; zz <= z + d0; zz++) {
    w.put(x - 1 + k, y + h + k, zz, roof);
    w.put(x + w0 - k, y + h + k, zz, roof);
  }
  return { door: { x: door + 0.5, y: y + 1, z: z - 1 } };
}
