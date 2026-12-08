// COPPERFALL CANYON (War): a mirrored battle map. Walled bases with a keep
// and sniper towers, a forest lane with a watchtower, a road lane with an
// outpost house, a trench lane with a bunker, and a canyon in the middle
// crossed by three bridges (the centre one has a gatehouse you can climb).
import { B } from '../../../engine/world/blocks.js';
import { noise2, tree } from '../../../game/worldgen.js';
import { mirrorX, finishWar } from '../arena.js';
import { dressArena } from '../dress.js';

const W = 128, D = 80;
const GY = 12;                 // ground block (stand at GY + 1)
const BP = GY + 3;             // base plateau block (stand at BP + 1)
const RED = 0;
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const mx = (x) => W - 1 - x;
const mpx = (x) => W - x;

export default { id: 'canyon', name: 'Copperfall Canyon', sky: 'day', fog: [70, 210], build: generate };

const STAIR = { '+x': 0, '-x': 1, '+z': 2, '-z': 3 };
const LADDER = { '+x': 0, '-x': 1, '+z': 2, '-z': 3 };   // front points this way (wall behind)

function hillAt(x, z) { const d = Math.hypot(x - 48, z - 51); return Math.max(0, 4.4 - d * 0.7); }

function groundHeight(x, z, n) {
  const e = Math.min(x, z, D - 1 - z);
  if (e <= 2) return GY + 9 - e * 1.4 + Math.round(n(x * 3, z * 3, 2, 0.08) * 3);
  if (x >= 3 && x <= 20 && z >= 8 && z <= 71) return BP;
  if (x <= 20) return GY + 2 + Math.round(n(x, z, 2, 0.1) * 2);
  if (x >= 56) return GY;
  let h = GY + Math.round(n(x, z, 3, 0.06) * 2.6 + 0.3);
  const road = (z >= 35 && z <= 44) || x <= 25 || x >= 51 || Math.abs(z - northZ(x)) <= 2 || (z >= 57 && z <= 62 && x <= 30);
  if (road) h = GY;
  if (z >= 4 && z <= 26 && !road) h = Math.max(GY, h);   // forest floor
  h = Math.max(h, GY + Math.round(hillAt(x, z)));
  return Math.max(GY - 1, Math.min(GY + 4, h));
}
const northZ = (x) => (x < 44 ? 19.5 - (x - 24) * 0.1 : 17.5 - (x - 44) * 0.32);

