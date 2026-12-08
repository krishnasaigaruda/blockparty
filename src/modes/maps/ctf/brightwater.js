// BRIGHTWATER CROSSING (CTF): a mirrored valley split by a river. Each team
// has a walled fort with a flag dais in its courtyard, two spawn halls, a
// rampart walk over the front gate and corner towers. Three routes cross the
// valley: the centre road over a stone bridge with a climbable pavilion, the
// north ridge with a high plank bridge, and the south gully with a tunnel and
// a boardwalk at water level.
import { B } from '../../../engine/world/blocks.js';
import { noise2, tree } from '../../../game/worldgen.js';
import { flight, ladder, building, lampPost } from '../kit.js';
import { mirrorX, mirrorZ, finishCtf } from '../arena.js';
import { dressArena } from '../dress.js';

const W = 128, D = 80, H = 48;
const GY = 12;                 // field ground block (stand at GY + 1)
const BP = GY + 2;             // fort plateau block (stand at BP + 1)
const RED = 0;
const mx = (x) => W - 1 - x;

export default { id: 'brightwater', name: 'Brightwater Crossing', sky: 'day', fog: [70, 210], build: generate };

const RIDGE = { x0: 34, x1: 57, z0: 3, z1: 12 };     // north high ground (top GY + 4)
const GULLY = { x0: 33, x1: 56, z0: 67, z1: 75 };    // south sunken lane (floor GY - 2)
const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

function heightAt(x, z, n) {
  const e = Math.min(x, z, D - 1 - z);
  if (e <= 2) return Math.floor(GY + 7 - e * 1.6 + n(x * 3, z * 3, 2, 0.08) * 3);
  if (x >= 3 && x <= 27 && z >= 14 && z <= 65) return BP;
  if (inRect(RIDGE, x, z)) return GY + 4;
  if (inRect(GULLY, x, z)) return GY - 2;
  if (x >= 58) return GY - 4;
  if (x === 57) return GY - 3;
  if (x === 56) return GY - 2;
  if (x === 55) return GY - 1;
  const flat = (z >= 31 && z <= 48) || x <= 31 || z <= 14 || z >= 65 || (x >= 41 && x <= 49 && z <= 20) || (x >= 42 && x <= 48 && z >= 62) || (x >= 36 && x <= 48 && z >= 19 && z <= 31) || (x >= 40 && x <= 48 && z >= 50 && z <= 58);
  if (flat) return GY;
  return GY + Math.max(0, Math.min(2, Math.round(n(x, z, 3, 0.07) * 4 + 0.15)));
}

