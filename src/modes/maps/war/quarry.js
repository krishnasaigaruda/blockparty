// CINDER QUARRY (War): a volcanic strip mine under a storm sky. The ground
// steps down in three terraces from each team's mining camp to a pit floor
// split by a lava channel (crossed by two slab bridges and the central
// platform). Stair flights link the terraces; a crusher house sits on the
// upper terrace, ore seams glint in the cut walls, obsidian spires give
// cover, and a gantry crane spans the middle with a high catwalk for
// snipers (ladders in both towers).
import { B, fill, clear, walls, ladder, flight, building, line } from '../kit.js';
import { mirrorX, terrain, boundary, sandbags, finishWar } from '../arena.js';
import { dressArena } from '../dress.js';

const L0 = 18, L1 = 15, L2 = 12, L3 = 9;
const hx = (x) => (x <= 22 ? L0 : x <= 34 ? L1 : x <= 46 ? L2 : L3);
const hz = (z) => { const e = Math.min(z, 79 - z); return e <= 5 ? L0 : e <= 11 ? L1 : e <= 17 ? L2 : L3; };

export default { id: 'quarry', name: 'Cinder Quarry', sky: 'storm', fog: [50, 175], build };

function build(w, r) {
  const M = mirrorX(w);
  const ground = terrain(M, (x, z) => {
    const e = Math.min(x, z, 79 - z);
    if (e <= 1) return L0 + 6;
    return Math.max(hx(x), hz(z));
  }, (x, z, h) => [h === L3 ? ((x * 3 + z * 5) % 7 === 0 ? B.GRAVEL : B.COBBLE) : h === L2 ? B.STONE : h === L1 ? ((x + z) % 5 === 0 ? B.GRAVEL : B.COBBLE) : B.SLATE, B.STONE, B.STONE]);
  const gh = (x, z) => ground[z * 128 + x];
  // Ore seams and dark bands in the exposed terrace walls.
  for (let z = 2; z < 78; z++) for (let x = 2; x < 64; x++) {
    const h = gh(x, z);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nx > 63 || nz < 0 || nz > 79) continue;
      const nh = gh(nx, nz);
      for (let y = nh + 1; y < h; y++) {
        const k = (x * 7 + y * 13 + z * 3) % 23;
        M.put(x, y, z, k === 0 ? B.IRON_ORE : k === 5 ? B.COAL_ORE : k === 11 ? B.GOLD_ORE : y % 3 === 0 ? B.DARK_STONE : B.STONE);
      }
    }
  }

  // ---- Stair flights between the terraces.
  for (const z of [20, 38, 57]) flight(M, 25, L1 + 1, z, 'w', 3, B.STAIRS_STONE, B.STONE, L1 + 1, z === 38 ? 4 : 3, 's');
  for (const z of [26, 38, 51]) flight(M, 37, L2 + 1, z, 'w', 3, B.STAIRS_STONE, B.STONE, L2 + 1, z === 38 ? 4 : 3, 's');
  for (const z of [20, 38, 57]) flight(M, 49, L3 + 1, z, 'w', 3, B.STAIRS_STONE, B.STONE, L3 + 1, z === 38 ? 4 : 3, 's');
  // North/south: pit up to the outer rings.
  flight(M, 54, L3 + 1, 20, 'n', 3, B.STAIRS_STONE, B.STONE, L3 + 1, 3, 'e');
  flight(M, 54, L2 + 1, 14, 'n', 3, B.STAIRS_STONE, B.STONE, L2 + 1, 3, 'e');
  flight(M, 54, L3 + 1, 59, 's', 3, B.STAIRS_STONE, B.STONE, L3 + 1, 3, 'e');
  flight(M, 54, L2 + 1, 65, 's', 3, B.STAIRS_STONE, B.STONE, L2 + 1, 3, 'e');

  // ---- Lava channel on the centre line, bars along it, two bridges.
  for (let x = 60; x <= 63; x++) for (let z = 18; z <= 61; z++) {
    if (z >= 34 && z <= 45) continue;
    const bridge = (z >= 24 && z <= 26) || (z >= 53 && z <= 55);
    M.put(x, L3 - 1, z, B.OBSIDIAN);
    M.put(x, L3, z, bridge ? B.POLISHED : B.LAVA);
  }
  for (let z = 18; z <= 61; z++) {
    if ((z >= 34 && z <= 45) || (z >= 24 && z <= 26) || (z >= 53 && z <= 55)) continue;
    M.put(59, L3 + 1, z, B.IRON_BARS);
  }
  for (const z of [24, 26, 53, 55]) for (let x = 60; x <= 63; x++) M.put(x, L3 + 1, z, B.SLAB_STONE);
  fill(M, 47, L3, 34, 63, L3, 45, B.STONE_TILES);

  // ---- Gantry crane over the central platform.
  walls(M, 56, L3 + 1, 37, 58, 21, 42, B.DARK_STONE);
  clear(M, 57, L3 + 1, 38, 57, 20, 41);
  for (let y = L3 + 1; y <= L3 + 2; y++) { M.put(56, y, 39, B.AIR); M.put(56, y, 40, B.AIR); }
  for (const y of [14, 18]) { M.put(58, y, 39, B.IRON_BARS); M.put(56, y, 40, B.IRON_BARS); }
  ladder(M, 57, 38, L3 + 1, 21, 's');
  fill(M, 59, 21, 38, 63, 21, 41, B.PLANKS_DARK);
  fill(M, 56, 21, 37, 58, 21, 42, B.DARK_STONE);
  M.put(57, 21, 38, B.LADDER + 2);
  for (let x = 59; x <= 63; x++) { M.put(x, 22, 38, B.FENCE); M.put(x, 22, 41, B.FENCE); }
  for (let y = 15; y <= 20; y++) M.put(63, y, 40, B.FENCE);
  M.put(63, 14, 40, B.CRATE);
  for (const [x, z] of [[56, 37], [58, 37], [56, 42], [58, 42]]) M.put(x, 22, z, B.LANTERN);
  for (const z of [35, 44]) { M.put(52, L3 + 1, z, B.CRATE); M.put(53, L3 + 1, z, B.BARREL); M.put(52, L3 + 2, z, B.CRATE_SMALL); }

  // ---- Red mining camp on the top terrace.
  const wallAt = (x, z) => { for (let y = L0 + 1; y <= L0 + 3; y++) M.put(x, y, z, y === L0 + 2 && (x + z) % 3 === 0 ? B.IRON_BARS : B.COBBLE); if ((x + z) % 2 === 0) M.put(x, L0 + 4, z, B.DARK_STONE); };
  fill(M, 4, L0, 27, 19, L0, 52, B.STONE_TILES);
  for (let z = 26; z <= 53; z++) { wallAt(3, z); if (z < 35 || z > 44) wallAt(20, z); }
  for (let x = 3; x <= 20; x++) if (x < 9 || x > 11) { wallAt(x, 26); wallAt(x, 53); }
  for (const z of [34, 45]) { for (let y = L0 + 1; y <= L0 + 5; y++) M.put(20, y, z, B.DARK_STONE); M.put(20, L0 + 6, z, B.LAMP); }
  const hall = building(M, r, { x0: 5, z0: 33, x1: 13, z1: 46, y: L0, floors: 1, fh: 5, wall: B.DARK_STONE, trim: B.POLISHED, floor: B.STONE_TILES, roof: 'flat', roofMat: B.STONE_TILES, parapet: B.POLISHED, rail: B.IRON_BARS, ladderRoof: true, doors: [[13, 38], [13, 39], [13, 40], [13, 41], [9, 33], [9, 46]], doorH: 3, window: B.IRON_BARS });
  M.put(6, L0 + 1, 34, B.FURNACE); M.put(6, L0 + 1, 45, B.CRAFTING); M.put(6, L0 + 1, 39, B.FLUFF + 0); M.put(6, L0 + 1, 40, B.FLUFF + 0);
  for (const [z0, lz, face, door] of [[27, 28, 's', 29], [49, 51, 'n', 50]]) {
    walls(M, 16, L0 + 1, z0, 19, L0 + 8, z0 + 3, B.COBBLE);
    clear(M, 17, L0 + 1, z0 + 1, 18, L0 + 7, z0 + 2);
    fill(M, 17, L0 + 8, z0 + 1, 18, L0 + 8, z0 + 2, B.PLANKS_DARK);
    for (let x = 16; x <= 19; x++) for (let z = z0; z <= z0 + 3; z++) if ((x === 16 || x === 19 || z === z0 || z === z0 + 3) && (x + z) % 2 === 0) M.put(x, L0 + 9, z, B.DARK_STONE);
    ladder(M, 17, lz, L0 + 1, L0 + 8, face);
    M.put(16, L0 + 1, door, B.AIR); M.put(16, L0 + 2, door, B.AIR);
  }
  for (const [x, z] of [[15, 31], [15, 32], [14, 31], [15, 47], [15, 48], [14, 48]]) M.put(x, L0 + 1, z, (x + z) % 2 ? B.CRATE : B.BARREL);

  // ---- Crusher house on the upper terrace, rails, sheds.
  const crusher = building(M, r, { x0: 26, z0: 8, x1: 33, z1: 15, y: L1, floors: 2, fh: 4, wall: B.PLANKS_DARK, trim: B.DARK_STONE, floor: B.PLANKS, roof: 'flat', roofMat: B.PLANKS_DARK, parapet: B.DARK_STONE, rail: B.FENCE, ladderRoof: true, doors: [[29, 15], [30, 15], [33, 11], [26, 11]], window: B.IRON_BARS });
  for (let z = 17; z <= 62; z++) if (z < 36 || z > 43) M.put(31, L1 + 1, z, B.RAIL);
  for (const [x0, z0] of [[24, 66], [39, 30]]) {
    const y = gh(x0, z0);
    walls(M, x0, y + 1, z0, x0 + 3, y + 3, z0 + 3, B.PLANKS);
    clear(M, x0 + 1, y + 1, z0 + 1, x0 + 2, y + 3, z0 + 2);
    fill(M, x0, y + 4, z0, x0 + 3, y + 4, z0 + 3, B.SLAB_PLANK);
    M.put(x0 + 1, y + 1, z0, B.AIR); M.put(x0 + 1, y + 2, z0, B.AIR); M.put(x0 + 3, y + 1, z0 + 2, B.AIR); M.put(x0 + 3, y + 2, z0 + 2, B.AIR);
    M.put(x0 + 2, y + 1, z0 + 2, B.BARREL);
  }

  // ---- Obsidian spires, basalt stacks, cover on every terrace.
  const spire = (x, z, hh) => { const y = gh(x, z); for (let k = 1; k <= hh; k++) { M.put(x, y + k, z, B.OBSIDIAN); if (k <= hh - 2) { M.put(x + 1, y + k, z, B.DARK_STONE); M.put(x, y + k, z + 1, B.DARK_STONE); } } };
  for (const [x, z, hh] of [[51, 28, 5], [52, 50, 4], [42, 22, 4], [41, 46, 5], [28, 30, 3], [28, 48, 4], [57, 66, 3], [44, 68, 4], [57, 12, 3]]) spire(x, z, hh);
  for (const [x, z] of [[50, 44], [55, 31], [55, 48], [44, 34], [44, 45], [27, 44], [33, 23], [33, 56]]) sandbags(M, x, z, x + 1, z, gh(x, z) + 1, B.COBBLE);
  for (const [x, z] of [[47, 26], [47, 54], [36, 58], [24, 30]]) { const y = gh(x, z); M.put(x, y + 1, z, B.TNT); M.put(x + 1, y + 1, z, B.CRATE); }
  line(M, 23, L1 + 1, 16, 23, 18, B.FENCE);
  for (const [x, z] of [[46, 39], [34, 39], [22, 36], [22, 43]]) M.put(x, gh(x, z) + 1, z, B.LANTERN);
  boundary(w, 1);

  return dressArena(w, r, finishWar(w, {
    spawns: [[7.5, L0 + 1, 36.5], [9.5, L0 + 1, 36.5], [11.5, L0 + 1, 37.5], [7.5, L0 + 1, 43.5], [9.5, L0 + 1, 43.5], [11.5, L0 + 1, 42.5], [9.5, L0 + 1, 40.5]],
    ffa: [[12.5, null, 9.5], [29.5, null, 31.5], [41.5, null, 15.5], [52.5, null, 31.5], [41.5, null, 61.5], [28.5, null, 70.5]],
    lanes: {
      north: [[10.5, 24.5], [21.5, 21.5], [28.5, 21.5], [33.5, 27.5], [40.5, 27.5], [45.5, 21.5], [52.5, 21.5], [61.5, 25.5]],
      center: [[19.5, 39.5], [28.5, 39.5], [33.5, 39.5], [40.5, 39.5], [45.5, 39.5], [52.5, 39.5], [55.5, 35.5], [62.5, 35.5]],
      south: [[10.5, 55.5], [21.5, 58.5], [28.5, 58.5], [33.5, 52.5], [40.5, 52.5], [45.5, 58.5], [52.5, 58.5], [61.5, 54.5]],
    },
    perches: [[18.5, L0 + 9, 29.5], [18.5, L0 + 9, 50.5], [61.5, 22, 39.5], ...crusher.posts.map((p) => [p.x, p.y, p.z]), ...hall.posts.map((p) => [p.x, p.y, p.z])],
    base: { x0: 0, x1: 20.5, z0: 25.5, z1: 53.5, y: 0 },
    gy: L3, top: L0 + 4,
    lobby: { x: 64, y: L3 + 1, z: 35.5, yaw: 0 },
  }), { theme: 'industrial', bridges: 2, stairs: 1, pieces: { tank: 1, watch: 1, lookout: 1, yard: 2, parking: 1 } });
}