function generate(w, r, { seed } = {}) {
  const M = mirrorX(w);
  const n = noise2(((seed ?? 7) ^ 0x5eed) >>> 0);
  const ground = new Int16Array(W * D);
  const setG = (x, z, h) => { ground[z * W + x] = h; ground[z * W + mx(x)] = h; };

  // 1. Terrain, the red half (mirrored as it is written).
  for (let z = 0; z < D; z++) for (let x = 0; x < 64; x++) {
    const h = groundHeight(x, z, n);
    setG(x, z, h);
    M.put(x, 0, z, B.BEDROCK);
    const e = Math.min(x, z, D - 1 - z);
    for (let y = 1; y <= h; y++) {
      let id = y === h ? B.TURF : y > h - 3 ? B.LOAM : B.STONE;
      if (e <= 2 && y > GY && y < h) id = (y + z + x) % 5 === 0 ? B.COBBLE : B.STONE;
      M.put(x, y, z, id);
    }
  }
  // Roads and paths.
  for (let x = 21; x <= 55; x++) {
    for (let z = 36; z <= 43; z++) M.put(x, GY, z, z === 36 || z === 43 ? B.GRAVEL : (x * 7 + z * 3) % 11 === 0 ? B.COBBLE : B.PATH);
    const zc = Math.round(northZ(x));
    for (let z = zc - 1; z <= zc + 1; z++) M.put(x, GY, z, B.PATH);
  }
  for (let x = 21; x <= 30; x++) for (let z = 58; z <= 61; z++) M.put(x, GY, z, B.PATH);

  // 2. The canyon (x 56..63 on the red side).
  for (let z = 3; z < D - 3; z++) {
    for (let x = 56; x <= 63; x++) {
      for (let y = GY - 5; y <= GY + 6; y++) M.put(x, y, z, B.AIR);
      M.put(x, GY - 6, z, (x + z) % 4 === 0 ? B.GRAVEL : B.SAND);
      if (x <= 57) { M.put(x, GY - 5, z, B.SAND); M.put(x, GY - 4, z, (x * 3 + z) % 5 === 0 ? B.GRAVEL : B.SAND); }
      else { M.put(x, GY - 5, z, B.WATER); M.put(x, GY - 4, z, B.WATER); }
      setG(x, z, x <= 57 ? GY - 4 : GY - 6);
    }
    // Banded canyon wall.
    for (let y = GY - 5; y <= GY; y++) M.put(55, y, z, y === GY - 1 ? B.TERRACOTTA : y === GY - 3 ? B.SANDSTONE : y === GY ? B.TURF : B.STONE);
  }
  // Ladders out of the canyon.
  for (const z of [9, 22, 30, 49, 57, 71]) for (let y = GY - 3; y <= GY; y++) M.put(56, y, z, B.LADDER + LADDER['+x']);
  // Rocks on the banks.
  for (const [x, z] of [[57, 6], [56, 26], [57, 53], [56, 74]]) { M.put(x, GY - 3, z, B.COBBLE); M.put(x, GY - 3, z + 1, B.STONE); }

  // 3. Bridges.
  // North: rope-and-plank bridge.
  for (let x = 54; x <= 63; x++) {
    for (let z = 13; z <= 15; z++) M.put(x, GY, z, B.PLANKS);
    if (x >= 55) { M.put(x, GY + 1, 12, B.FENCE); M.put(x, GY + 1, 16, B.FENCE); }
  }
  for (const x of [56, 60]) for (const z of [12, 16]) for (let y = GY - 6; y <= GY; y++) M.put(x, y, z, B.LOG_DARK);
  // Centre: stone bridge with a gatehouse.
  for (let x = 54; x <= 63; x++) for (let z = 34; z <= 45; z++) {
    const gate = x >= 60;
    if (!gate && (z < 35 || z > 44)) continue;
    M.put(x, GY, z, z === 35 || z === 44 || z === 34 || z === 45 ? B.POLISHED : (x + z) % 2 ? B.BRICKS : B.STONE_TILES);
  }
  for (let x = 55; x <= 59; x++) for (const z of [35, 44]) { M.put(x, GY + 1, z, B.BRICKS); M.put(x, GY + 2, z, B.SLAB_STONE); }
  for (let z = 35; z <= 44; z++) for (let y = GY - 6; y <= GY - 1; y++) { M.put(56, y, z, B.BRICKS); M.put(57, y, z, (z === 35 || z === 44) ? B.PILLAR : B.BRICKS); }
  for (let x = 60; x <= 63; x++) for (const z of [34, 45]) for (let y = GY + 1; y <= GY + 5; y++) {
    const win = y === GY + 3 && (x === 61 || x === 62);
    M.put(x, y, z, x === 60 ? B.PILLAR : win ? B.IRON_BARS : y === GY + 5 ? B.WHITE_BRICKS : B.BRICKS);
  }
  for (let x = 60; x <= 63; x++) for (let z = 34; z <= 45; z++) M.put(x, GY + 6, z, z === 34 || z === 45 || x === 60 ? B.POLISHED : B.STONE_TILES);
  for (let z = 34; z <= 45; z++) if (z % 2 === 0) M.put(60, GY + 7, z, B.BRICKS);
  for (let x = 61; x <= 63; x++) if (x % 2 === 1) { M.put(x, GY + 7, 34, B.BRICKS); M.put(x, GY + 7, 45, B.BRICKS); }
  for (let y = GY + 1; y <= GY + 6; y++) { M.put(61, y, 35, B.LADDER + LADDER['+z']); M.put(61, y, 44, B.LADDER + LADDER['-z']); }
  for (const z of [37, 38, 41, 42]) { M.put(62, GY + 1, z, B.BRICKS); M.put(62, GY + 2, z, B.SLAB_STONE); }
  M.put(63, GY + 5, 39, B.LANTERN_HANG); M.put(63, GY + 5, 40, B.LANTERN_HANG);
  // South: broken plank bridge (a two-block gap in the middle to jump).
  for (let x = 54; x <= 62; x++) {
    for (let z = 64; z <= 66; z++) M.put(x, GY, z, B.PLANKS_DARK);
    if (x >= 55 && x <= 61) { M.put(x, GY + 1, 63, B.FENCE); M.put(x, GY + 1, 67, B.FENCE); }
  }
  for (const z of [63, 67]) for (let y = GY - 6; y <= GY; y++) M.put(57, y, z, B.LOG_DARK);
  M.put(62, GY - 1, 65, B.PLANKS_DARK);   // a dangling plank

  // 4. Bases (red at the west end).
  base(M, r);

  // 5. The field: lanes, buildings and cover.
  field(M, r, ground);

  // Trees on the boundary ridge.
  for (let z = 6; z < D - 6; z += 7) { const h = Math.round(ground[z * W + 1]); tree(M, 1, h + 1, z, r, { log: B.OAK_LOG, leaf: B.OAK_LEAF, h: 4 }); }
  for (let x = 8; x < 60; x += 9) {
    tree(M, x, ground[1 * W + x] + 1, 1, r, { h: 4 });
    tree(M, x + 4, ground[(D - 2) * W + x + 4] + 1, D - 2, r, { log: B.LOG, leaf: B.LEAF_AUTUMN, h: 4 });
  }

  // Lanes from the red gate to the centre (mirrored for blue).
  const lanes = {
    north: [[25, 19.5], [34, 18.5], [44, 17.5], [52, 14.5], [58, 14.5]],
    center: [[25, 39.5], [34, 39.5], [45, 39.5], [53, 39.5], [59, 39.5]],
    south: [[25, 59.5], [34, 60], [43.5, 61.5], [51, 65.5], [57, 65.5]],
  };
  const spawns = [[7.5, 37.5], [9.5, 37.5], [11.5, 37.5], [7.5, 42.5], [9.5, 42.5], [11.5, 42.5], [9.5, 40]].map(([x, z]) => [x, BP + 1, z]);
  const ffa = [[26.5, GY + 1, 10.5], [33.5, GY + 1, 29.5], [44.5, GY + 1, 40.5], [24.5, GY + 1, 50.5], [37.5, GY - 1, 67.5], [50.5, GY + 1, 71.5]];
  return dressArena(w, r, finishWar(w, {
    spawns, ffa, lanes,
    perches: [[18.5, BP + 11, 11.5], [18.5, BP + 11, 68.5], [9.5, BP + 7, 40.5], [39.5, GY + 7, 8.5], [48.5, ground[51 * W + 48] + 1, 50.5], [34.5, GY + 9, 29.5]],
    base: { x0: 0, x1: 21, z0: 7.5, z1: 72.5, y: BP + 0.5 },
    gy: GY, top: GY + 8, lobby: { x: 64, y: GY + 1, z: 39.5, yaw: 0 },
  }), { theme: 'medieval', landmark: { floors: 2 }, bridges: 2, stairs: 1, pieces: { watch: 2, lookout: 1, yard: 2, parking: 1 } });
}