function generate(w, r, { seed } = {}) {
  const M = mirrorX(w);
  const MZ = mirrorZ(M);
  const n = noise2(((seed ?? 11) ^ 0xc7f) >>> 0);
  const ground = new Int16Array(W * D);
  const gh = (x, z) => ground[z * W + x];

  // 1. Terrain, the red half (mirrored as it is written).
  for (let z = 0; z < D; z++) for (let x = 0; x < 64; x++) {
    const h = heightAt(x, z, n);
    ground[z * W + x] = h; ground[z * W + mx(x)] = h;
    const e = Math.min(x, z, D - 1 - z);
    const river = x >= 55 && !inRect(RIDGE, x, z) && !inRect(GULLY, x, z) && e > 2;
    M.put(x, 0, z, B.BEDROCK);
    for (let y = 1; y <= h; y++) {
      let id = y === h ? B.TURF : y > h - 3 ? B.LOAM : B.STONE;
      if (e <= 2 && y > GY - 2) id = y === h ? ((x * 7 + z * 3) % 4 ? B.TURF : B.MOSS) : (y + z + x) % 5 === 0 ? B.COBBLE : B.STONE;
      if (inRect(RIDGE, x, z) && y > GY - 2 && y < h) id = (x + y * 3 + z) % 6 === 0 ? B.COBBLE : B.STONE;
      if (river && y === h) id = x >= 58 ? ((x * 5 + z * 3) % 7 === 0 ? B.GRAVEL : B.SAND) : B.SAND;
      if (river && y < h && y > h - 3) id = B.SAND;
      if (inRect(GULLY, x, z) && y === h) id = (x * 3 + z * 7) % 5 === 0 ? B.COBBLE : (x + z) % 3 === 0 ? B.GRAVEL : B.PATH;
      M.put(x, y, z, id);
    }
    if (river && x >= 57) for (let y = h + 1; y <= GY - 2; y++) M.put(x, y, z, B.WATER);
  }
  // Invisible wall just inside the boundary ridge.
  for (let z = 0; z < D; z++) for (let x = 0; x < 64; x++) {
    if (Math.min(x, z, D - 1 - z) !== 2) continue;
    for (let y = gh(x, z) + 1; y < H - 1; y++) M.put(x, y, z, B.BARRIER);
  }

  // 2. Roads.
  for (let x = 28; x <= 54; x++) for (let z = 36; z <= 43; z++) {
    if (gh(x, z) !== GY) continue;
    M.put(x, GY, z, z === 36 || z === 43 ? B.GRAVEL : (x * 7 + z * 3) % 11 === 0 ? B.COBBLE : B.PATH);
  }
  for (let x = 17; x <= 33; x++) for (let z = 7; z <= 9; z++) if (gh(x, z) === GY) M.put(x, GY, z, (x + z) % 5 ? B.PATH : B.GRAVEL);
  for (let x = 17; x <= 30; x++) for (let z = 70; z <= 72; z++) if (gh(x, z) === GY) M.put(x, GY, z, (x + z) % 5 ? B.PATH : B.GRAVEL);
  for (let z = 10; z <= 13; z++) for (let x = 14; x <= 16; x++) M.put(x, GY, z, B.PATH);
  for (let z = 66; z <= 69; z++) for (let x = 14; x <= 16; x++) M.put(x, GY, z, B.PATH);
  for (let x = RIDGE.x0; x <= RIDGE.x1; x++) for (let z = 6; z <= 8; z++) M.put(x, GY + 4, z, (x * 3 + z) % 4 ? B.PATH : B.TURF);

  bridges(M, r);
  fort(M, MZ, r);
  field(M, r, gh);

  // Trees along the boundary ridge.
  for (let z = 6; z < D - 6; z += 8) tree(M, 1, gh(1, z) + 1, z, r, { log: B.OAK_LOG, leaf: B.OAK_LEAF, h: 4 });
  for (let x = 6; x < 56; x += 9) {
    tree(M, x, gh(x, 1) + 1, 1, r, { h: 4 });
    tree(M, x + 4, gh(x + 4, D - 2) + 1, D - 2, r, { log: B.LOG, leaf: B.LEAF_AUTUMN, h: 4 });
  }

  // Spawns: inside the two spawn halls of each fort.
  const spawns = [];
  for (const zc of [16.5, 19.5, 22.5]) for (const xc of [5.5, 8, 10.5]) { spawns.push([xc, BP + 1, zc]); spawns.push([xc, BP + 1, D - zc]); }
  return dressArena(w, r, finishCtf(w, {
    flag: { x: 13, y: BP + 1.5, z: 40 },
    spawns,
    lanes: {
      center: [[13, BP + 1, 40], [19, BP + 1, 40], [25, BP + 1, 40], [31, GY + 1, 40], [38, GY + 1, 40], [46, GY + 1, 39.5], [53, GY + 1, 40], [60, GY + 1, 39.5]],
      north: [[13, BP + 1, 40], [16, BP + 1, 31], [15, BP + 1, 22], [15, BP + 1, 17], [15, GY + 1, 10.5], [22, GY + 1, 8], [28.5, GY + 1, 8], [35, GY + 5, 8], [42, GY + 5, 7.5], [49, GY + 5, 7.5], [55, GY + 5, 7], [61, GY + 5, 7]],
      south: [[13, BP + 1, 40], [16, BP + 1, 48], [15, BP + 1, 57], [15, BP + 1, 62], [15, GY + 1, 69.5], [22, GY + 1, 71], [28.5, GY + 1, 71], [35, GY - 1, 71], [42, GY - 1, 71], [49, GY - 1, 71], [56, GY - 1, 70], [61, GY - 1, 70]],
    },
    posts: [[17, BP + 1, 36], [17, BP + 1, 44], [25.5, BP + 5, 33], [25.5, BP + 5, 47], [21.5, BP + 1, 40], [17.5, BP + 1, 20], [17.5, BP + 1, 60], [24.5, BP + 10, 16.5]],
    halls: [{ x0: 3.4, x1: 12, z0: 14.4, z1: 24, y0: BP + 0.5, y1: BP + 5 }, { x0: 3.4, x1: 12, z0: 56, z1: 65.6, y0: BP + 0.5, y1: BP + 5 }],
    base: { x0: 3, x1: 28, z0: 14, z1: 66, y: BP + 0.5 },
    gy: GY, lowY: GY - 6, lobby: { x: 64, y: GY + 7, z: 40, yaw: 0 },
  }), { theme: 'medieval', bridges: 2, stairs: 1, pieces: { watch: 1, lookout: 1, yard: 2, stalls: 1, plaza: 1 } });
}

