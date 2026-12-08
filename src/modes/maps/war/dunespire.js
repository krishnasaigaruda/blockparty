// DUNESPIRE RUINS (War): a sunset desert of rolling dunes around a buried
// city. Each side holds a sandstone outpost with team canopies and two gate
// towers. In the middle rises the stepped Dunespire pyramid: climb its tiers
// to the shrine on top, or take the cut and tunnel straight through its
// heart. The north has a fallen colonnade avenue and a palm oasis, the road
// passes twin obelisks, and the south sinks into a walled courtyard with a
// dry fountain (stairs down on three sides). A ruined tower watches the flank.
import { B, fill, clear, walls, ladder, flight } from '../kit.js';
import { tree } from '../../../game/worldgen.js';
import { mirrorX, terrain, boundary, rock, sandbags, noise2, finishWar } from '../arena.js';
import { dressArena } from '../dress.js';

const GY = 10;
const FLAT = [[2, 19, 26, 54], [18, 63, 35, 44], [49, 63, 24, 55], [20, 49, 8, 20], [25, 47, 55, 74], [40, 48, 44, 52], [20, 31, 21, 29], [32, 37, 28, 33], [32, 37, 46, 51]];
const flat = (x, z) => FLAT.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);

export default { id: 'dunespire', name: 'Dunespire Ruins', sky: 'sunset', fog: [60, 200], build };