// Walled base with keep, sniper towers, gates with stair ramps.
function base(M, r) {
  for (let z = 8; z <= 71; z++) for (let x = 3; x <= 20; x++) {
    for (let y = GY + 1; y < BP; y++) M.put(x, y, z, B.STONE);
    const edge = x === 3 || x === 20 || z === 8 || z === 71;
    M.put(x, BP, z, edge ? B.POLISHED : (x % 6 === 0 || z % 6 === 0) ? B.POLISHED : B.STONE_TILES);
  }
  for (let z = 8; z <= 71; z++) for (let y = GY + 1; y <= BP; y++) M.put(20, y, z, B.BRICKS);
  const gates = [[18, 21], [37, 42], [58, 61]];
  const inGate = (z) => gates.some(([a, b]) => z >= a && z <= b);
  // Perimeter wall with crenellations.
  const wallAt = (x, z) => {
    M.put(x, BP + 1, z, B.BRICKS); M.put(x, BP + 2, z, B.BRICKS);
    if ((x + z) % 2 === 0) M.put(x, BP + 3, z, B.BRICKS);
  };
  for (let z = 8; z <= 71; z++) { if (!inGate(z)) wallAt(20, z); wallAt(3, z); }
  for (let x = 3; x <= 20; x++) { wallAt(x, 8); wallAt(x, 71); }
  // Gate posts and stair ramps down to the field.
  for (const [a, b] of gates) {
    for (const z of [a - 1, b + 1]) { for (let y = BP + 1; y <= BP + 4; y++) M.put(20, y, z, B.PILLAR); M.put(20, BP + 5, z, B.LANTERN); }
    for (let z = a; z <= b; z++) {
      for (let y = GY + 1; y <= GY + 2; y++) M.put(21, y, z, B.STONE);
      M.put(21, GY + 3, z, B.STAIRS_STONE + STAIR['-x']);
      M.put(22, GY + 1, z, B.STONE);
      M.put(22, GY + 2, z, B.STAIRS_STONE + STAIR['-x']);
      M.put(23, GY + 1, z, B.STAIRS_STONE + STAIR['-x']);
    }
  }
  // The keep (spawn hall): x 5..13, z 34..45.
  const K = { x0: 5, x1: 13, z0: 34, z1: 45 };
  for (let x = K.x0; x <= K.x1; x++) for (let z = K.z0; z <= K.z1; z++) {
    const edge = x === K.x0 || x === K.x1 || z === K.z0 || z === K.z1;
    for (let y = BP + 1; y <= BP + 5; y++) M.put(x, y, z, edge ? (y === BP + 1 ? B.BRICKS : y === BP + 5 ? B.CLAY + RED : B.WHITE_BRICKS) : B.AIR);
    M.put(x, BP + 6, z, edge ? B.POLISHED : B.STONE_TILES);
    if (edge && (x + z) % 2 === 0) M.put(x, BP + 7, z, B.WHITE_BRICKS);
  }
  for (const [x, z] of [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]]) for (let y = BP + 1; y <= BP + 7; y++) M.put(x, y, z, B.BRICKS);
  for (let z = 38; z <= 41; z++) for (let y = BP + 1; y <= BP + 3; y++) M.put(K.x1, y, z, B.AIR);           // front door
  for (const z of [K.z0, K.z1]) for (const x of [8, 9]) for (let y = BP + 1; y <= BP + 2; y++) M.put(x, y, z, B.AIR); // side doors
  for (const z of [35, 36, 43, 44]) M.put(K.x1, BP + 3, z, B.PANE);
  for (const z of [39, 40]) M.put(K.x0, BP + 3, z, B.PANE);
  for (const z of [38, 39, 40, 41]) M.put(K.x1, BP + 4, z, B.FLUFF + RED);
  M.put(K.x1, BP + 5, 39, B.FLUFF + RED); M.put(K.x1, BP + 5, 40, B.FLUFF + RED);
  for (let x = 7; x <= 11; x++) for (let z = 37; z <= 42; z++) if (x === 7 || x === 11 || z === 37 || z === 42) M.put(x, BP, z, B.FLUFF + RED);
  for (let y = BP + 1; y <= BP + 6; y++) M.put(6, y, 44, B.LADDER + LADDER['+x']);
  M.put(9, BP + 5, 39, B.LANTERN_HANG); M.put(9, BP + 5, 40, B.LANTERN_HANG);
  M.put(6, BP + 1, 35, B.BARREL); M.put(7, BP + 1, 35, B.CRATE); M.put(6, BP + 2, 35, B.CRATE_SMALL);
  M.put(12, BP + 1, 44, B.TABLE); M.put(12, BP + 1, 43, B.CHAIR + STAIR['+z']); M.put(11, BP + 1, 44, B.CHAIR + STAIR['+x']);
  M.put(6, BP + 1, 39, B.SHELF); M.put(6, BP + 1, 40, B.SHELF);
  // Corner sniper towers.
  for (const [z0] of [[9], [66]]) {
    const x0 = 16, x1 = 20, z1 = z0 + 4, zc = z0 + 2;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      for (let y = BP + 1; y <= BP + 10; y++) M.put(x, y, z, edge ? (y >= BP + 9 ? B.WHITE_BRICKS : B.BRICKS) : B.AIR);
      M.put(x, BP + 10, z, edge ? B.WHITE_BRICKS : B.PLANKS_DARK);
      if (edge && (x + z) % 2 === 0) M.put(x, BP + 11, z, B.BRICKS);
    }
    for (let y = BP + 1; y <= BP + 2; y++) M.put(x0, y, zc, B.AIR);
    for (let y = BP + 1; y <= BP + 10; y++) M.put(x1 - 1, y, zc, B.LADDER + LADDER['-x']);
    for (const y of [BP + 5, BP + 8]) { M.put(x1, y, zc, B.IRON_BARS); M.put(x0 + 2, y, z0 === 9 ? z0 : z1, B.IRON_BARS); }
    M.put(x0, BP + 11, z0, B.LANTERN); M.put(x0, BP + 11, z1, B.LANTERN);
  }
  // Flags, supply crates, lamps, defensive sandbags.
  for (const zf of [24, 55]) {
    for (let y = BP + 1; y <= BP + 10; y++) M.put(11, y, zf, B.LOG_DARK);
    for (let x = 12; x <= 14; x++) for (let y = BP + 8; y <= BP + 10; y++) M.put(x, y, zf, (x === 14 && y === BP + 8) ? B.AIR : B.FLUFF + RED);
  }
  for (const [x, z] of [[16, 29], [17, 29], [16, 30], [16, 50], [17, 50], [16, 49]]) M.put(x, BP + 1, z, (x + z) % 3 ? B.CRATE : B.BARREL);
  M.put(16, BP + 2, 29, B.CRATE_SMALL); M.put(16, BP + 2, 50, B.CRATE_SMALL);
  for (const [x, z] of [[15, 27], [15, 52], [7, 20], [7, 59], [15, 36], [15, 43]]) { M.put(x, BP + 1, z, B.FENCE); M.put(x, BP + 2, z, B.FENCE); M.put(x, BP + 3, z, B.LANTERN); }
  for (const z of [34, 35, 44, 45]) { M.put(18, BP + 1, z, B.HAY); M.put(18, BP + 2, z, B.SLAB_STONE); }
  for (let x = 5; x <= 18; x += 3) { M.put(x, BP + 1, 9, B.HEDGE); M.put(x, BP + 1, 70, B.HEDGE); }
}