function bridges(M) {
  // Centre: stone bridge with a pavilion you can climb.
  for (let x = 54; x <= 63; x++) for (let z = 34; z <= 45; z++) M.put(x, GY, z, z === 34 || z === 45 ? B.POLISHED : (x + z) % 2 ? B.STONE_TILES : B.POLISHED);
  for (let x = 55; x <= 63; x++) for (const z of [34, 45]) { M.put(x, GY + 1, z, B.WHITE_BRICKS); M.put(x, GY + 2, z, B.SLAB_STONE); }
  for (const x of [58, 62]) for (const z of [34, 35, 44, 45]) for (let y = GY - 4; y < GY; y++) M.put(x, y, z, z === 34 || z === 45 ? B.PILLAR : B.BRICKS);
  for (const z of [36, 43]) for (let y = GY + 1; y <= GY + 5; y++) M.put(60, y, z, B.PILLAR);
  for (let x = 59; x <= 63; x++) for (let z = 35; z <= 44; z++) {
    const edge = z === 35 || z === 44 || x === 59;
    M.put(x, GY + 6, z, edge ? B.POLISHED : B.STONE_TILES);
    if (edge && (x + z) % 2 === 0) M.put(x, GY + 7, z, B.WHITE_BRICKS);
  }
  for (const z of [36, 43]) ladder(M, 61, z, GY + 1, GY + 6, 'e');
  M.put(63, GY + 5, 39, B.LANTERN_HANG); M.put(63, GY + 5, 40, B.LANTERN_HANG);
  for (const z of [37, 38, 41, 42]) M.put(56, GY + 1, z, B.CRATE);
  M.put(56, GY + 2, 37, B.CRATE_SMALL); M.put(56, GY + 2, 42, B.CRATE_SMALL);
  for (const z of [38, 41]) M.put(63, GY + 7, z, B.CRATE);              // cover on the pavilion roof

  // North: high plank bridge between the ridges.
  for (let x = 56; x <= 63; x++) for (let z = 6; z <= 8; z++) M.put(x, GY + 4, z, x % 3 ? B.PLANKS : B.PLANKS_DARK);
  for (let x = 57; x <= 63; x++) { M.put(x, GY + 5, 5, B.FENCE); M.put(x, GY + 5, 9, B.FENCE); }
  for (const x of [60]) for (const z of [5, 9]) for (let y = GY - 4; y <= GY + 4; y++) M.put(x, y, z, B.LOG_DARK);
  M.put(60, GY + 5, 5, B.LANTERN); M.put(60, GY + 5, 9, B.LANTERN);

  // South: boardwalk at water level.
  for (let x = 56; x <= 63; x++) for (let z = 68; z <= 71; z++) M.put(x, GY - 2, z, (x + z) % 4 ? B.PLANKS_DARK : B.PLANKS);
  for (let x = 57; x <= 63; x++) for (const z of [67, 72]) M.put(x, GY - 1, z, x === 59 || x === 62 ? B.LOG_DARK : B.FENCE);
  for (const x of [59, 62]) for (const z of [67, 72]) for (let y = GY - 4; y <= GY - 2; y++) M.put(x, y, z, B.LOG_DARK);
}

