// Per-map style: every hand-built map gets an era/look (modern city, old
// town, ruins, temple, sci-fi, industrial, wild west, tropical, snow village,
// harbour...) and its own atmosphere (sky, fog, sun, fill light).
//
// styleMap(game) runs right after the mode's generate() on every machine
// (host and clients build the same map from the seed): it decorates the map
// with props from the style's palette and returns the atmosphere the
// renderer applies (null = the mode's own sky). Decoration is cosmetic only:
// props go against walls with a 2-wide walkway kept clear, never near
// spawns / beds / generators / flags (any point found in the map layout), and
// material swaps only trade a full block for a same-shaped variant.
import { B, BLOCKS } from '../../engine/world/blocks.js';

const mulberry = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ------------------------------------------------------------ palettes
// floor: props standing against a wall (facing away from it)
// wall:  thin things hung on a wall at head height
// out:   outdoor-only floor props (open sky above)
// in:    indoor-only floor props
// swap:  [from, to, chance] material variants
// vines / webs: overgrowth chance
const P = {
  modern: {
    floor: ['TRASH_CAN', 'BIN_GREEN', 'BIN_BLUE', 'PLANTER', 'DRUM_GRAY', 'CRATE_STEEL', 'HYDRANT', 'BOLLARD'],
    out: ['STREET_LAMP', 'METAL_BENCH', 'TRAFFIC_CONE', 'MAILBOX_RED', 'SIGN_POST'],
    in: ['SOFA_GRAY', 'SOFA_BLUE', 'POT_TREE', 'FLOOR_LAMP', 'TV_FLAT', 'FRIDGE', 'COUNTER', 'CUPBOARD_WALNUT', 'WALL_SHELF'],
    wall: ['PLAQUE_BRASS', 'WALL_CLOCK', 'VENT'],
    swap: [['COBBLE', 'PAVEMENT', 0.5], ['STONE_TILES', 'PAVEMENT', 0.3]],
  },
  medieval: {
    floor: ['BARREL', 'BARREL_DARK', 'CRATE', 'CRATE_SMALL', 'CRATE_FRUIT', 'BASKET', 'ROPE_COIL', 'HAY'],
    out: ['WELL_BUCKET', 'ANVIL_BLOCK', 'BARREL'],
    in: ['BENCH_OAK', 'STOOL_OAK', 'CUPBOARD_DARK', 'PANTRY_SHELF', 'POT_FERN', 'TOOL_RACK'],
    wall: ['BANNER_RED', 'BANNER_BLUE', 'WALL_LANTERN', 'WANTED_BOARD', 'PLAQUE_WOOD', 'SHUTTER'],
    swap: [['COBBLE', 'MOSSY_COBBLE', 0.12], ['PLANKS', 'WEATHERED_PLANKS', 0.08]],
  },
  ruins: {
    floor: ['RUBBLE', 'RUBBLE', 'BROKEN_PILLAR', 'FALLEN_COLUMN', 'POT_FERN'],
    out: ['RUBBLE', 'BROKEN_PILLAR'],
    in: ['RUBBLE', 'CRATE_DARK'],
    wall: ['PLAQUE_STONE', 'WALL_LANTERN'],
    swap: [['BRICKS', 'CRACKED_BRICKS', 0.25], ['BRICKS', 'BRICKS_MOSSY', 0.15], ['COBBLE', 'MOSSY_COBBLE', 0.3], ['STONE', 'OVERGROWN_STONE', 0.05],
      ['SANDSTONE', 'SMOOTH_SANDSTONE', 0.15], ['RED_BRICK', 'CRACKED_RED_BRICK', 0.25]],
    vines: 0.35, webs: 0.25,
  },
  temple: {
    floor: ['POT_TULIP', 'POT_FERN', 'POT_TREE', 'BROKEN_PILLAR'],
    out: ['POT_TULIP', 'PLANTER'],
    in: ['BENCH_CHERRY', 'POT_FERN', 'PANTRY_SHELF'],
    wall: ['BANNER_PURPLE', 'BANNER_YELLOW', 'PLAQUE_STONE', 'WALL_LANTERN'],
    swap: [['STONE_TILES', 'MARBLE_TILES', 0.25], ['QUARTZ', 'MARBLE_POLISHED', 0.2], ['LAVENDER_BRICKS', 'GLAZED_PURPLE', 0.06]],
    vines: 0.08,
  },
  scifi: {
    floor: ['CRATE_STEEL', 'DRUM_BLUE', 'PIPE_VALVE', 'SERVER_RACK', 'PIPE_STEEL'],
    out: ['BOLLARD', 'CRATE_STEEL', 'DRUM_GRAY'],
    in: ['DESK_COMPUTER', 'SERVER_RACK', 'FRIDGE_STEEL', 'GAME_CABINET', 'POT_TREE'],
    wall: ['VENT', 'PLAQUE_BRASS'],
    swap: [['SMOOTH_STONE', 'HULL_PLATE', 0.15], ['POLISHED', 'HULL_PLATE', 0.1], ['DARK_STONE', 'TECH_PANEL', 0.1], ['POLISHED_DARK', 'TECH_PANEL', 0.08]],
  },
  industrial: {
    floor: ['DRUM_RED', 'DRUM_YELLOW', 'DRUM_GRAY', 'CRATE_STEEL', 'PIPE_STEEL', 'PIPE_VALVE', 'CRATE_SUPPLY'],
    out: ['TRAFFIC_CONE', 'SANDBAGS', 'DRUM_RED'],
    in: ['TOOL_RACK', 'CRATE_STEEL'],
    wall: ['VENT', 'PLAQUE_BRASS'],
    swap: [['COBBLE', 'CONCRETE_BLOCKS', 0.1], ['STONE', 'RUSTY_PLATE', 0.0]],
  },
  western: {
    floor: ['BARREL', 'BARREL_DARK', 'CRATE', 'POT_CACTUS', 'SANDBAGS', 'WELL_BUCKET'],
    out: ['POT_CACTUS', 'BARREL'],
    in: ['STOOL_PINE', 'BENCH_PINE', 'TOOL_RACK'],
    wall: ['WANTED_BOARD', 'WALL_LANTERN', 'PLAQUE_WOOD'],
    swap: [['PLANKS', 'WEATHERED_PLANKS', 0.3], ['PLANKS_DARK', 'WEATHERED_PLANKS', 0.15]],
  },
  tropical: {
    floor: ['POT_FERN', 'BASKET', 'CRATE_FRUIT', 'BARREL'],
    out: ['POT_FERN', 'BASKET'],
    in: ['STOOL_BAMBOO', 'BENCH_BAMBOO'],
    wall: ['WALL_LANTERN', 'PLAQUE_WOOD'],
    swap: [['HAY', 'THATCH', 0.6]],
    vines: 0.12,
  },
  harbour: {
    floor: ['BARREL', 'CRATE', 'ROPE_COIL', 'CRATE_FRUIT', 'DRUM_RED', 'BARREL_DARK'],
    out: ['BARREL', 'CRATE_SUPPLY'],
    in: ['BENCH_DARK', 'CUPBOARD_DARK'],
    wall: ['WALL_LANTERN', 'PLAQUE_WOOD', 'WANTED_BOARD'],
    swap: [['PLANKS', 'WEATHERED_PLANKS', 0.2]],
    webs: 0.08,
  },
  snow: {
    floor: ['BARREL', 'CRATE', 'BASKET', 'BARREL_DARK'],
    out: ['WELL_BUCKET'],
    in: ['BENCH_PINE', 'CUPBOARD_PINE', 'STOOL_PINE'],
    wall: ['BANNER_BLUE', 'WALL_LANTERN', 'PLAQUE_WOOD'],
    swap: [['PLANKS', 'PINE_PLANKS', 0.25]],
  },
  desert: {
    floor: ['BARREL', 'CRATE_RIBBED', 'CRATE_RED', 'POT_CACTUS', 'SANDBAGS', 'BARREL_DARK'],
    out: ['POT_CACTUS', 'BARREL', 'CRATE_RED'],
    in: ['BENCH_DARK', 'CRATE_RIBBED', 'TOOL_RACK', 'BARREL'],
    wall: ['WALL_LANTERN', 'BANNER_RED', 'PLAQUE_STONE'],
    swap: [['SUNSTONE_BRICKS', 'SUNSTONE_CRACKED', 0.04]],
  },
  neon: {
    floor: ['GAME_CABINET', 'TRASH_CAN', 'BOLLARD', 'PLANTER'],
    out: ['STREET_LAMP', 'TRAFFIC_CONE'],
    in: ['SOFA_MAGENTA', 'SOFA_CYAN', 'TV_FLAT'],
    wall: ['VENT', 'PLAQUE_BRASS'],
    swap: [],
  },
};

