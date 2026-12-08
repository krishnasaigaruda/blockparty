// FROSTHOLM VILLAGE (War): a snowed-in mountain village. Each side has a log
// palisade camp with a lodge and two watchtowers; between them sit timber
// houses (one with a climbable flat roof), a barn, a frozen pond with an ice
// fishing hut in the north, a Christmas-market square with stalls and a big
// pine in the south, and the white chapel with its bell tower in the middle
// of the main road (walk straight through the nave, or climb the belfry).
import { B, fill, clear, walls, line, ladder, building, gable, lampPost, furnishHome } from '../kit.js';
import { tree } from '../../../game/worldgen.js';
import { mirrorX, terrain, boundary, rock, sandbags, noise2, finishWar } from '../arena.js';
import { dressArena } from '../dress.js';

const GY = 10;
const FLAT = [[2, 18, 22, 57], [18, 63, 36, 43], [44, 63, 6, 22], [53, 63, 25, 48], [44, 63, 54, 73], [20, 32, 4, 15], [22, 33, 56, 68], [34, 45, 24, 34], [34, 44, 45, 54], [21, 35, 68, 77]];
const flat = (x, z) => FLAT.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);

export default { id: 'frostholm', name: 'Frostholm Village', sky: 'day', fog: [55, 175], build };