// Sandbags: hay with a slab on top (1.5 blocks: hides your body, not your head).
function sandbags(M, x0, z0, x1, z1, y = GY + 1) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { M.put(x, y, z, B.HAY); M.put(x, y + 1, z, B.SLAB_STONE); }
}

function field(M, r, ground) {
  const gh = (x, z) => ground[z * W + x];
  // ---- Centre lane: outpost house north of the road.
  const O = { x0: 30, x1: 37, z0: 26, z1: 32 };
  for (let x = O.x0; x <= O.x1; x++) for (let z = O.z0; z <= O.z1; z++) {
    for (let y = GY - 1; y <= GY; y++) M.put(x, y, z, y === GY ? B.PLANKS : B.STONE);
    const edge = x === O.x0 || x === O.x1 || z === O.z0 || z === O.z1;
    const corner = (x === O.x0 || x === O.x1) && (z === O.z0 || z === O.z1);
    for (let y = GY + 1; y <= GY + 8; y++) {
      let id = B.AIR;
      if (edge) id = corner ? B.LOG_DARK : y === GY + 4 ? B.LOG_DARK : B.PLANKS_DARK;
      if (y === GY + 4 && !edge) id = B.PLANKS;
      if (y === GY + 8) id = edge ? B.LOG_DARK : B.PLANKS;
      M.put(x, y, z, id);
    }
    if (edge && (x + z) % 2 === 0) M.put(x, GY + 9, z, B.PLANKS_DARK);
  }
  for (const x of [33, 34]) for (let y = GY + 1; y <= GY + 2; y++) M.put(x, y, O.z1, B.AIR);         // front door
  for (let y = GY + 1; y <= GY + 2; y++) M.put(33, y, O.z0, B.AIR);                                     // back door
  for (const x of [31, 36]) { M.put(x, GY + 2, O.z0, B.PANE); M.put(x, GY + 2, O.z1, B.PANE); }
  for (const z of [28, 30]) { M.put(O.x0, GY + 2, z, B.PANE); M.put(O.x1, GY + 2, z, B.PANE); }
  for (const x of [31, 32, 35, 36]) { M.put(x, GY + 6, O.z0, B.AIR); M.put(x, GY + 6, O.z1, B.AIR); }    // open firing windows
  for (const z of [28, 29, 30]) { M.put(O.x0, GY + 6, z, B.AIR); M.put(O.x1, GY + 6, z, B.AIR); }
  for (let y = GY + 1; y <= GY + 4; y++) M.put(31, y, 27, B.LADDER + LADDER['+z']);
  for (let y = GY + 5; y <= GY + 8; y++) M.put(36, y, 27, B.LADDER + LADDER['+z']);
  M.put(35, GY + 1, 31, B.TABLE); M.put(36, GY + 1, 31, B.CHAIR + STAIR['-x']); M.put(36, GY + 1, 29, B.BARREL);
  M.put(34, GY + 7, 29, B.LANTERN_HANG); M.put(32, GY + 5, 31, B.CRATE);
  // Road cover: sandbags, a crater, a wrecked cart, lamp posts, bridgehead walls.
  sandbags(M, 27, 33, 27, 34); sandbags(M, 27, 45, 27, 46);
  sandbags(M, 40, 38, 40, 39); sandbags(M, 46, 41, 46, 42); sandbags(M, 35, 42, 36, 42);
  for (let x = 41; x <= 44; x++) for (let z = 46; z <= 49; z++) { M.put(x, GY, z, (x + z) % 3 ? B.GRAVEL : B.COBBLE); M.put(x, GY + 1, z, B.AIR); }
  M.put(41, GY + 1, 46, B.COBBLE); M.put(44, GY + 1, 49, B.CRATE_SMALL); M.put(42, GY + 1, 49, B.SLAB_STONE);
  for (let x = 46; x <= 48; x++) M.put(x, GY + 1, 34, B.PLANKS_DARK);
  M.put(47, GY + 2, 34, B.BARREL); M.put(46, GY + 1, 33, B.LOG_DARK); M.put(48, GY + 1, 33, B.LOG_DARK);
  for (const [x, z] of [[30, 35], [42, 44], [50, 35]]) { M.put(x, GY + 1, z, B.FENCE); M.put(x, GY + 2, z, B.FENCE); M.put(x, GY + 3, z, B.LANTERN); }
  for (const z0 of [31, 45]) for (let z = z0; z <= z0 + 3; z++) { M.put(53, GY + 1, z, B.COBBLE); if (z !== z0 + 1) M.put(53, GY + 2, z, B.COBBLE); }
  // ---- North lane: forest with boulders and a watchtower.
  const T = { x0: 38, z0: 7 };
  for (const [dx, dz] of [[0, 0], [3, 0], [0, 3], [3, 3]]) for (let y = GY + 1; y <= GY + 9; y++) M.put(T.x0 + dx, y, T.z0 + dz, B.LOG_DARK);
  for (let dx = 0; dx <= 3; dx++) for (let dz = 0; dz <= 3; dz++) { M.put(T.x0 + dx, GY + 6, T.z0 + dz, B.PLANKS); M.put(T.x0 + dx, GY + 10, T.z0 + dz, B.SLAB_PLANK); }
  for (let dx = 0; dx <= 3; dx++) for (let dz = 0; dz <= 3; dz++) {
    const edge = dx === 0 || dx === 3 || dz === 0 || dz === 3;
    const post = (dx === 0 || dx === 3) && (dz === 0 || dz === 3);
    if (edge && !post && !(dz === 3 && dx === 1)) M.put(T.x0 + dx, GY + 7, T.z0 + dz, B.FENCE);
  }
  for (let y = GY + 1; y <= GY + 5; y++) for (const dx of [1, 2]) M.put(T.x0 + dx, y, T.z0 + 3, B.PLANKS);
  for (let y = GY + 1; y <= GY + 6; y++) M.put(T.x0 + 1, y, T.z0 + 4, B.LADDER + LADDER['+z']);
  M.put(T.x0 + 1, GY + 7, T.z0 + 3, B.AIR);
  const rocks = [[29, 9], [47, 23], [33, 24], [51, 7], [26, 13]];
  for (const [x, z] of rocks) {
    const y = gh(x, z);
    for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 1; dz++) { M.put(x + dx, y + 1, z + dz, (dx + dz) % 2 ? B.COBBLE : B.STONE); if (r() < 0.6) M.put(x + dx, y + 2, z + dz, B.STONE); }
  }
  const trees = [[26, 6], [31, 14], [35, 22], [43, 11], [46, 5], [49, 20], [28, 23], [52, 10], [24, 9], [41, 24], [33, 5]];
  for (const [x, z] of trees) {
    if (Math.abs(z - northZ(x)) < 3) continue;
    tree(M, x, gh(x, z) + 1, z, r, r() < 0.3 ? { log: B.LOG, leaf: B.LEAF_AUTUMN, h: 5 } : { log: B.OAK_LOG, leaf: B.OAK_LEAF, h: 5 + Math.floor(r() * 2) });
  }
  for (let k = 0; k < 18; k++) {
    const x = 22 + Math.floor(r() * 32), z = 4 + Math.floor(r() * 22);
    if (Math.abs(z - northZ(x)) < 3) continue;
    const y = gh(x, z);
    if (!M.get(x, y + 1, z) && M.get(x, y, z) === B.TURF) M.put(x, y + 1, z, r() < 0.4 ? B.HEDGE : r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
  }
  // ---- South lane: trenches facing the enemy and a bunker.
  const trench = (x0, z0, x1, z1) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      for (let y = GY - 1; y <= GY + 4; y++) M.put(x, y, z, B.AIR);
      M.put(x, GY - 2, z, (x + z) % 3 ? B.PLANKS_DARK : B.GRAVEL);
    }
  };
  trench(42, 58, 44, 73);
  trench(30, 66, 41, 68);
  for (let z = 58; z <= 73; z++) { for (const y of [GY - 1, GY]) { if (z < 66 || z > 68) M.put(41, y, z, B.PLANKS_DARK); M.put(45, y, z, z % 5 === 0 ? B.LOG_DARK : B.PLANKS_DARK); } }
  for (let x = 30; x <= 40; x++) for (const y of [GY - 1, GY]) { M.put(x, y, 65, B.PLANKS_DARK); M.put(x, y, 69, B.PLANKS_DARK); }
  for (let z = 58; z <= 73; z++) if (z % 4 !== 1 && z !== 61 && z !== 62) M.put(45, GY + 1, z, B.SLAB_STONE);
  for (let x = 42; x <= 44; x++) {
    M.put(x, GY - 1, 74, B.STAIRS_STONE + STAIR['+z']); M.put(x, GY, 75, B.STAIRS_STONE + STAIR['+z']);
    M.put(x, GY - 1, 57, B.STAIRS_STONE + STAIR['-z']); M.put(x, GY, 56, B.STAIRS_STONE + STAIR['-z']);
    for (const z of [61, 62]) { M.put(x, GY - 1, z, B.PLANKS_DARK); M.put(x, GY - 2, z, B.PLANKS_DARK); M.put(x, GY, z, B.PLANKS); }   // duckboard crossing
  }
  for (let z = 66; z <= 68; z++) { M.put(29, GY - 1, z, B.STAIRS_STONE + STAIR['-x']); M.put(28, GY, z, B.STAIRS_STONE + STAIR['-x']); }
  M.put(42, GY - 1, 59, B.CRATE); M.put(42, GY - 1, 71, B.BARREL); M.put(35, GY - 1, 67, B.CRATE_SMALL);
  // Bunker.
  for (let x = 47; x <= 52; x++) for (let z = 68; z <= 74; z++) {
    const edge = x === 47 || x === 52 || z === 68 || z === 74;
    M.put(x, GY, z, B.DARK_STONE);
    for (let y = GY + 1; y <= GY + 3; y++) M.put(x, y, z, edge ? B.DARK_STONE : B.AIR);
    M.put(x, GY + 4, z, B.DARK_STONE);
  }
  for (const z of [70, 71, 72]) M.put(52, GY + 2, z, B.AIR);
  for (const x of [49, 50]) M.put(x, GY + 2, 68, B.AIR);
  for (const z of [70, 71]) for (let y = GY + 1; y <= GY + 2; y++) M.put(47, y, z, B.AIR);
  sandbags(M, 48, 69, 48, 69, GY + 5); sandbags(M, 51, 73, 51, 73, GY + 5);
  M.put(49, GY + 3, 71, B.LANTERN_HANG);
  // Crates along the south path.
  for (const [x, z] of [[33, 57], [34, 57], [33, 58], [38, 61], [50, 62], [51, 62], [50, 63]]) M.put(x, gh(x, z) + 1, z, (x + z) % 2 ? B.CRATE : B.BARREL);
  M.put(33, gh(33, 57) + 2, 57, B.CRATE_SMALL);
  // ---- Field dressing: worn ground, bushes, fences, a fallen log, flowers by the walls.
  const road = (x, z) => (z >= 35 && z <= 44) || Math.abs(z - northZ(x)) <= 2 || (z >= 57 && z <= 62 && x <= 30);
  for (let k = 0; k < 140; k++) {
    const x = 21 + Math.floor(r() * 34), z = 4 + Math.floor(r() * 72);
    if (road(x, z)) continue;
    const y = gh(x, z);
    if (M.get(x, y, z) === B.TURF && !M.get(x, y + 1, z)) M.put(x, y, z, r() < 0.45 ? B.MOSS : r() < 0.5 ? B.PATH : B.GRAVEL);
  }
  for (const [x, z, n] of [[26, 29, 3], [28, 51, 2], [37, 47, 3], [24, 71, 3], [49, 27, 2], [53, 57, 2], [32, 53, 3], [23, 4, 2], [47, 75, 3]]) {
    for (let i = 0; i < n; i++) { const bx = x + (i % 2), bz = z + Math.floor(i / 2); const y = gh(bx, bz); if (!M.get(bx, y + 1, bz)) M.put(bx, y + 1, bz, B.HEDGE); }
  }
  for (const [x0, x1, z] of [[24, 27, 35], [24, 27, 44], [47, 50, 44]]) for (let x = x0; x <= x1; x++) if (!M.get(x, GY + 1, z)) M.put(x, GY + 1, z, B.FENCE);
  for (let z = 48; z <= 50; z++) { const y = gh(30, z); if (!M.get(30, y + 1, z)) M.put(30, y + 1, z, B.OAK_LOG); }
  for (let z = 4; z <= 75; z++) {
    if ((z >= 16 && z <= 23) || (z >= 35 && z <= 44) || (z >= 56 && z <= 63)) continue;
    if (r() < 0.35 && !M.get(21, GY + 1, z) && M.get(21, GY, z) === B.TURF) M.put(21, GY + 1, z, r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
  }
  // ---- Hill ruin between the centre and south lanes (sniper perch).
  const hy = gh(48, 51);
  for (let z = 48; z <= 53; z++) { const y = gh(51, z); if (z !== 50) { M.put(51, y + 1, z, B.BRICKS_MOSSY); if (z % 2) M.put(51, y + 2, z, B.BRICKS_MOSSY); } }
  for (let y = hy + 1; y <= hy + 3; y++) M.put(47, y, 53, B.PILLAR);
  M.put(46, gh(46, 49) + 1, 49, B.SLAB_STONE);
  for (const [x, z] of [[44, 46], [52, 55]]) { const y = gh(x, z); M.put(x, y + 1, z, B.HEDGE); }
}