// ------------------------------------------------------------ atmospheres
const A = {
  goldenDay: { sky: 'day', zenith: '#3a86e6', horizon: '#ffe4b8', sun: '#ffe0a0', fill: ['#ffe8d0', '#a07a50'], sunDir: [0.62, 0.52, 0.32], fog: [80, 230], light: 1.05 },
  mistyMorning: { sky: 'day', zenith: '#7aa4cc', horizon: '#d6e2e6', sun: '#fff2dc', cloud: '#f4f6f8', clouds: 0.85, fill: ['#dfe8f0', '#7a7a70'], sunDir: [-0.55, 0.42, 0.3], fog: [42, 150], light: 0.85 },
  labNight: { sky: 'night', fill: ['#a8bcff', '#4a4a6a'], fog: [55, 170], light: 0.6, exposure: 1.12, sunDir: [0.3, 0.8, 0.5] },
  sunset: { sky: 'sunset', sunDir: [0.85, 0.22, 0.2], fog: [70, 210], light: 0.82 },
  cityDusk: { sky: 'sunset', zenith: '#2a3a7a', horizon: '#f0a07a', sun: '#ffb080', cloud: '#e8b8b0', clouds: 0.7, fill: ['#b8b0e8', '#7a5a50'], sunDir: [-0.8, 0.2, -0.3], fog: [55, 180], light: 0.75 },
  hazyDay: { sky: 'day', zenith: '#5a9ad8', horizon: '#f0e2c8', sun: '#fff0c8', fill: ['#f0e8dc', '#a08a6a'], sunDir: [0.4, 0.75, 0.4], fog: [60, 190], light: 1.05, clouds: 0.3 },
  clearDay: { sky: 'day', sunDir: [0.42, 0.78, 0.46], fog: [80, 240], light: 1 },
  brightCastle: { sky: 'day', zenith: '#2a80f0', horizon: '#cfeaff', sun: '#fff6e0', clouds: 0.6, sunDir: [0.3, 0.85, -0.4], fog: [80, 240], light: 1.05 },
  desertHeat: { sky: 'day', zenith: '#4a8ad0', horizon: '#f2d8a8', sun: '#fff0c0', fogColor: '#ead6ae', fill: ['#fff0d8', '#b08a5a'], sunDir: [0.2, 0.9, 0.3], fog: [55, 190], light: 1.1, clouds: 0.15 },
  tropical: { sky: 'day', zenith: '#1a90e8', horizon: '#c8f4f0', sun: '#fff8d8', fill: ['#d8fff4', '#6a9a7a'], sunDir: [0.5, 0.8, 0.2], fog: [75, 230], light: 1.08, clouds: 0.5 },
  neonNight: { sky: 'neon', fog: [55, 180], light: 0.68, exposure: 1.1 },
  jungleHaze: { sky: 'jungle', horizon: '#c8e4c0', fogColor: '#b8d8b0', fill: ['#d8f0d0', '#5a7a4a'], sunDir: [-0.3, 0.8, 0.4], fog: [50, 170], light: 0.92 },
  westSunset: { sky: 'sunset', zenith: '#4a3a8a', horizon: '#ffb070', sun: '#ffa060', fill: ['#ffd0b0', '#9a5a3a'], sunDir: [0.9, 0.18, 0.1], fog: [70, 220], light: 0.85 },
  dustHaze: { sky: 'sunset', zenith: '#8a6a5a', horizon: '#f0c89a', sun: '#ffd0a0', fogColor: '#e0bc94', clouds: 0.2, fill: ['#f8dcc0', '#9a7050'], sunDir: [-0.6, 0.35, 0.3], fog: [45, 170], light: 0.9 },
  snowBright: { sky: 'day', zenith: '#6aa8f0', horizon: '#eef4ff', sun: '#ffffff', cloud: '#ffffff', fill: ['#f0f6ff', '#c8d0dc'], sunDir: [0.3, 0.6, 0.6], fog: [55, 180], light: 1.12, clouds: 0.7 },
  fogHarbour: { sky: 'storm', zenith: '#7a8894', horizon: '#c0cad0', fogColor: '#b8c2c8', fill: ['#d0d8e0', '#6a7078'], sunDir: [0.2, 0.7, -0.5], fog: [28, 120], light: 0.82, clouds: 0.95 },
  volcanic: { sky: 'storm', zenith: '#2a1414', horizon: '#c0583e', bottom: '#2a0a08', sun: '#ff8a5a', cloud: '#6a3a32', fogColor: '#7a3a2a', fill: ['#ffb8a0', '#5a2a20'], sunDir: [0.5, 0.45, 0.2], fog: [40, 160], light: 0.78 },
  sunrise: { sky: 'sunset', zenith: '#4a6ad0', horizon: '#ffc8a0', sun: '#ffd8b0', sunDir: [-0.85, 0.25, 0.2], fog: [90, 260], light: 0.9 },
  twilight: { sky: 'night', zenith: '#0a1240', horizon: '#3a3a8a', fill: ['#b0b8ff', '#4a4060'], fog: [90, 260], light: 0.62, stars: 0.8, exposure: 1.1 },
  manorNight: { sky: 'night', zenith: '#060a24', horizon: '#24305e', fill: ['#a8b4ff', '#3a3450'], fog: [50, 170], light: 0.58, exposure: 1.15, sunDir: [0.4, 0.7, 0.3] },
  valley: { sky: 'day', zenith: '#3a90f0', horizon: '#d8ecf4', sun: '#fff4dc', sunDir: [-0.4, 0.7, 0.5], fog: [70, 210], light: 1 },
  sunfort: { sky: 'day', zenith: '#2c7ce8', horizon: '#ffe6bc', sun: '#fff2c8', fogColor: '#f0dcb4', fill: ['#fff2dc', '#b88a54'], sunDir: [0.5, 0.78, 0.38], fog: [85, 250], light: 1.2, clouds: 0.18 },
  overcast: { sky: 'storm', zenith: '#7a8698', horizon: '#c8cfd8', fogColor: '#c0c6ce', fill: ['#d8dde4', '#7a7870'], fog: [55, 180], light: 0.85, clouds: 0.95 },
};