// Red fort (mirrored to blue). Everything written through MZ is symmetric
// about the fort's centre line (z 39.5).
function fort(M, MZ, r) {
  const T = RED;
  // Plateau floor: tiles on a polished grid.
  for (let z = 14; z <= 39; z++) for (let x = 3; x <= 27; x++) {
    for (let y = GY + 1; y < BP; y++) MZ.put(x, y, z, B.STONE);
    MZ.put(x, BP, z, (x % 5 === 0 || z % 5 === 0) ? B.POLISHED : B.STONE_TILES);
  }
  for (let z = 14; z <= 39; z++) for (let y = GY + 1; y <= BP; y++) MZ.put(27, y, z, B.BRICKS);
  // A team-coloured runner from the gate to the flag dais.
  for (let x = 15; x <= 25; x++) for (const z of [39]) MZ.put(x, BP, z, B.CLAY + T);

  // Perimeter: back wall, side wall with a gate, double-thick front wall.
  for (let z = 14; z <= 39; z++) for (let y = BP + 1; y <= BP + 4; y++) MZ.put(3, y, z, B.BRICKS);
  for (let x = 3; x <= 27; x++) for (let y = BP + 1; y <= BP + 4; y++) {
    const gate = x >= 13 && x <= 16 && y <= BP + 3;
    MZ.put(x, y, 14, gate ? B.AIR : y === BP + 4 ? B.WHITE_BRICKS : B.BRICKS);
  }
  for (let z = 14; z <= 39; z++) for (const x of [26, 27]) for (let y = BP + 1; y <= BP + 4; y++) {
    const gate = z >= 37 && y <= BP + 3;
    MZ.put(x, y, z, gate ? B.AIR : y === BP + 4 ? B.POLISHED : B.BRICKS);
  }
  // Rampart walk over the front wall and gate (stand at BP + 5).
  for (let z = 15; z <= 39; z++) for (const x of [24, 25]) MZ.put(x, BP + 4, z, B.POLISHED);
  for (let z = 14; z <= 39; z++) if (z % 2 === 0) MZ.put(27, BP + 5, z, B.CLAY + T);
  for (let x = 3; x <= 27; x++) if (x % 2 === 1) MZ.put(x, BP + 5, 14, B.CLAY + T);
  for (let z = 14; z <= 39; z++) if (z % 2 === 1) MZ.put(3, BP + 5, z, B.WHITE_BRICKS);
  // Stairs up to the rampart.
  flight(MZ, 20, BP + 1, 30, 'e', 4, B.STAIRS_STONE, B.STONE, BP + 1, 2);
  // Front gate ramp and posts.
  for (let z = 37; z <= 39; z++) {
    MZ.put(28, GY + 1, z, B.STONE); MZ.put(28, GY + 2, z, B.STAIRS_STONE + 1);   // climbs toward -x
    MZ.put(29, GY + 1, z, B.STAIRS_STONE + 1);
  }
  for (let y = GY + 1; y <= BP + 5; y++) MZ.put(28, y, 36, B.PILLAR);
  MZ.put(28, BP + 6, 36, B.LANTERN);
  // North gate ramp (z 12..13, climbing toward +z into the fort).
  for (let x = 13; x <= 16; x++) {
    MZ.put(x, GY + 1, 13, B.STONE); MZ.put(x, GY + 2, 13, B.STAIRS_STONE + 2);
    MZ.put(x, GY + 1, 12, B.STAIRS_STONE + 2);
  }
  for (const x of [12, 17]) { for (let y = GY + 1; y <= BP + 4; y++) MZ.put(x, y, 13, B.PILLAR); MZ.put(x, BP + 5, 13, B.LANTERN); }
  // Banners on the outside of the front wall.
  for (const z of [26, 32]) { MZ.put(28, BP + 4, z, B.YELLOW_TRIM); for (let k = 1; k <= 4; k++) MZ.put(28, BP + 4 - k, z, B.FLUFF + T); }

  // Corner tower over the rampart (x 22..27, z 14..19).
  for (let x = 22; x <= 27; x++) for (let z = 14; z <= 19; z++) {
    const edge = x === 22 || x === 27 || z === 14 || z === 19;
    for (let y = BP + 1; y <= BP + 4; y++) MZ.put(x, y, z, B.BRICKS);
    for (let y = BP + 5; y <= BP + 8; y++) MZ.put(x, y, z, edge ? (y === BP + 8 ? B.FLUFF + T : B.BRICKS) : B.AIR);
    MZ.put(x, BP + 9, z, edge ? B.WHITE_BRICKS : B.PLANKS_DARK);
    if (edge && (x + z) % 2 === 0) MZ.put(x, BP + 10, z, B.CLAY + T);
  }
  for (const x of [24, 25]) for (let y = BP + 5; y <= BP + 6; y++) MZ.put(x, y, 19, B.AIR);       // door from the walk
  ladder(MZ, 23, 15, BP + 5, BP + 9, 'e');
  for (const z of [16, 17]) MZ.put(27, BP + 6, z, B.IRON_BARS);
  for (const x of [24, 25]) MZ.put(x, BP + 6, 14, B.IRON_BARS);
  MZ.put(26, BP + 8, 18, B.LANTERN_HANG);

  // Spawn hall (x 3..12, z 14..24), door to the courtyard and the side.
  for (let x = 3; x <= 12; x++) for (let z = 14; z <= 24; z++) {
    const edge = x === 3 || x === 12 || z === 14 || z === 24;
    for (let y = BP + 1; y <= BP + 4; y++) if (edge) MZ.put(x, y, z, y === BP + 4 ? B.CLAY + T : B.WHITE_BRICKS);
    MZ.put(x, BP + 5, z, edge ? B.POLISHED : B.STONE_TILES);
    if (!edge) MZ.put(x, BP, z, (x + z) % 2 ? B.FLUFF + T : B.POLISHED);
  }
  for (let x = 6; x <= 8; x++) for (let y = BP + 1; y <= BP + 3; y++) MZ.put(x, y, 24, B.AIR);
  for (let z = 18; z <= 20; z++) for (let y = BP + 1; y <= BP + 3; y++) MZ.put(12, y, z, B.AIR);
  for (const z of [16, 22]) MZ.put(12, BP + 2, z, B.PANE);
  MZ.put(7, BP + 4, 19, B.LANTERN_HANG);
  MZ.put(4, BP + 1, 15, B.BARREL); MZ.put(4, BP + 1, 23, B.SHELF); MZ.put(11, BP + 1, 15, B.CRATE_SMALL);

  // Flag dais: slabs on a team ring, lit pillars, an emblem wall behind.
  for (let x = 10; x <= 15; x++) for (let z = 37; z <= 39; z++) {
    const ring = x === 10 || x === 15 || z === 37;
    MZ.put(x, BP, z, ring ? B.FLUFF + T : B.POLISHED);
    if (!ring) MZ.put(x, BP + 1, z, B.SLAB_STONE);
  }
  for (const [x, z] of [[9, 35], [17, 35]]) { for (let y = BP + 1; y <= BP + 3; y++) MZ.put(x, y, z, B.PILLAR); MZ.put(x, BP + 4, z, B.LANTERN); }
  const crest = ['WWTTTT', 'WTTTTY', 'WTTTYY', 'WTTYYT', 'WWTYTT', 'WWWTTT', 'WWWWTT'];
  for (let z = 33; z <= 39; z++) for (let y = BP + 1; y <= BP + 9; y++) MZ.put(4, y, z, B.WHITE_BRICKS);
  crest.forEach((row, i) => { for (let k = 0; k < 6; k++) { const c = row[k]; MZ.put(5, BP + 8 - i, 34 + k, c === 'T' ? B.FLUFF + T : c === 'Y' ? B.YELLOW_TRIM : B.AIR); } });
  for (let z = 33; z <= 39; z++) MZ.put(4, BP + 10, z, z % 2 ? B.CLAY + T : B.WHITE_BRICKS);
  MZ.put(5, BP + 1, 33, B.HEDGE); MZ.put(6, BP + 1, 33, B.HEDGE);

  // Courtyard cover and dressing.
  for (const z of [33, 34]) { MZ.put(19, BP + 1, z, B.HAY); MZ.put(19, BP + 2, z, B.SLAB_STONE); }
  for (const z of [21, 22]) { MZ.put(19, BP + 1, z, B.HAY); MZ.put(19, BP + 2, z, B.SLAB_STONE); }
  for (const [x, z] of [[13, 27], [14, 27], [13, 28]]) MZ.put(x, BP + 1, z, B.HEDGE);
  MZ.put(25, BP + 1, 27, B.CRATE); MZ.put(25, BP + 1, 28, B.BARREL); MZ.put(24, BP + 1, 27, B.CRATE_SMALL); MZ.put(25, BP + 2, 27, B.CRATE_SMALL);
  MZ.put(4, BP + 1, 27, B.BARREL); MZ.put(4, BP + 1, 28, B.CRATE); MZ.put(5, BP + 1, 27, B.CRATE_SMALL);
  lampPost(MZ, 21, BP + 1, 26, 'w', 3);

  // Cover just outside the gate.
  for (const z of [33, 34]) for (let y = GY + 1; y <= GY + 2; y++) M.put(32, y, z, y === GY + 2 && z === 34 ? B.SLAB_STONE : B.COBBLE);
  for (const z of [45, 46]) for (let y = GY + 1; y <= GY + 2; y++) M.put(32, y, z, y === GY + 2 && z === 45 ? B.SLAB_STONE : B.COBBLE);
  void r;
}

