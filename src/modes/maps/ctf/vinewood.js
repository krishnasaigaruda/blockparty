// VINEWOOD TEMPLES (CTF): two mossy temple forts in a jungle, split by a
// river gorge. Each flag sits on top of a stepped shrine inside its fort.
// The middle road crosses the gorge on a vine rope bridge beside a giant
// stone idol rising out of the river; the north route runs over a fallen
// giant tree trunk; the south route drops into the gorge on stairs and wades
// across a stone causeway. A sun altar, ruined arches and huts give cover.
import { B, fill, clear, ladder, flight } from '../kit.js';
import { tree } from '../../../game/worldgen.js';
import { mirrorX, terrain, boundary, rock, sandbags, noise2, finishCtf } from '../arena.js';
import { dressArena } from '../dress.js';
import { fort } from './fort.js';

const GY = 10, Y = 12;
const FLAT = [[2, 31, 9, 70], [27, 54, 34, 45], [18, 54, 7, 14], [18, 54, 65, 72]];
const flat = (x, z) => FLAT.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);

export default { id: 'vinewood', name: 'Vinewood Temples', sky: 'jungle', fog: [55, 185], build };

function build(w, r, { seed } = {}) {
  const M = mirrorX(w);
  const n = noise2(((seed ?? 9) ^ 0x7a1e) >>> 0);
  const ground = terrain(M, (x, z) => {
    const e = Math.min(x, z, 79 - z);
    if (e <= 1) return GY + 7;
    if (e === 2) return GY + 4;
    if (x >= 58) return GY - 6;
    if (x >= 55) return GY - 4;
    if (flat(x, z)) return GY;
    return GY + Math.max(0, Math.min(2, Math.round(n(x, z, 3, 0.07) * 2.6 - 0.6)));
  }, (x, z, h) => (h < GY ? [x >= 58 ? B.GRAVEL : B.SAND, B.SAND] : [(x * 7 + z * 3) % 5 === 0 ? B.MOSS : B.TURF, B.LOAM]));
  const gh = (x, z) => ground[z * 128 + x];
  for (let x = 58; x <= 63; x++) for (let z = 2; z <= 77; z++) for (let y = GY - 5; y <= GY - 4; y++) M.put(x, y, z, B.WATER);
  for (let z = 3; z <= 76; z++) for (let y = GY - 3; y <= GY; y++) if (M.get(54, y, z)) M.put(54, y, z, (y + z) % 4 === 0 ? B.BRICKS_MOSSY : y === GY ? B.MOSS : B.STONE);

  // ---- The temple fort.
  const F = fort(M, { x0: 4, x1: 26, z0: 13, y: Y, gy: GY, style: 'temple', wall: B.BRICKS_MOSSY, cap: B.MOSS, floor: B.COBBLE, grid: B.BRICKS_MOSSY, hall: B.BRICKS_MOSSY, trim: B.JUNGLE_LOG, tierMat: B.BRICKS_MOSSY, towerMat: B.COBBLE });
  for (let k = 0; k < 40; k++) {
    const x = 4 + Math.floor(r() * 23), z = 13 + Math.floor(r() * 54);
    for (let y = Y + 4; y >= Y + 1; y--) if (M.solidAt(x, y, z) && !M.get(x, y + 1, z)) { if (r() < 0.5) M.put(x, y + 1, z, B.FERN); break; }
  }

  // ---- Paths.
  for (let x = 27; x <= 54; x++) for (let z = 36; z <= 43; z++) M.put(x, GY, z, (x * 3 + z) % 5 === 0 ? B.MOSS : (x + z) % 2 ? B.COBBLE : B.PATH);
  for (let x = 14; x <= 54; x++) for (let z = 9; z <= 11; z++) if (gh(x, z) === GY) M.put(x, GY, z, (x + z) % 4 ? B.PATH : B.MOSS);
  for (let x = 14; x <= 54; x++) for (let z = 68; z <= 70; z++) if (gh(x, z) === GY) M.put(x, GY, z, (x + z) % 4 ? B.PATH : B.MOSS);

  // ---- Centre: sun altar and the vine rope bridge.
  for (let k = 0; k < 2; k++) fill(M, 40 + k, GY + 1 + k, 35 + k, 47 - k, GY + 1 + k, 44 - k, k ? B.STONE_TILES : B.BRICKS_MOSSY);
  for (const [x, z] of [[40, 35], [47, 35], [40, 44], [47, 44]]) { for (let y = GY + 2; y <= GY + 4; y++) M.put(x, y, z, B.PILLAR); M.put(x, GY + 5, z, B.LANTERN); }
  M.put(44, GY + 3, 39, B.GOLD_BLOCK); M.put(44, GY + 3, 40, B.GOLD_BLOCK);
  sandbags(M, 35, 37, 35, 38, GY + 1, B.BRICKS_MOSSY); sandbags(M, 35, 41, 35, 42, GY + 1, B.BRICKS_MOSSY);
  sandbags(M, 51, 35, 51, 36, GY + 1, B.BRICKS_MOSSY); sandbags(M, 51, 43, 51, 44, GY + 1, B.BRICKS_MOSSY);
  for (let x = 54; x <= 63; x++) for (let z = 37; z <= 42; z++) M.put(x, GY, z, x % 3 ? B.PLANKS : B.PLANKS_DARK);
  for (let x = 54; x <= 63; x++) { M.put(x, GY + 1, 36, B.FENCE); M.put(x, GY + 1, 43, B.FENCE); if (x % 2) { M.put(x, GY - 1, 36, B.JUNGLE_LEAF); M.put(x, GY - 1, 43, B.JUNGLE_LEAF); } }
  for (const z of [36, 43]) for (let y = GY - 6; y <= GY + 2; y++) M.put(56, y, z, B.JUNGLE_LOG);
  M.put(56, GY + 3, 36, B.LANTERN); M.put(56, GY + 3, 43, B.LANTERN);
  // The idol: a great stone head standing in the river.
  for (let x = 60; x <= 63; x++) for (let z = 28; z <= 32; z++) for (let y = GY - 6; y <= GY + 6; y++) {
    const face = z === 32 || x === 60;
    M.put(x, y, z, y >= GY + 5 ? B.MOSS : face && y === GY + 3 && (z === 30 || x === 62) ? B.GOLD_BLOCK : face && y === GY ? B.DARK_STONE : (x + y + z) % 5 === 0 ? B.BRICKS_MOSSY : B.COBBLE);
  }
  for (let x = 60; x <= 63; x++) for (let z = 27; z <= 33; z++) if (r() < 0.5) M.put(x, GY + 7, z, B.JUNGLE_LEAF);

  // ---- North: the fallen giant trunk bridge.
  for (let x = 49; x <= 63; x++) for (let z = 10; z <= 12; z++) for (let y = GY - 1; y <= GY + 1; y++) M.put(x, y, z, B.JUNGLE_LOG);
  for (const [x, z] of [[49, 9], [49, 13], [48, 10], [48, 12]]) { M.put(x, GY + 1, z, B.JUNGLE_LOG); M.put(x, GY + 2, z, B.JUNGLE_LEAF); }
  for (let y = GY - 6; y < GY - 1; y++) M.put(60, y, 11, B.JUNGLE_LOG);
  // Ruined arches along the north path.
  for (let x = 30; x <= 46; x += 4) {
    for (const z of [6, 14]) for (let y = GY + 1; y <= GY + 4; y++) M.put(x, y, z, B.BRICKS_MOSSY);
    if (r() < 0.75) for (let z = 6; z <= 14; z++) M.put(x, GY + 5, z, (z + x) % 3 ? B.BRICKS_MOSSY : B.MOSS);
  }

  // ---- South: stairs into the gorge, a stone causeway, ladders out.
  flight(M, 57, GY - 3, 66, 'w', 4, B.STAIRS_STONE, B.COBBLE, GY - 4, 3, 's');
  for (let x = 58; x <= 63; x++) for (let z = 66; z <= 68; z++) M.put(x, GY - 4, z, (x + z) % 3 ? B.COBBLE : B.BRICKS_MOSSY);
  for (const z of [24, 55]) ladder(M, 55, z, GY - 3, GY, 'e');
  for (const [x, z] of [[56, 20], [56, 60], [57, 48]]) rock(M, r, x, z, GY - 4, B.COBBLE, B.MOSS);
  // Vine huts and a grotto pool in the south field.
  for (const [x0, z0] of [[36, 54], [44, 24]]) {
    for (let x = x0; x <= x0 + 4; x++) for (let z = z0; z <= z0 + 4; z++) {
      const edge = x === x0 || x === x0 + 4 || z === z0 || z === z0 + 4;
      const y0 = gh(x0 + 2, z0 + 2);
      M.put(x, y0, z, B.PLANKS);
      for (let y = y0 + 1; y <= y0 + 3; y++) M.put(x, y, z, edge ? ((x + z) % 4 ? B.PLANKS_DARK : B.JUNGLE_LOG) : B.AIR);
      M.put(x, y0 + 4, z, B.HAY);
    }
    const y0 = gh(x0 + 2, z0 + 2);
    for (let y = y0 + 1; y <= y0 + 2; y++) { M.put(x0 + 2, y, z0, B.AIR); M.put(x0 + 2, y, z0 + 4, B.AIR); M.put(x0, y, z0 + 2, B.AIR); M.put(x0 + 4, y, z0 + 2, B.AIR); }
  }
  for (let x = 28; x <= 33; x++) for (let z = 50; z <= 55; z++) if (Math.hypot(x - 30.5, z - 52.5) < 2.6) M.put(x, gh(x, z), z, B.WATER);

  // ---- Jungle: big trees, bushes, ferns.
  const trees = [[32, 20], [40, 17], [50, 21], [35, 29], [48, 29], [31, 60], [41, 61], [50, 58], [34, 48], [49, 50], [22, 4], [36, 3], [48, 76], [24, 75]];
  for (const [x, z] of trees) tree(M, x, gh(x, z) + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.JUNGLE_LEAF, h: 7 + Math.floor(r() * 3), big: r() < 0.5 });
  for (let k = 0; k < 170; k++) {
    const x = 27 + Math.floor(r() * 27), z = 3 + Math.floor(r() * 74);
    const y = gh(x, z);
    if (y !== M.base.surface(x, z) - 1 || (z >= 35 && z <= 44) || M.get(x, y + 1, z)) continue;
    const t = M.get(x, y, z);
    if (t !== B.TURF && t !== B.MOSS) continue;
    const q = r();
    M.put(x, y + 1, z, q < 0.35 ? B.FERN : q < 0.6 ? B.TALL_GRASS : q < 0.75 ? B.HEDGE : q < 0.88 ? B.FLOWER_RED : B.MUSHROOM);
  }
  boundary(w, 1);

  const fx = F.fx;
  return dressArena(w, r, finishCtf(w, {
    flag: F.flag, spawns: F.spawns, halls: F.halls, base: F.base, posts: F.posts,
    lanes: {
      center: [[fx, Y + 4, 40], [fx + 7, Y + 2, 40], [26, Y + 1, 39.5], [30, GY + 1, 39.5], [37, GY + 1, 39.5], [43.5, GY + 3, 39.5], [50, GY + 1, 39.5], [57, GY + 1, 39.5], [63, GY + 1, 39.5]],
      north: [[fx, Y + 4, 40], [18.5, Y + 1, 29.5], [F.gx + 1.5, Y + 1, 15.5], [F.gx + 1.5, GY + 1, 9.5], [24.5, GY + 1, 10.5], [38.5, GY + 1, 10.5], [47.5, GY + 1, 11.5], [53.5, GY + 2, 11.5], [62.5, GY + 2, 11.5]],
      south: [[fx, Y + 4, 40], [18.5, Y + 1, 50.5], [F.gx + 1.5, Y + 1, 64.5], [F.gx + 1.5, GY + 1, 70.5], [24.5, GY + 1, 69.5], [38.5, GY + 1, 69.5], [50.5, GY + 1, 67.5], [53.5, GY + 1, 67.5], [57.5, GY - 2, 67.5], [62.5, GY - 3, 67.5]],
    },
    gy: GY, lowY: GY - 9,
    lobby: { x: 64, y: GY + 1, z: 39.5, yaw: 0 },
  }), { theme: 'temple', bridges: 2, stairs: 1, pieces: { watch: 2, yard: 1, lookout: 1, stalls: 1 } });
}