// mode:map -> [style (null = no props), atmosphere, prop density]
export const MAP_STYLES = {
  'infection:temple': ['temple', 'goldenDay', 0.05],
  'infection:quarter': ['medieval', 'mistyMorning', 0.06],
  'infection:lab': ['scifi', 'labNight', 0.05],
  'infection:town': ['modern', 'sunset', 0.06],
  'infection:city': ['modern', 'cityDusk', 0.04],
  'infection:site': ['industrial', 'hazyDay', 0.05],
  'infection:rimewater': ['snow', 'snowBright', 0.04],
  'infection:hollow': ['ruins', 'overcast', 0.05],
  'infection:station': ['modern', 'labNight', 0.03],
  'infection:sunreef': ['tropical', 'tropical', 0.04],
  'ctf:brightwater': ['modern', 'clearDay', 0.04],
  'ctf:crowns': ['medieval', 'brightCastle', 0.04],
  'ctf:lagoon': ['tropical', 'tropical', 0.04],
  'ctf:neon': ['neon', 'neonNight', 0.04],
  'ctf:vinewood': ['ruins', 'jungleHaze', 0.05],
  'war:canyon': ['western', 'westSunset', 0.05],
  'war:dunespire': ['ruins', 'dustHaze', 0.05],
  'war:frostholm': ['snow', 'snowBright', 0.05],
  'war:harbour': ['harbour', 'fogHarbour', 0.06],
  'war:sunkeep': ['desert', 'sunfort', 0.04],
  'war:quarry': ['industrial', 'volcanic', 0.05],
  'bedwars:skyhearth': [null, 'sunrise'], 'bedwars:twinspire': [null, 'twilight'],
  'bedwars:eightfold': [null, 'clearDay'], 'bedwars:lanternring': [null, 'goldenDay'],
  'bedwars:corsaircove': [null, 'tropical'], 'bedwars:neonheights': [null, 'neonNight'],
  'skywars:*': [null, 'goldenDay'],
  'hideseek:*': [null, 'manorNight'],
  'hideseek:honeybrook': [null, 'goldenDay'], 'hideseek:tinkertop': [null, 'clearDay'],
  'hideseek:stonehollow': [null, 'twilight'], 'hideseek:brightfield': [null, 'hazyDay'], 'hideseek:lanternrow': [null, 'cityDusk'],
  'raid:*': ['ruins', 'valley', 0.015],
  'parkour:village': [null, 'goldenDay'], 'parkour:castle': [null, 'mistyMorning'], 'parkour:falls': [null, 'tropical'],
  'parkour:mesa': [null, 'sunfort'], 'parkour:grove': [null, 'jungleHaze'], 'parkour:candy': [null, 'sunrise'], 'parkour:skyline': [null, 'neonNight'],
};
export const STYLE_NAMES = { modern: 'Modern city', medieval: 'Old town', ruins: 'Ruins', temple: 'Temple', scifi: 'Sci-fi', industrial: 'Industrial', western: 'Wild west', tropical: 'Tropical', harbour: 'Old harbour', snow: 'Snow village', neon: 'Neon city', desert: 'Desert fort' };