function sandbags(M, x0, z0, x1, z1, y = GY + 1) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { M.put(x, y, z, B.HAY); M.put(x, y + 1, z, B.SLAB_STONE); }
}

function rock(M, r, x, z, y) {
  for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 1; dz++) {
    M.put(x + dx, y + 1, z + dz, (dx + dz) % 2 ? B.COBBLE : B.STONE);
    if (r() < 0.55) M.put(x + dx, y + 2, z + dz, B.STONE);
  }
}

function field(M, r, gh) {
  // ---- Centre road: broken walls, crates, sandbags, lamps.
  for (const [z0, z1] of [[35, 37], [42, 44]]) for (let z = z0; z <= z1; z++) { M.put(37, GY + 1, z, B.BRICKS_MOSSY); if (z !== z1) M.put(37, GY + 2, z, B.SLAB_STONE); }
  for (const z of [37, 42]) { M.put(44, GY + 1, z, B.CRATE); M.put(45, GY + 1, z, B.BARREL); }
  M.put(44, GY + 2, 37, B.CRATE_SMALL); M.put(44, GY + 2, 42, B.CRATE_SMALL);
  sandbags(M, 50, 35, 50, 36); sandbags(M, 50, 43, 50, 44);
  for (const [x, z] of [[33, 35], [41, 44], [52, 35]]) lampPost(M, x, GY + 1, z, z < 40 ? 's' : 'n', 3);

  // ---- North of the road: the outpost (flat roof, ladder up).
  building(M, r, {
    x0: 38, z0: 21, x1: 46, z1: 29, y: GY, floors: 1, fh: 5, wall: B.PLANKS, trim: B.LOG_DARK, floor: B.PLANKS_DARK,
    roof: 'flat', roofMat: B.PLANKS_DARK, parapet: B.LOG_DARK, rail: B.FENCE, doors: [[42, 29], [42, 21], [38, 25], [46, 25]], window: B.PANE, ladderRoof: true,
    furnish: (w, room) => { w.put(room.x0, room.y + 1, room.z0 + 1, B.BARREL); w.put(room.x0, room.y + 1, room.z1, B.CRATE); w.put(room.x0 + 1, room.y + 1, room.z1, B.CRATE_SMALL); },
  });
  for (const [x, z] of [[31, 19], [50, 16], [33, 28], [53, 27], [48, 31]]) rock(M, r, x, z, gh(x, z));
  for (const [x, z] of [[29, 24], [53, 21], [34, 16], [36, 31]]) tree(M, x, gh(x, z) + 1, z, r, r() < 0.3 ? { log: B.LOG, leaf: B.LEAF_AUTUMN, h: 5 } : { log: B.OAK_LOG, leaf: B.OAK_LEAF, h: 5 });
  for (const [x, z, k] of [[48, 22, 3], [31, 27, 2], [54, 31, 2]]) for (let i = 0; i < k; i++) { const y = gh(x + i, z); if (!M.get(x + i, y + 1, z)) M.put(x + i, y + 1, z, B.HEDGE); }

  // ---- North ridge: ramps, trees, hedges along the edge.
  flight(M, 30, GY + 1, 5, 'e', 4, B.STAIRS_STONE, B.STONE, GY + 1, 4);
  flight(M, 43, GY + 1, 16, 'n', 4, B.STAIRS_STONE, B.STONE, GY + 1, 3, 'e');
  for (const [x, z] of [[37, 4], [42, 11], [50, 4], [54, 11], [46, 11]]) tree(M, x, GY + 5, z, r, { log: B.OAK_LOG, leaf: B.OAK_LEAF, h: 4 + Math.floor(r() * 2) });
  for (const x of [36, 37, 40, 49, 50, 53]) M.put(x, GY + 5, 12, B.HEDGE);
  rock(M, r, 46, 3, GY + 4);
  sandbags(M, 52, 6, 52, 6, GY + 5); sandbags(M, 39, 8, 39, 8, GY + 5);

  // ---- South gully: stairs in, retaining walls, ruined arches, a tunnel.
  for (let z = GULLY.z0; z <= GULLY.z1; z++) {
    M.put(32, GY, z, B.AIR); M.put(32, GY - 1, z, B.STAIRS_STONE + 1); M.put(32, GY - 2, z, B.STONE);
    M.put(31, GY, z, B.STAIRS_STONE + 1);
  }
  for (let x = 44; x <= 46; x++) { M.put(x, GY - 1, 67, B.STAIRS_STONE + 3); M.put(x, GY, 66, B.STAIRS_STONE + 3); M.put(x, GY + 1, 66, B.AIR); }
  for (let x = GULLY.x0; x <= 55; x++) for (const z of [66, 76]) {
    if (z === 66 && x >= 44 && x <= 46) continue;
    for (let y = GY - 1; y <= GY; y++) M.put(x, y, z, (x + y) % 3 ? B.BRICKS_MOSSY : B.COBBLE);
  }
  for (let x = 39; x <= 41; x++) for (let z = 66; z <= 76; z++) M.put(x, GY + 1, z, B.SLAB_STONE);       // tunnel roof
  for (const x of [39, 41]) for (const z of [66, 76]) M.put(x, GY + 1, z, B.BRICKS_MOSSY);
  for (const x of [35, 51]) {
    for (const z of [67, 75]) for (let y = GY - 1; y <= GY + 2; y++) M.put(x, y, z, B.BRICKS_MOSSY);
    for (let z = 67; z <= 75; z++) if (z % 3 !== 1) M.put(x, GY + 2, z, B.BRICKS_MOSSY);
  }
  for (const [x, z] of [[37, 69], [47, 74], [53, 68], [43, 72]]) M.put(x, GY - 1, z, (x + z) % 2 ? B.COBBLE : B.CRATE);
  M.put(47, GY, 74, B.SLAB_STONE);
  for (const [x, z] of [[33, 60], [34, 60], [33, 61], [24, 66], [25, 66]]) M.put(x, gh(x, z) + 1, z, (x + z) % 2 ? B.HAY : B.CRATE);

  // ---- South of the road: ruined watchtower (two floors, open top).
  const Tw = { x0: 42, z0: 52, x1: 46, z1: 56 };
  for (let x = Tw.x0; x <= Tw.x1; x++) for (let z = Tw.z0; z <= Tw.z1; z++) {
    const edge = x === Tw.x0 || x === Tw.x1 || z === Tw.z0 || z === Tw.z1;
    M.put(x, GY, z, B.STONE_TILES);
    for (let y = GY + 1; y <= GY + 10; y++) M.put(x, y, z, edge ? (y > GY + 8 && (x + z + y) % 3 === 0 ? B.AIR : y === GY + 5 || y === GY + 10 ? B.POLISHED : B.BRICKS_MOSSY) : B.AIR);
    if (!edge) { M.put(x, GY + 5, z, B.PLANKS_DARK); M.put(x, GY + 10, z, B.PLANKS_DARK); }
  }
  for (const z of [Tw.z0, Tw.z1]) for (let y = GY + 1; y <= GY + 2; y++) M.put(44, y, z, B.AIR);
  ladder(M, Tw.x1 - 1, Tw.z0 + 1, GY + 1, GY + 10, 'w');
  for (const [x, z] of [[42, 54], [46, 54], [44, 52], [44, 56]]) { M.put(x, GY + 7, z, B.AIR); M.put(x, GY + 3, z, B.IRON_BARS); }
  for (let x = Tw.x0; x <= Tw.x1; x++) for (let z = Tw.z0; z <= Tw.z1; z++) if ((x === Tw.x0 || x === Tw.x1 || z === Tw.z0 || z === Tw.z1) && (x + z) % 2 === 0) M.put(x, GY + 11, z, B.BRICKS_MOSSY);
  for (const [x, z] of [[30, 54], [37, 63], [52, 60], [29, 49]]) tree(M, x, gh(x, z) + 1, z, r, r() < 0.4 ? { log: B.LOG, leaf: B.LEAF_AUTUMN, h: 5 } : { h: 5 });
  for (const [x, z] of [[38, 50], [50, 50], [35, 57], [53, 55]]) rock(M, r, x, z, gh(x, z));
  sandbags(M, 40, 59, 41, 59, gh(40, 59) + 1);

  // ---- Banks: grass tufts, ferns.
  for (let k = 0; k < 160; k++) {
    const x = 20 + Math.floor(r() * 36), z = 3 + Math.floor(r() * 74);
    const y = gh(x, z);
    if ((z >= 35 && z <= 44 && x > 27) || M.get(x, y, z) !== B.TURF || M.get(x, y + 1, z)) continue;
    const roll = r();
    M.put(x, y + 1, z, roll < 0.45 ? B.TALL_GRASS : roll < 0.6 ? B.FERN : roll < 0.8 ? B.FLOWER_RED : B.FLOWER_YELLOW);
  }
}
