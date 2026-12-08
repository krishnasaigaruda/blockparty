// SALTMARSH HARBOUR (War): a fishing port. Each side holds a walled harbour
// yard with the harbour office (climbable roof) and a boatyard with a hull
// on the slipway. The north is a dockside quarter of warehouses and a fish
// market, crowned by the lighthouse on the centre line (ladder to the
// gallery). The south is the harbour basin: wade the shallows, run the
// piers, or cross the long centre pier and board the moored ship (climb the
// mast to the crow's nest). A dock crane on the quay overlooks the water.
import { B, fill, clear, walls, ladder, flight, building, line, lampPost } from '../kit.js';
import { mirrorX, terrain, boundary, sandbags, finishWar } from '../arena.js';
import { dressArena } from '../dress.js';

const GY = 10;
const inBasin = (x, z) => x >= 20 && z >= 47 && z <= 76;

export default { id: 'harbour', name: 'Saltmarsh Harbour', sky: 'day', fog: [70, 210], build };

function build(w, r) {
  const M = mirrorX(w);
  terrain(M, (x, z) => {
    const e = Math.min(x, z, 79 - z);
    if (e <= 1) return GY + 6;
    if (e === 2 && !inBasin(x, z)) return GY + 3;
    if (inBasin(x, z) || (z >= 77 && x >= 20)) return GY - 2;
    return GY;
  }, (x, z, h) => (h < GY ? [B.SAND, B.GRAVEL] : h > GY ? [B.COBBLE, B.STONE] : [B.STONE_TILES, B.STONE]));
  // Water and the quay walls.
  for (let x = 20; x <= 63; x++) for (let z = 47; z <= 77; z++) if (!M.get(x, GY - 1, z)) M.put(x, GY - 1, z, B.WATER);
  for (let x = 19; x <= 63; x++) for (let y = GY - 2; y <= GY; y++) M.put(x, y, 46, y === GY ? B.POLISHED : B.COBBLE);
  for (let z = 46; z <= 77; z++) for (let y = GY - 2; y <= GY; y++) M.put(19, y, z, y === GY ? B.POLISHED : B.COBBLE);
  for (let x = 20; x <= 63; x++) for (let z = 3; z <= 45; z++) M.put(x, GY, z, (x * 7 + z * 3) % 13 === 0 ? B.GRAVEL : (x + z) % 2 ? B.COBBLE : B.STONE_TILES);
  // Slipways (stairs out of the water) on the quay.
  for (const x of [32, 52]) flight(M, x, GY - 1, 48, 'n', 2, B.STAIRS_STONE, B.COBBLE, GY - 2, 3, 'e');
  flight(M, 21, GY - 1, 60, 'w', 2, B.STAIRS_STONE, B.COBBLE, GY - 2, 3, 's');

  // ---- Red harbour yard: brick walls, office (spawn), gates north/east/south.
  const wallAt = (x, z) => { for (let y = GY + 1; y <= GY + 3; y++) M.put(x, y, z, B.BRICKS); if ((x + z) % 2 === 0) M.put(x, GY + 4, z, B.BRICKS); };
  for (let z = 20; z <= 50; z++) { wallAt(3, z); if (z < 31 || z > 38) wallAt(17, z); }
  for (let x = 3; x <= 17; x++) if (x < 9 || x > 11) { wallAt(x, 20); wallAt(x, 50); }
  for (const z of [30, 39]) { for (let y = GY + 1; y <= GY + 5; y++) M.put(17, y, z, B.PILLAR); M.put(17, GY + 6, z, B.LANTERN); }
  fill(M, 4, GY, 21, 16, GY, 49, B.PLANKS_DARK);
  const office = building(M, r, { x0: 5, z0: 30, x1: 12, z1: 40, y: GY, floors: 1, fh: 5, wall: B.RED_BRICK, trim: B.POLISHED, floor: B.PLANKS, roof: 'flat', roofMat: B.STONE_TILES, parapet: B.POLISHED, rail: B.FENCE, ladderRoof: true, doors: [[12, 34], [12, 35], [12, 36], [8, 40], [8, 30]], doorH: 3, window: B.PANE });
  M.put(6, GY + 1, 31, B.SHELF); M.put(6, GY + 1, 39, B.BARREL); M.put(6, GY + 1, 35, B.FLUFF + 0);
  for (const [x, z] of [[14, 23], [15, 23], [14, 24], [14, 46], [15, 46], [14, 45]]) M.put(x, GY + 1, z, (x + z) % 2 ? B.CRATE : B.BARREL);
  M.put(14, GY + 2, 23, B.CRATE_SMALL); M.put(14, GY + 2, 46, B.CRATE_SMALL);

  // ---- Boatyard (south of the yard): a hull on the slipway, lumber stacks.
  fill(M, 4, GY, 52, 18, GY, 76, B.PLANKS);
  for (let x = 6; x <= 14; x += 2) for (let z = 58; z <= 64; z++) {
    const side = z === 58 || z === 64, mid = z === 61;
    if (side) for (let y = GY + 1; y <= GY + 3; y++) M.put(x, y, z, B.LOG_DARK);
    else if (mid) M.put(x, GY + 1, z, B.LOG_DARK);
    if (z === 59 || z === 63) M.put(x, GY + 4, z, B.LOG_DARK);
  }
  for (let x = 6; x <= 14; x++) M.put(x, GY + 1, 61, B.PLANKS_DARK);
  for (const [x, z] of [[5, 70], [6, 70], [7, 70], [5, 71], [6, 71]]) M.put(x, GY + 1, z, B.OAK_LOG);
  M.put(5, GY + 2, 70, B.OAK_LOG); M.put(16, GY + 1, 54, B.ROPE_COIL); M.put(16, GY + 1, 74, B.BARREL); M.put(15, GY + 1, 74, B.CRATE);

  // ---- Dockside quarter: warehouses, fish market, crane.
  const ware = (o) => building(M, r, { y: GY, floors: 1, fh: 6, trim: B.LOG_DARK, floor: B.PLANKS_DARK, roof: 'flat', roofMat: B.PLANKS_DARK, parapet: B.LOG_DARK, rail: B.FENCE, ladderRoof: true, window: B.PANE, doorH: 3, ...o,
    furnish: (ww, room) => { for (let x = room.x0; x <= room.x1; x += 3) { if (!room.keep.has(`${x},${room.z0}`)) { ww.put(x, room.y + 1, room.z0, B.CRATE); if (r() < 0.6) ww.put(x, room.y + 2, room.z0, B.CRATE_SMALL); } } } });
  const w1 = ware({ x0: 22, z0: 6, x1: 33, z1: 16, wall: B.PLANKS, doors: [[27, 16], [28, 16], [22, 11], [33, 11]] });
  ware({ x0: 38, z0: 6, x1: 48, z1: 15, wall: B.GREEN_PLANKS, doors: [[43, 15], [44, 15], [38, 10], [48, 10]] });
  const w3 = building(M, r, { x0: 26, z0: 24, x1: 37, z1: 33, y: GY, floors: 2, fh: 4, wall: B.TERRACOTTA_BRICKS, trim: B.POLISHED, floor: B.PLANKS, roof: 'flat', roofMat: B.STONE_TILES, parapet: B.POLISHED, rail: B.FENCE, ladderRoof: true, doors: [[31, 24], [31, 33], [32, 33], [26, 28], [37, 28]], window: B.PANE });
  // Fish market: open hall on pillars.
  fill(M, 50, GY, 22, 57, GY, 30, B.POLISHED);
  for (const x of [50, 57]) for (const z of [22, 26, 30]) for (let y = GY + 1; y <= GY + 4; y++) M.put(x, y, z, B.PILLAR);
  fill(M, 49, GY + 5, 21, 58, GY + 5, 31, B.SLAB_STONE);
  for (const [x, z] of [[52, 24], [55, 24], [52, 28], [55, 28]]) { M.put(x, GY + 1, z, B.TABLE); M.put(x + 1, GY + 1, z, B.BARREL); }
  M.put(53, GY + 4, 26, B.LANTERN_HANG); M.put(54, GY + 4, 26, B.LANTERN_HANG);
  // Dock crane on the quay.
  for (const [x, z] of [[44, 42], [46, 42], [44, 44], [46, 44]]) for (let y = GY + 1; y <= GY + 11; y++) M.put(x, y, z, B.LOG_DARK);
  for (let y = GY + 1; y <= GY + 11; y++) M.put(45, y, 42, B.PLANKS);
  ladder(M, 45, 43, GY + 1, GY + 12, 's');
  fill(M, 44, GY + 12, 42, 46, GY + 12, 44, B.PLANKS_DARK);
  M.put(45, GY + 12, 43, B.LADDER + 2);
  for (const [x, z] of [[44, 42], [46, 42], [44, 44], [46, 44]]) { M.put(x, GY + 13, z, B.FENCE); M.put(x, GY + 14, z, B.FENCE); }
  fill(M, 44, GY + 15, 42, 46, GY + 15, 44, B.SLAB_PLANK);
  for (let z = 45; z <= 53; z++) M.put(45, GY + 14, z, B.PLANKS_DARK);
  for (let y = GY + 8; y <= GY + 13; y++) M.put(45, y, 53, B.FENCE);
  M.put(45, GY + 7, 53, B.CRATE);

  // ---- The lighthouse (centre line, north).
  for (let x = 60; x <= 63; x++) for (let z = 4; z <= 11; z++) {
    const edge = x === 60 || z === 4 || z === 11;
    M.put(x, GY, z, B.POLISHED);
    for (let y = GY + 1; y <= GY + 16; y++) M.put(x, y, z, edge ? ((y - GY) % 5 === 0 ? B.RED_BRICK : B.WHITE_BRICKS) : B.AIR);
    M.put(x, GY + 16, z, edge ? B.POLISHED : B.PLANKS);
    if (edge) M.put(x, GY + 17, z, B.FENCE);
  }
  for (let y = GY + 1; y <= GY + 3; y++) for (const x of [62, 63]) M.put(x, y, 11, B.AIR);
  for (const y of [GY + 6, GY + 11]) { M.put(60, y, 5, B.PANE); M.put(60, y, 10, B.PANE); M.put(62, y, 4, B.PANE); }
  ladder(M, 61, 7, GY + 1, GY + 16, 'e');
  for (let x = 62; x <= 63; x++) for (let z = 6; z <= 9; z++) {
    const edge = x === 62 || z === 6 || z === 9;
    M.put(x, GY + 17, z, edge ? B.GLASS : B.LAMP);
    M.put(x, GY + 18, z, edge ? B.GLASS : B.LAMP);
    M.put(x, GY + 19, z, B.RED_BRICK);
  }
  M.put(63, GY + 20, 7, B.LANTERN); M.put(63, GY + 20, 8, B.LANTERN);

  // ---- Quay dressing: bollards, crates, nets, lamps, cover.
  for (let x = 22; x <= 63; x += 5) if (x !== 32 && x !== 52) M.put(x, GY + 1, 45, B.FENCE);
  for (const [x, z] of [[24, 38], [25, 38], [24, 39], [38, 43], [39, 43], [56, 38], [57, 38], [56, 37]]) M.put(x, GY + 1, z, (x + z) % 3 ? B.CRATE : B.BARREL);
  M.put(24, GY + 2, 38, B.CRATE_SMALL); M.put(56, GY + 2, 38, B.CRATE);
  sandbags(M, 34, 40, 35, 40, GY + 1, B.HAY); sandbags(M, 50, 42, 50, 43, GY + 1, B.HAY);
  for (const [x, z, d] of [[21, 36, 'e'], [42, 36, 'w'], [30, 45, 'n'], [60, 36, 'w']]) lampPost(M, x, GY + 1, z, d, 3);
  line(M, 40, GY + 1, 19, 44, 19, B.FENCE);
  for (const [x, z] of [[20, 4], [36, 21], [48, 18]]) { M.put(x, GY + 1, z, B.BARREL); M.put(x + 1, GY + 1, z, B.ROPE_COIL); }

  // ---- Piers and the long centre pier.
  const deck = (x0, z0, x1, z1, mat = B.PLANKS) => {
    fill(M, x0, GY, z0, x1, GY, z1, mat);
    for (let x = x0; x <= x1; x += Math.max(1, x1 - x0)) for (let z = z0; z <= z1; z += 4) for (let y = GY - 2; y < GY; y++) M.put(x, y, z, B.LOG_DARK);
  };
  deck(26, 47, 28, 68); deck(40, 47, 42, 72); deck(43, 60, 63, 62, B.PLANKS_DARK);
  flight(M, 26, GY - 1, 70, 'n', 2, B.STAIRS_PLANK, B.PLANKS, GY - 2, 3, 'e');
  flight(M, 40, GY - 1, 74, 'n', 2, B.STAIRS_PLANK, B.PLANKS, GY - 2, 3, 'e');
  flight(M, 54, GY - 1, 58, 's', 2, B.STAIRS_PLANK, B.PLANKS, GY - 2, 2, 'e');
  for (const x of [27, 41]) for (const z of [55, 64]) { M.put(x - 1, GY + 1, z, B.BARREL); }
  for (let x = 44; x <= 63; x += 4) { M.put(x, GY + 1, 59, B.FENCE); }
  M.put(48, GY + 1, 61, B.CRATE); M.put(58, GY + 1, 60, B.CRATE); M.put(58, GY + 1, 62, B.ROPE_COIL);
  // Rowboats in the shallows (cover while wading).
  for (const [x0, z0] of [[32, 56], [46, 68], [31, 72]]) {
    for (let x = x0; x <= x0 + 4; x++) for (let z = z0; z <= z0 + 2; z++) if (x === x0 || x === x0 + 4 || z === z0 || z === z0 + 2) M.put(x, GY - 1, z, B.PLANKS_DARK);
  }

  // ---- The moored ship (straddles the centre line).
  for (let x = 50; x <= 63; x++) {
    const taper = x === 50 ? 2 : x === 51 ? 1 : 0;
    const za = 65 + taper, zb = 73 - taper;
    for (let z = za; z <= zb; z++) {
      const side = z === za || z === zb || x === 50;
      for (let y = GY - 2; y <= GY; y++) M.put(x, y, z, side ? B.PLANKS_DARK : y === GY - 2 ? B.PLANKS_DARK : B.AIR);
      M.put(x, GY + 1, z, side ? B.PLANKS_DARK : B.PLANKS);
      if (side) M.put(x, GY + 2, z, B.FENCE);
    }
  }
  // Gangplank from the centre pier.
  for (const x of [55, 56]) { M.put(x, GY + 1, 63, B.STAIRS_PLANK + 2); M.put(x, GY + 1, 64, B.PLANKS); M.put(x, GY + 2, 65, B.AIR); M.put(x, GY + 2, 64, B.AIR); }
  // Mast, sail and crow's nest.
  for (let y = GY + 2; y <= GY + 15; y++) M.put(61, y, 69, B.LOG_DARK);
  ladder(M, 61, 70, GY + 2, GY + 11, 's');
  fill(M, 59, GY + 11, 67, 63, GY + 11, 71, B.PLANKS_DARK);
  M.put(61, GY + 11, 69, B.LOG_DARK); M.put(61, GY + 11, 70, B.LADDER + 2);
  for (let x = 59; x <= 63; x++) { M.put(x, GY + 12, 67, B.FENCE); M.put(x, GY + 12, 71, B.FENCE); }
  for (let z = 67; z <= 71; z++) M.put(59, GY + 12, z, B.FENCE);
  for (let z = 66; z <= 72; z++) for (let y = GY + 5; y <= GY + 9; y++) M.put(58, y, z, B.FLUFF + 5);
  for (const [x, z] of [[53, 67], [53, 71], [62, 66], [62, 72]]) { M.put(x, GY + 2, z, B.CRATE); }
  M.put(57, GY + 2, 69, B.BARREL);
  boundary(w, 1);

  return dressArena(w, r, finishWar(w, {
    spawns: [[7.5, GY + 1, 32.5], [9.5, GY + 1, 32.5], [7.5, GY + 1, 35.5], [9.5, GY + 1, 35.5], [7.5, GY + 1, 38.5], [9.5, GY + 1, 38.5], [10.5, GY + 1, 35.5]],
    ffa: [[24.5, null, 20.5], [41.5, null, 52.5], [12.5, null, 67.5], [55.5, null, 34.5], [30.5, null, 4.5], [47.5, null, 39.5]],
    lanes: {
      north: [[10.5, 18.5], [18.5, 19.5], [30.5, 20.5], [44.5, 21.5], [54.5, 18.5], [62.5, 14.5]],
      center: [[18.5, 34.5], [22.5, 40.5], [36.5, 42.5], [48.5, 41.5], [56.5, 40.5], [62.5, 40.5]],
      south: [[10.5, 53.5], [16.5, 61.5], [21.5, 61.5], [33.5, 52.5], [41.5, 58.5], [48.5, 61.5], [55.5, 61.5], [62.5, 61.5]],
    },
    perches: [[61.5, GY + 17, 5.5], [44.5, GY + 13, 43.5], [62.5, GY + 12, 68.5], ...w3.posts.map((p) => [p.x, p.y, p.z]), ...w1.posts.map((p) => [p.x, p.y, p.z]), ...office.posts.map((p) => [p.x, p.y, p.z])],
    base: { x0: 0, x1: 18, z0: 19.5, z1: 50.5, y: 0 },
    gy: GY, top: GY + 4,
    lobby: { x: 64, y: GY + 2, z: 69.5, yaw: 0 },
  }), { theme: 'harbour', bridges: 2, stairs: 1, pieces: { yard: 3, stalls: 1, watch: 1, lookout: 1, parking: 1 } });
}