const id = (k) => (typeof k === 'number' ? k : B[k]);
const full = (b) => b && b.solid && b.opaque && b.render === 'cube';
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];   // e, w, s, n: facing index order

// Every {x, y, z} found in the map layout (spawns, beds, flags, gens...).
function keyPoints(map) {
  const out = [], seen = new Set();
  const walk = (o, d) => {
    if (!o || typeof o !== 'object' || d > 4 || seen.has(o)) return;
    seen.add(o);
    if (typeof o.x === 'number' && typeof o.z === 'number') out.push([o.x, o.y ?? 0, o.z]);
    if (Array.isArray(o) && o.length === 3 && o.every((v) => typeof v === 'number')) out.push(o);
    for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v, d + 1);
  };
  walk(map, 0);
  return out;
}

export function styleMap(game) {
  const w = game.world, map = game.map ?? {};
  if (!w || w.chunked) return null;
  const mid = game.mode?.id, key = `${mid}:${map.id ?? ''}`;
  const entry = MAP_STYLES[key] ?? MAP_STYLES[`${mid}:*`];
  if (!entry) return null;
  const [styleKey, atmoKey, density = 0.05] = entry;
  map.style = styleKey; map.atmosphere = atmoKey;
  if (styleKey) decorate(w, map, P[styleKey], density, mulberry((game.seed ?? 1) * 7 + 13));
  return A[atmoKey] ?? null;
}