function build(w, r, { seed } = {}) {
  const M = mirrorX(w);
  const n = noise2(((seed ?? 5) ^ 0xd17e) >>> 0);
  const ground = terrain(M, (x, z) => {
    const e = Math.min(x, z, 79 - z);
    if (e <= 1) return GY + 7;
    if (e === 2) return GY + 4;
    if (flat(x, z)) return GY;
    return GY + Math.max(0, Math.min(3, Math.round(n(x, z, 3, 0.05) * 3.4 - 0.5)));
  }, (x, z, h) => [B.SAND, B.SANDSTONE]);
  const gh = (x, z) => ground[z * 128 + x];

  // ---- Red outpost: sandstone walls, canopy over the spawn, gate towers.
  const wallAt = (x, z) => { for (let y = GY + 1; y <= GY + 3; y++) M.put(x, y, z, y === GY + 2 ? B.TERRACOTTA : B.SANDSTONE); if ((x + z) % 2 === 0) M.put(x, GY + 4, z, B.SANDSTONE); };
  fill(M, 4, GY, 28, 17, GY, 51, B.SANDSTONE);
  for (let z = 27; z <= 52; z++) { wallAt(3, z); if (z < 36 || z > 43) wallAt(18, z); }
  for (let x = 3; x <= 18; x++) if (x < 9 || x > 11) { wallAt(x, 27); wallAt(x, 52); }
  for (let x = 6; x <= 12; x++) for (let z = 34; z <= 45; z++) M.put(x, GY + 4, z, (x + z) % 4 === 0 ? B.FLUFF + 3 : B.FLUFF + 0);
  for (const x of [6, 12]) for (const z of [34, 39, 40, 45]) for (let y = GY + 1; y <= GY + 3; y++) M.put(x, y, z, B.FENCE);
  for (const z of [34, 45]) for (let x = 7; x <= 11; x++) M.put(x, GY + 3, z, B.FENCE);
  for (const [z0, lz, face, door] of [[28, 29, 's', 30], [48, 50, 'n', 49]]) {
    walls(M, 14, GY + 1, z0, 17, GY + 8, z0 + 3, B.SANDSTONE);
    clear(M, 15, GY + 1, z0 + 1, 16, GY + 7, z0 + 2);
    fill(M, 15, GY + 8, z0 + 1, 16, GY + 8, z0 + 2, B.PLANKS);
    for (let x = 14; x <= 17; x++) for (let z = z0; z <= z0 + 3; z++) if ((x === 14 || x === 17 || z === z0 || z === z0 + 3) && (x + z) % 2 === 0) M.put(x, GY + 9, z, B.SANDSTONE);
    ladder(M, 15, lz, GY + 1, GY + 8, face);
    M.put(14, GY + 1, door, B.AIR); M.put(14, GY + 2, door, B.AIR);
    M.put(17, GY + 5, z0 + 1, B.IRON_BARS); M.put(17, GY + 5, z0 + 2, B.IRON_BARS);
  }
  for (const [x, z] of [[5, 29], [5, 30], [6, 29], [5, 50], [5, 49], [6, 50]]) M.put(x, GY + 1, z, (x + z) % 2 ? B.CRATE : B.BARREL);
  for (const z of [32, 47]) tree(M, 9, GY + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.OAK_LEAF, h: 6 });

  // ---- Road with twin obelisks.
  for (let x = 19; x <= 49; x++) for (let z = 36; z <= 43; z++) M.put(x, GY, z, z === 36 || z === 43 ? B.SANDSTONE : (x * 3 + z * 7) % 9 === 0 ? B.SAND : (x + z) % 2 ? B.SANDSTONE : B.STONE_TILES);
  for (const z0 of [30, 48]) {
    fill(M, 33, GY + 1, z0, 36, GY + 1, z0 + 1, B.SANDSTONE);
    fill(M, 34, GY + 2, z0, 35, GY + 11, z0 + 1, B.SANDSTONE);
    for (let y = GY + 3; y <= GY + 10; y += 3) { M.put(34, y, z0, B.TERRACOTTA); M.put(35, y, z0 + 1, B.TERRACOTTA); }
    fill(M, 34, GY + 12, z0, 35, GY + 12, z0 + 1, B.GOLD_BLOCK);
  }
  sandbags(M, 27, 37, 27, 38, GY + 1, B.SANDSTONE); sandbags(M, 27, 41, 27, 42, GY + 1, B.SANDSTONE);
  sandbags(M, 42, 39, 42, 40, GY + 1, B.SANDSTONE);
  for (const [x, z] of [[38, 37], [38, 42], [46, 37], [46, 42]]) { M.put(x, GY + 1, z, B.CRATE); M.put(x + 1, GY + 1, z, B.BARREL); }

  // ---- The Dunespire: five tiers, shrine on top, a cut and tunnel through it.
  for (let k = 0; k < 5; k++) {
    const x0 = 50 + 2 * k, z0 = 26 + 2 * k, z1 = 53 - 2 * k;
    for (let x = x0; x <= 63; x++) for (let z = z0; z <= z1; z++) {
      M.put(x, GY + 1 + k, z, x === x0 || z === z0 || z === z1 ? (k % 2 ? B.TERRACOTTA : B.SANDSTONE) : B.SANDSTONE);
    }
  }
  fill(M, 58, GY + 5, 34, 63, GY + 5, 45, B.STONE_TILES);
  for (const z of [34, 37, 42, 45]) { for (let y = GY + 6; y <= GY + 9; y++) M.put(58, y, z, B.PILLAR); M.put(58, GY + 10, z, B.YELLOW_TRIM); }
  fill(M, 57, GY + 10, 33, 63, GY + 10, 46, B.SANDSTONE);
  for (let x = 57; x <= 63; x++) for (const z of [33, 46]) M.put(x, GY + 10, z, B.YELLOW_TRIM);
  fill(M, 63, GY + 6, 39, 63, GY + 6, 40, B.GOLD_BLOCK);
  M.put(61, GY + 9, 39, B.LANTERN_HANG); M.put(61, GY + 9, 40, B.LANTERN_HANG);
  // The cut and tunnel (x 50..63, z 38..41) with a pillared chamber in the middle.
  clear(M, 50, GY + 1, 38, 63, GY + 3, 41);
  fill(M, 50, GY, 38, 63, GY, 41, B.STONE_TILES);
  clear(M, 59, GY + 1, 35, 63, GY + 3, 44);
  fill(M, 59, GY, 35, 63, GY, 44, B.POLISHED);
  for (const z of [36, 43]) M.put(60, GY + 1, z, B.PILLAR), M.put(60, GY + 2, z, B.PILLAR), M.put(60, GY + 3, z, B.PILLAR);
  for (const [x, z] of [[56, 38], [56, 41], [62, 35], [62, 44]]) M.put(x, GY + 3, z, B.LANTERN);
  M.put(62, GY + 1, 36, B.CHEST_SMALL); M.put(62, GY + 1, 43, B.BARREL);

  // ---- North: colonnade avenue and the oasis.
  for (let x = 20; x <= 49; x++) for (let z = 9; z <= 19; z++) if (gh(x, z) === GY) M.put(x, GY, z, (x + z) % 3 ? B.SANDSTONE : B.STONE_TILES);
  for (let x = 22; x <= 48; x += 4) for (const z of [10, 18]) {
    const hgt = r() < 0.35 ? 2 + Math.floor(r() * 2) : 6;
    for (let y = GY + 1; y <= GY + hgt; y++) M.put(x, y, z, B.PILLAR);
    if (hgt === 6) M.put(x, GY + 7, z, B.YELLOW_TRIM);
  }
  for (const [x, z, len] of [[27, 13, 3], [39, 15, 4]]) for (let i = 0; i < len; i++) M.put(x + i, GY + 1, z, B.PILLAR);
  for (let x = 22; x <= 30; x++) for (let z = 22; z <= 28; z++) {
    const d = Math.hypot(x - 26, z - 25);
    if (d < 2.6) M.put(x, GY, z, B.WATER);
    else if (d < 3.6) M.put(x, GY, z, B.MUD);
  }
  for (const [x, z] of [[22, 22], [30, 23], [23, 28], [29, 28]]) tree(M, x, GY + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.OAK_LEAF, h: 6 + Math.floor(r() * 2) });

  // ---- South: the sunken courtyard.
  clear(M, 27, GY - 2, 58, 45, GY + 3, 72);
  fill(M, 27, GY - 3, 58, 45, GY - 3, 72, B.STONE_TILES);
  for (let x = 26; x <= 46; x++) for (const z of [57, 73]) for (let y = GY - 2; y <= GY; y++) M.put(x, y, z, y === GY - 1 ? B.TERRACOTTA : B.SANDSTONE);
  for (let z = 57; z <= 73; z++) for (const x of [26, 46]) for (let y = GY - 2; y <= GY; y++) M.put(x, y, z, y === GY - 1 ? B.TERRACOTTA : B.SANDSTONE);
  flight(M, 35, GY - 2, 60, 'n', 3, B.STAIRS_STONE, B.SANDSTONE, GY - 2, 3, 'e');
  M.put(35, GY, 57, B.SANDSTONE); M.put(36, GY, 57, B.SANDSTONE); M.put(37, GY, 57, B.SANDSTONE);
  flight(M, 29, GY - 2, 64, 'w', 3, B.STAIRS_STONE, B.SANDSTONE, GY - 2, 3, 's');
  flight(M, 43, GY - 2, 64, 'e', 3, B.STAIRS_STONE, B.SANDSTONE, GY - 2, 3, 's');
  for (let i = 0; i < 3; i++) { M.put(26, GY, 64 + i, B.SANDSTONE); M.put(46, GY, 64 + i, B.SANDSTONE); }
  for (let x = 34; x <= 38; x++) for (let z = 62; z <= 66; z++) if (x === 34 || x === 38 || z === 62 || z === 66) M.put(x, GY - 2, z, B.SLAB_STONE);
  for (let y = GY - 2; y <= GY + 1; y++) M.put(36, y, 64, B.PILLAR);
  M.put(36, GY + 2, 64, B.GOLD_BLOCK);
  for (const x of [30, 41]) { for (const z of [59, 71]) for (let y = GY - 2; y <= GY + 1; y++) M.put(x, y, z, B.PILLAR); }
  for (const [x, z] of [[31, 69], [40, 60], [42, 70]]) { M.put(x, GY - 2, z, B.CRATE); M.put(x + 1, GY - 2, z, B.SANDSTONE); }
  sandbags(M, 32, 61, 32, 61, GY - 2, B.SANDSTONE);

  // ---- Ruined tower on the south flank (sniper perch).
  walls(M, 42, GY + 1, 46, 46, GY + 8, 50, B.SANDSTONE);
  clear(M, 43, GY + 1, 47, 45, GY + 7, 49);
  fill(M, 43, GY + 8, 47, 45, GY + 8, 49, B.PLANKS);
  for (let x = 42; x <= 46; x++) for (let z = 46; z <= 50; z++) if ((x === 42 || x === 46 || z === 46 || z === 50) && (x * 3 + z) % 4 !== 0) M.put(x, GY + 9, z, B.SANDSTONE);
  ladder(M, 43, 48, GY + 1, GY + 8, 'e');
  for (let y = GY + 1; y <= GY + 2; y++) M.put(44, y, 46, B.AIR);
  for (const z of [47, 49]) M.put(46, GY + 5, z, B.AIR);

  // ---- Ruined huts, rocks, cacti and dead bushes on the dunes.
  for (const [x0, z0] of [[38, 24], [21, 46]]) {
    for (let x = x0; x <= x0 + 5; x++) for (let z = z0; z <= z0 + 4; z++) {
      if (!(x === x0 || x === x0 + 5 || z === z0 || z === z0 + 4)) continue;
      const hh = (x * 5 + z * 3) % 4 === 0 ? 1 : (x + z) % 3 === 0 ? 3 : 2;
      for (let y = GY + 1; y <= GY + hh; y++) M.put(x, y, z, B.SANDSTONE);
    }
    for (let y = GY + 1; y <= GY + 3; y++) { M.put(x0 + 2, y, z0, B.AIR); M.put(x0 + 2, y, z0 + 4, B.AIR); M.put(x0 + 3, y, z0, B.AIR); M.put(x0 + 3, y, z0 + 4, B.AIR); }
  }
  for (const [x, z] of [[24, 33], [44, 30], [31, 52], [52, 18], [53, 64], [22, 75]]) rock(M, r, x, z, gh(x, z), B.SANDSTONE, B.TERRACOTTA);
  for (let k = 0; k < 70; k++) {
    const x = 20 + Math.floor(r() * 44), z = 3 + Math.floor(r() * 74);
    const y = gh(x, z);
    if (flat(x, z) || M.get(x, y, z) !== B.SAND || M.get(x, y + 1, z)) continue;
    if (r() < 0.25) { M.put(x, y + 1, z, B.CACTUS); if (r() < 0.5) M.put(x, y + 2, z, B.CACTUS); } else M.put(x, y + 1, z, B.DEAD_BUSH);
  }
  boundary(w, 1);

  return dressArena(w, r, finishWar(w, {
    spawns: [[7.5, GY + 1, 36.5], [9.5, GY + 1, 36.5], [11.5, GY + 1, 37.5], [7.5, GY + 1, 43.5], [9.5, GY + 1, 43.5], [11.5, GY + 1, 42.5], [9.5, GY + 1, 40.5]],
    ffa: [[23.5, null, 6.5], [27.5, null, 31.5], [42.5, null, 21.5], [36.5, null, 69.5], [50.5, null, 74.5], [47.5, null, 55.5]],
    lanes: {
      north: [[19.5, 26.5], [24.5, 14.5], [34.5, 14.5], [44.5, 14.5], [52.5, 20.5], [60.5, 22.5]],
      center: [[19.5, 39.5], [28.5, 39.5], [40.5, 39.5], [48.5, 39.5], [55.5, 39.5], [62.5, 39.5]],
      south: [[19.5, 52.5], [23.5, 60.5], [24.5, 65.5], [32.5, 68.5], [40.5, 68.5], [48.5, 65.5], [54.5, 60.5], [61.5, 57.5]],
    },
    perches: [[16.5, GY + 9, 30.5], [16.5, GY + 9, 49.5], [60.5, GY + 6, 36.5], [45.5, GY + 9, 48.5]],
    base: { x0: 0, x1: 18.5, z0: 26.5, z1: 53.5, y: 0 },
    gy: GY, top: GY + 7,
    lobby: { x: 64, y: GY + 6, z: 37.5, yaw: 0 },
  }), { theme: 'desert', landmark: { floors: 2 }, bridges: 2, stairs: 1, pieces: { watch: 2, lookout: 1, yard: 2, stalls: 1, parking: 1 } });
}