function build(w, r, { seed } = {}) {
  const M = mirrorX(w);
  const n = noise2(((seed ?? 3) ^ 0xf205) >>> 0);
  const ground = terrain(M, (x, z) => {
    const e = Math.min(x, z, 79 - z);
    if (e <= 1) return GY + 6;
    if (e === 2) return GY + 3;
    if (flat(x, z)) return GY;
    return GY + Math.max(0, Math.min(2, Math.round(n(x, z, 3, 0.06) * 2.4 - 0.4)));
  }, (x, z, h) => [h > GY + 2 ? B.STONE : B.SNOW, h > GY + 2 ? B.STONE : B.LOAM]);
  const gh = (x, z) => ground[z * 128 + x];

  // Roads: packed gravel and path through the snow.
  for (let x = 18; x <= 63; x++) for (let z = 37; z <= 42; z++) M.put(x, GY, z, z === 37 || z === 42 ? B.GRAVEL : (x * 5 + z) % 7 === 0 ? B.COBBLE : B.PATH);
  for (let z = 15; z <= 36; z++) for (let x = 19; x <= 20; x++) if (gh(x, z) === GY) M.put(x, GY, z, B.PATH);
  for (let z = 43; z <= 70; z++) for (let x = 19; x <= 20; x++) if (gh(x, z) === GY) M.put(x, GY, z, B.PATH);

  // ---- Red camp: palisade, lodge (spawn), two watchtowers.
  const pal = (x, z) => { for (let y = GY + 1; y <= GY + 3; y++) M.put(x, y, z, B.LOG_DARK); if ((x + z) % 2 === 0) M.put(x, GY + 4, z, B.FENCE); };
  for (let z = 24; z <= 55; z++) { pal(3, z); if (z < 36 || z > 43) pal(18, z); }
  for (let x = 3; x <= 18; x++) { if (x < 9 || x > 11) { pal(x, 24); pal(x, 55); } }
  for (const z of [35, 44]) { for (let y = GY + 1; y <= GY + 5; y++) M.put(18, y, z, B.OAK_LOG); M.put(18, GY + 6, z, B.LANTERN); }
  fill(M, 4, GY, 25, 17, GY, 54, B.PATH);
  building(M, r, { x0: 5, z0: 33, x1: 13, z1: 46, y: GY, floors: 1, fh: 5, wall: B.PLANKS_DARK, trim: B.LOG_DARK, floor: B.PLANKS, roof: 'gable', roofMat: B.ROOF, gableAxis: 'z', doors: [[13, 38], [13, 39], [13, 40], [13, 41], [9, 33], [9, 46]], doorH: 3, window: B.PANE });
  M.put(6, GY + 1, 34, B.BARREL); M.put(6, GY + 1, 45, B.CRATE); M.put(12, GY + 1, 34, B.CRATE_SMALL);
  for (const z of [37, 42]) M.put(6, GY + 1, z, B.FLUFF + 0);
  for (const z0 of [25, 50]) {
    const x0 = 13, x1 = 17, z1 = z0 + 4;
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) for (let y = GY + 1; y <= GY + 8; y++) M.put(px, y, pz, B.OAK_LOG);
    fill(M, x0, GY + 6, z0, x1, GY + 6, z1, B.PLANKS);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) { if (M.get(x, GY + 7, z) === B.AIR) M.put(x, GY + 7, z, B.FENCE); }
    fill(M, x0, GY + 9, z0, x1, GY + 9, z1, B.PLANKS_DARK);
    for (let y = GY + 1; y <= GY + 5; y++) M.put(x0, y, z0 + 2, B.PLANKS);
    ladder(M, x0 + 1, z0 + 2, GY + 1, GY + 6, 'e');
    M.put(x1, GY + 8, z0 + 2, B.LANTERN_HANG);
  }
  // Sled crates and a campfire ring inside the camp.
  for (const [x, z] of [[15, 31], [16, 31], [15, 48], [16, 48]]) M.put(x, GY + 1, z, (x + z) % 2 ? B.CRATE : B.BARREL);
  M.put(15, GY + 2, 31, B.CRATE_SMALL);

  // ---- Village houses.
  const house = (o) => building(M, r, { y: GY, floors: 1, fh: 5, trim: B.LOG_DARK, floor: B.PLANKS_DARK, roof: 'gable', roofMat: B.ROOF, window: B.PANE, furnish: furnishHome, ...o });
  house({ x0: 21, z0: 5, x1: 30, z1: 13, wall: B.PLANKS, doors: [[25, 13], [26, 13], [30, 9]] });
  house({ x0: 23, z0: 58, x1: 31, z1: 66, wall: B.GREEN_PLANKS, doors: [[27, 58], [31, 62]] });
  house({ x0: 35, z0: 47, x1: 42, z1: 53, wall: B.PLANKS_DARK, trim: B.OAK_LOG, doors: [[38, 47], [42, 50]] });
  const h3 = building(M, r, { x0: 35, z0: 25, x1: 43, z1: 32, y: GY, floors: 2, fh: 4, wall: B.TERRACOTTA_BRICKS, trim: B.LOG_DARK, floor: B.PLANKS, roof: 'flat', roofMat: B.PLANKS_DARK, parapet: B.LOG_DARK, rail: B.FENCE, ladderRoof: true, doors: [[39, 32], [43, 28], [35, 28]], window: B.PANE });
  // Barn with hay.
  building(M, r, { x0: 22, z0: 69, x1: 33, z1: 76, y: GY, floors: 1, fh: 6, wall: B.RED_BRICK, trim: B.PLANKS_DARK, floor: B.PLANKS, roof: 'gable', roofMat: B.PLANKS_DARK, gableAxis: 'x', doors: [[27, 69], [28, 69], [33, 72], [33, 73]], doorH: 3, window: B.PANE });
  for (const [x, z] of [[23, 70], [23, 71], [24, 70], [23, 75], [24, 75], [23, 74]]) M.put(x, GY + 1, z, B.HAY);
  M.put(23, GY + 2, 70, B.HAY);

  // ---- Frozen pond with an ice-fishing hut.
  for (let x = 44; x <= 63; x++) for (let z = 7; z <= 21; z++) {
    const edge = x === 44 || z === 7 || z === 21;
    M.put(x, GY - 1, z, B.WATER);
    M.put(x, GY, z, edge && (x + z) % 3 === 0 ? B.SNOW : B.ICE);
  }
  walls(M, 50, GY + 1, 12, 53, GY + 3, 15, B.PLANKS);
  clear(M, 51, GY + 1, 13, 52, GY + 3, 14);
  fill(M, 50, GY + 4, 12, 53, GY + 4, 15, B.SLAB_PLANK);
  for (let y = GY + 1; y <= GY + 2; y++) { M.put(51, y, 15, B.AIR); M.put(53, y, 13, B.AIR); }
  M.put(52, GY + 1, 13, B.BARREL); M.put(51, GY, 14, B.WATER);
  for (const [x, z] of [[46, 9], [58, 19], [61, 9]]) rock(M, r, x, z, GY, B.STONE, B.SNOW);

  // ---- The chapel (straddles the centre line) and its bell tower.
  fill(M, 55, GY, 34, 63, GY, 45, B.STONE_TILES);
  for (let x = 55; x <= 63; x++) for (const z of [34, 45]) for (let y = GY + 1; y <= GY + 6; y++) M.put(x, y, z, y === GY + 1 ? B.COBBLE : B.WHITE_BRICKS);
  for (let z = 34; z <= 45; z++) for (let y = GY + 1; y <= GY + 6; y++) M.put(55, y, z, (z >= 38 && z <= 41 && y <= GY + 3) ? B.AIR : y === GY + 1 ? B.COBBLE : B.WHITE_BRICKS);
  for (const z of [34, 45]) for (let x = 57; x <= 62; x += 3) { M.put(x, GY + 3, z, B.PANE); M.put(x, GY + 4, z, B.PANE); }
  M.put(55, GY + 5, 39, B.PANE); M.put(55, GY + 5, 40, B.PANE);
  gable(M, 54, GY + 6, 33, 63, 46, 'x', B.ROOF, B.WHITE_BRICKS);
  for (let x = 57; x <= 62; x += 2) for (const z of [35, 36, 43, 44]) M.put(x, GY + 1, z, B.STAIRS_PLANK + (z < 40 ? 2 : 3));
  M.put(63, GY + 4, 39, B.LANTERN_HANG); M.put(63, GY + 4, 40, B.LANTERN_HANG);
  for (const z of [37, 42]) M.put(56, GY + 1, z, B.LANTERN);
  // Bell tower (north of the nave).
  const T = { x0: 59, z0: 27, z1: 33 };
  for (let x = T.x0; x <= 63; x++) for (let z = T.z0; z <= T.z1; z++) {
    const edge = x === T.x0 || z === T.z0 || z === T.z1;
    M.put(x, GY, z, B.STONE_TILES);
    for (let y = GY + 1; y <= GY + 14; y++) M.put(x, y, z, edge ? (y === GY + 7 ? B.POLISHED : B.BRICKS) : B.AIR);
    M.put(x, GY + 14, z, edge ? B.POLISHED : B.PLANKS);
    if (edge && (x + z) % 2 === 0) M.put(x, GY + 15, z, B.BRICKS);
  }
  for (let y = GY + 1; y <= GY + 3; y++) for (const x of [61, 62, 63]) M.put(x, y, T.z0, B.AIR);           // north door
  for (let y = GY + 1; y <= GY + 2; y++) for (const x of [62, 63]) { M.put(x, y, 33, B.AIR); M.put(x, y, 34, B.AIR); } // into the nave
  for (const z of [28, 32]) for (let y = GY + 11; y <= GY + 12; y++) M.put(T.x0, y, z, B.AIR);
  for (const x of [61, 62]) for (let y = GY + 11; y <= GY + 12; y++) { M.put(x, y, T.z0, B.AIR); M.put(x, y, T.z1, B.AIR); }
  ladder(M, 60, 30, GY + 1, GY + 14, 'e');
  M.put(63, GY + 12, 30, B.GOLD_BLOCK); M.put(63, GY + 13, 30, B.FENCE);
  M.put(T.x0, GY + 16, T.z0, B.LANTERN); M.put(T.x0, GY + 16, T.z1, B.LANTERN);

  // ---- Winter market (south centre).
  for (let x = 45; x <= 63; x++) for (let z = 55; z <= 72; z++) M.put(x, GY, z, (x + z) % 2 ? B.COBBLE : B.STONE_TILES);
  const stall = (x, z, c) => {
    for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) for (let y = GY + 1; y <= GY + 2; y++) M.put(x + dx, y, z + dz, B.FENCE);
    fill(M, x, GY + 3, z, x + 2, GY + 3, z + 2, B.FLUFF + c);
    M.put(x + 1, GY + 1, z, B.SLAB_PLANK); M.put(x + 1, GY + 2, z + 1, B.LANTERN_HANG);
  };
  stall(47, 57, 3); stall(47, 66, 2); stall(54, 63, 6); stall(59, 57, 4); stall(58, 68, 5);
  tree(M, 63, GY + 1, 64, r, { log: B.LOG_DARK, leaf: B.OAK_LEAF, h: 9, big: true });
  for (const [x, z] of [[61, 62], [61, 66]]) M.put(x, GY + 1, z, B.LANTERN);
  sandbags(M, 50, 60, 51, 60, GY + 1, B.HAY, B.SLAB_PLANK);

  // ---- Village dressing: well, fences, lamps, crates, snowy pines, rocks.
  walls(M, 31, GY + 1, 45, 33, GY + 1, 47, B.COBBLE);
  M.put(32, GY + 1, 46, B.WATER);
  for (const [x, z] of [[31, 45], [33, 45], [31, 47], [33, 47]]) { M.put(x, GY + 2, z, B.FENCE); M.put(x, GY + 3, z, B.FENCE); }
  fill(M, 31, GY + 4, 45, 33, GY + 4, 47, B.SLAB_PLANK);
  line(M, 21, GY + 1, 22, 30, 22, B.FENCE); line(M, 34, GY + 1, 35, 44, 35, B.FENCE);
  M.put(26, GY + 1, 22, B.AIR); M.put(39, GY + 1, 35, B.AIR); M.put(40, GY + 1, 35, B.AIR);
  for (const [x, z, d] of [[24, 36, 's'], [36, 43, 'n'], [48, 36, 's'], [30, 43, 'n']]) lampPost(M, x, GY + 1, z, d, 3);
  sandbags(M, 28, 33, 29, 33, GY + 1, B.HAY, B.SLAB_PLANK); sandbags(M, 45, 44, 46, 44, GY + 1, B.HAY, B.SLAB_PLANK);
  for (const [x, z] of [[33, 40], [46, 38]]) { M.put(x, GY + 1, z, B.CRATE); M.put(x, GY + 1, z + 1, B.BARREL); }
  const pines = [[23, 18], [33, 16], [37, 9], [41, 20], [27, 30], [30, 51], [45, 50], [36, 60], [40, 70], [16, 6], [8, 12], [10, 66], [16, 72], [50, 76], [56, 26], [48, 28]];
  for (const [x, z] of pines) tree(M, x, gh(x, z) + 1, z, r, { log: B.LOG_DARK, leaf: B.OAK_LEAF, h: 6 + Math.floor(r() * 2) });
  for (const [x, z] of [[30, 26], [42, 62], [25, 46]]) rock(M, r, x, z, gh(x, z), B.STONE, B.SNOW);
  boundary(w, 1);

  return dressArena(w, r, finishWar(w, {
    spawns: [[7.5, GY + 1, 36.5], [9.5, GY + 1, 36.5], [11.5, GY + 1, 36.5], [7.5, GY + 1, 43.5], [9.5, GY + 1, 43.5], [11.5, GY + 1, 43.5], [9.5, GY + 1, 40]],
    ffa: [[28.5, null, 18.5], [33.5, null, 43.5], [47.5, null, 30.5], [18.5, null, 64.5], [44.5, null, 75.5], [56.5, null, 51.5]],
    lanes: {
      north: [[20, 30], [27, 19.5], [37.5, 19.5], [46.5, 17.5], [56, 17.5], [62, 17.5]],
      center: [[19.5, 39.5], [28, 39.5], [40, 39.5], [50, 39.5], [57, 39.5], [62, 39.5]],
      south: [[19.5, 48], [21, 55], [33.5, 56], [44, 58], [52.5, 61.5], [62.5, 60.5]],
    },
    perches: [[15.5, GY + 7, 27.5], [15.5, GY + 7, 52.5], [61.5, GY + 15, 30.5], ...h3.posts.map((p) => [p.x, p.y, p.z])],
    base: { x0: 0, x1: 18.5, z0: 23.5, z1: 55.5, y: 0 },
    gy: GY, top: GY + 6,
    lobby: { x: 64, y: GY + 1, z: 39.5, yaw: 0 },
  }), { theme: 'snow', landmark: { floors: 2 }, bridges: 2, stairs: 1, pieces: { stalls: 1, watch: 1, lookout: 1, yard: 2, parking: 1 } });
}