function decorate(w, map, st, density, r) {
  const { sx, sy, sz } = w;
  // Material swaps.
  const swaps = new Map();
  for (const [from, to, p] of st.swap ?? []) { const a = id(from), b = id(to); if (a != null && b != null && p > 0 && full(BLOCKS[b])) (swaps.get(a) ?? swaps.set(a, []).get(a)).push([b, p]); }
  // Avoid zone: 3 blocks around every layout point.
  const avoid = new Set();
  for (const [x, y, z] of keyPoints(map)) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) avoid.add((Z + dz) * sx + X + dx);
    void Y;
  }
  const d = w.data;
  const at = (x, y, z) => (x < 0 || z < 0 || y < 0 || x >= sx || z >= sz || y >= sy ? 0 : d[(y * sz + z) * sx + x]);
  if (swaps.size) for (let i = 0; i < d.length; i++) { const s = swaps.get(d[i]); if (!s) continue; for (const [b, p] of s) if (r() < p) { d[i] = b; break; } }

  const blk = (x, y, z) => BLOCKS[at(x, y, z)];
  const air = (x, y, z) => at(x, y, z) === 0;
  const skyOpen = (x, y, z) => { for (let k = y; k < Math.min(sy, y + 12); k++) if (!air(x, k, z)) return false; return true; };
  const used = new Set();
  const near = (x, y, z) => { for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (used.has(`${x + dx},${y},${z + dz}`)) return true; return false; };
  const floor = (st.floor ?? []).map(id).filter((v) => v != null && BLOCKS[v]);
  const outP = (st.out ?? []).map(id).filter((v) => v != null && BLOCKS[v]);
  const inP = (st.in ?? []).map(id).filter((v) => v != null && BLOCKS[v]);
  const wallP = (st.wall ?? []).map(id).filter((v) => v != null && BLOCKS[v]);
  const place = (x, y, z, base, f) => { const b = BLOCKS[base]; w.put(x, y, z, b.facing >= 0 || b.variantOf !== base ? b.variantOf + f : base); };
  let props = 0;
  for (let y = 1; y < sy - 3; y++) for (let z = 2; z < sz - 2; z++) for (let x = 2; x < sx - 2; x++) {
    if (!air(x, y, z) || !air(x, y + 1, z) || !air(x, y + 2, z)) continue;
    if (!full(blk(x, y - 1, z))) continue;
    if (avoid.has(z * sx + x)) continue;
    // Exactly one wall side (2 high), the opposite side open for 2 cells.
    let wallDir = -1, walls = 0;
    for (let i = 0; i < 4; i++) { const [dx, dz] = DIRS[i]; if (full(blk(x + dx, y, z + dz)) && full(blk(x + dx, y + 1, z + dz))) { walls++; wallDir = i; } }
    if (walls === 0) continue;
    const corner = walls === 2;
    if (walls > 2) continue;
    if (walls === 1) {
      const [dx, dz] = DIRS[wallDir];
      let ok = true;
      for (let k = 1; k <= 2 && ok; k++) for (let h = 0; h < 2; h++) if (!air(x - dx * k, y + h, z - dz * k)) ok = false;
      if (!ok || !full(blk(x - dx, y - 1, z - dz))) continue;
      // Along a wall run (not a door gap): a neighbour along the wall also has the wall.
      const [px, pz] = [dz, dx];
      if (!full(blk(x + px + dx, y, z + pz + dz)) && !full(blk(x - px + dx, y, z - pz + dz))) continue;
      // Keep the cells beside us walkable: they must be open floor too.
      if (!air(x + px, y, z + pz) || !air(x - px, y, z - pz)) continue;
    }
    // Overgrowth: vines hanging off ledges, webs in upper corners.
    if (st.webs && corner && r() < st.webs * 0.3 && air(x, y + 2, z) && !air(x, y + 3, z)) { w.put(x, y + 2, z, B.COBWEB); continue; }
    if (corner) continue;
    if (near(x, y, z) || r() > density) continue;
    const [dx, dz] = DIRS[wallDir];
    const away = wallDir ^ 1;   // facing index pointing away from the wall
    const outdoor = skyOpen(x, y, z);
    if (st.vines && outdoor && r() < st.vines) {
      // A curtain of vines down the wall face above (cosmetic, climbable).
      let top = y + 1; while (top < sy - 1 && air(x, top + 1, z) && full(blk(x + dx, top + 1, z + dz))) top++;
      for (let k = Math.max(y + 2, top - 3 - Math.floor(r() * 4)); k <= top; k++) w.put(x, k, z, B.VINE);
      used.add(`${x},${y},${z}`); props++; continue;
    }
    if (wallP.length && r() < 0.3) {
      const pid = wallP[Math.floor(r() * wallP.length)];
      if (BLOCKS[pid].render === 'cube') { if (full(blk(x + dx, y + 1, z + dz))) w.put(x + dx, y + 1, z + dz, pid); }
      else place(x, y + 1, z, pid, away);
      used.add(`${x},${y},${z}`); props++; continue;
    }
    const pool = outdoor ? [...floor, ...outP] : [...floor, ...inP];
    if (!pool.length) continue;
    const pid = pool[Math.floor(r() * pool.length)];
    place(x, y, z, pid, away);
    used.add(`${x},${y},${z}`); props++;
  }
  map.decorProps = props;
}
