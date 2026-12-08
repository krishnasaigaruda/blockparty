// TWIN CROWNS (CTF): two stone castles face each other across a royal
// tournament ground. Each flag stands inside the castle keep (doors front and
// sides, a ladder to the keep roof), behind a dry moat crossed by a
// drawbridge. The middle is the jousting field with its tilt barrier and two
// grandstands you can climb (the north one carries the royal box and crown).
// The north route runs through a walled orchard with hedge rows and a well;
// the south route passes a village and a windmill.
import { B, fill, clear, walls, flight, building, gable, line, lampPost } from '../kit.js';
import { tree } from '../../../game/worldgen.js';
import { mirrorX, terrain, boundary, sandbags, finishCtf } from '../arena.js';
import { dressArena } from '../dress.js';
import { fort } from './fort.js';

const GY = 10, Y = 13;

export default { id: 'crowns', name: 'Twin Crowns', sky: 'day', fog: [70, 210], build };

function build(w, r) {
  const M = mirrorX(w);
  const ground = terrain(M, (x, z) => {
    const e = Math.min(x, z, 79 - z);
    if (e <= 1) return GY + 6;
    if (e === 2) return GY + 3;
    return GY;
  }, (x, z) => [(x >= 44 && z >= 30 && z <= 49) ? ((x + z) % 4 ? B.SAND : B.GRAVEL) : B.TURF, B.LOAM]);
  void ground;

  // ---- The castle.
  const F = fort(M, { x0: 3, x1: 27, z0: 12, y: Y, gy: GY, style: 'keep', wall: B.BRICKS, cap: B.POLISHED, floor: B.STONE_TILES, grid: B.POLISHED, hall: B.WHITE_BRICKS, trim: B.POLISHED, keepMat: B.WHITE_BRICKS, roofMat: B.PLANKS_DARK, towerMat: B.BRICKS });
  // Pointed banners on the keep walls and lamps in the yard.
  for (const z of [36, 43]) { M.put(F.fx + 6, Y + 5, z, B.YELLOW_TRIM); for (let k = 1; k <= 3; k++) M.put(F.fx + 6, Y + 5 - k, z, B.FLUFF + 0); }
  for (const z of [28, 51]) lampPost(M, 22, Y + 1, z, z < 40 ? 's' : 'n', 3);
  // Dry moat in front of the walls with a drawbridge and steps out.
  for (let x = 32; x <= 34; x++) for (let z = 13; z <= 66; z++) {
    if (z >= 37 && z <= 42) { M.put(x, GY, z, B.PLANKS_DARK); M.put(x, GY - 1, z, B.LOG_DARK); M.put(x, GY - 2, z, B.AIR); continue; }
    M.put(x, GY, z, B.AIR); M.put(x, GY - 1, z, B.AIR); M.put(x, GY - 2, z, (x + z) % 3 ? B.GRAVEL : B.COBBLE);
  }
  for (let z = 13; z <= 66; z++) for (const x of [31, 35]) M.put(x, GY - 1, z, B.COBBLE);
  for (const z0 of [20, 58]) for (const z of [z0, z0 + 1]) { M.put(33, GY - 1, z, B.STAIRS_STONE + 0); M.put(34, GY, z, B.STAIRS_STONE + 0); M.put(34, GY - 1, z, B.COBBLE); M.put(33, GY - 2, z, B.COBBLE); }
  for (const z of [36, 43]) { M.put(32, GY + 1, z, B.FENCE); M.put(34, GY + 1, z, B.FENCE); }
  for (let z = 37; z <= 42; z++) M.put(31, GY, z, B.PLANKS_DARK);

  // ---- Tournament ground: tilt barrier and grandstands.
  for (let x = 48; x <= 63; x++) if (x < 54 || x > 55) for (const z of [39, 40]) { M.put(x, GY + 1, z, B.FENCE); if (x % 3 === 0) M.put(x, GY + 2, z, B.FENCE); }
  for (const z of [39, 40]) M.put(48, GY + 2, z, B.LANTERN);
  const stand = (zFront, dir) => {
    // Four rows of seats climbing away from the field; posts and a canopy.
    for (let k = 0; k < 4; k++) {
      const z = zFront + dir * k;
      for (let x = 50; x <= 63; x++) {
        for (let y = GY + 1; y < GY + 1 + k; y++) M.put(x, y, z, B.PLANKS_DARK);
        M.put(x, GY + 1 + k, z, B.STAIRS_PLANK + (dir < 0 ? 3 : 2));
      }
    }
    const back = zFront + dir * 4;
    for (let x = 50; x <= 63; x++) { for (let y = GY + 1; y <= GY + 4; y++) M.put(x, y, back, B.PLANKS_DARK); M.put(x, GY + 5, back, B.FENCE); }
    for (const x of [50, 56, 63]) for (let y = GY + 5; y <= GY + 7; y++) { M.put(x, y, back, B.FENCE); }
    for (let x = 50; x <= 63; x++) for (let k = 1; k <= 4; k++) M.put(x, GY + 8, zFront + dir * k, B.FLUFF + ((x >> 1) % 2 ? 3 : 5));
    for (let k = 0; k < 4; k++) M.put(49, GY + 1 + k, zFront + dir * k, B.STAIRS_PLANK + 0);
  };
  stand(29, -1); stand(50, 1);
  // Royal box and crown on the north stand.
  for (let x = 60; x <= 63; x++) { M.put(x, GY + 8, 25, B.YELLOW_TRIM); M.put(x, GY + 9, 26, B.GOLD_BLOCK); }
  for (const x of [60, 62]) M.put(x, GY + 10, 26, B.GOLD_BLOCK);
  M.put(63, GY + 10, 26, B.YELLOW_TRIM);
  // Hay bale lines (cover) and weapon racks in the field.
  sandbags(M, 46, 33, 47, 33, GY + 1); sandbags(M, 46, 46, 47, 46, GY + 1);
  sandbags(M, 58, 34, 58, 35, GY + 1); sandbags(M, 58, 44, 58, 45, GY + 1);
  for (const [x, z] of [[41, 36], [41, 43]]) { M.put(x, GY + 1, z, B.BARREL); M.put(x + 1, GY + 1, z, B.CRATE); M.put(x, GY + 2, z, B.CRATE_SMALL); }

  // ---- North: walled orchard with hedge rows and a well.
  for (let x = 37; x <= 56; x++) for (const z of [3, 20]) if (!(x >= 45 && x <= 47)) { M.put(x, GY + 1, z, B.COBBLE); M.put(x, GY + 2, z, x % 2 ? B.SLAB_STONE : B.AIR); }
  for (let z = 3; z <= 20; z++) if (z < 6 || z > 10) for (const x of [37, 56]) M.put(x, GY + 1, z, B.COBBLE);
  for (const z of [13, 17]) for (let x = 39; x <= 54; x++) if (x % 6 !== 0) { M.put(x, GY + 1, z, B.HEDGE); M.put(x, GY + 2, z, B.HEDGE); }
  for (const [x, z] of [[40, 15], [46, 15], [52, 15], [42, 4], [50, 4]]) tree(M, x, GY + 1, z, r, { log: B.OAK_LOG, leaf: B.LEAF_AUTUMN, h: 4 });
  walls(M, 45, GY + 1, 10, 47, GY + 1, 12, B.COBBLE); M.put(46, GY + 1, 11, B.WATER);
  for (const [x, z] of [[45, 10], [47, 10], [45, 12], [47, 12]]) { M.put(x, GY + 2, z, B.FENCE); M.put(x, GY + 3, z, B.FENCE); }
  fill(M, 45, GY + 4, 10, 47, GY + 4, 12, B.ROOF);
  for (let x = 17; x <= 63; x++) for (let z = 6; z <= 9; z++) if (M.get(x, GY, z) === B.TURF && !M.get(x, GY + 1, z)) M.put(x, GY, z, (x + z) % 5 ? B.PATH : B.GRAVEL);

  // ---- South: village houses and the windmill.
  building(M, r, { x0: 37, z0: 55, x1: 44, z1: 62, y: GY, floors: 1, fh: 5, wall: B.WHITE_BRICKS, trim: B.OAK_LOG, floor: B.PLANKS, roof: 'gable', roofMat: B.ROOF, doors: [[40, 55], [44, 58]], window: B.PANE });
  building(M, r, { x0: 50, z0: 56, x1: 57, z1: 62, y: GY, floors: 1, fh: 5, wall: B.PLANKS, trim: B.LOG_DARK, floor: B.PLANKS_DARK, roof: 'gable', roofMat: B.TERRACOTTA_BRICKS, doors: [[53, 56], [50, 59]], window: B.PANE });
  // Windmill: a stone tower with a timber cap and four sails.
  for (let x = 41; x <= 45; x++) for (let z = 64; z <= 68; z++) {
    const edge = x === 41 || x === 45 || z === 64 || z === 68;
    for (let y = GY + 1; y <= GY + 10; y++) M.put(x, y, z, edge ? (y > GY + 7 ? B.PLANKS_DARK : B.COBBLE) : B.AIR);
    M.put(x, GY + 11, z, B.PLANKS_DARK);
  }
  gable(M, 41, GY + 11, 64, 45, 68, 'z', B.ROOF, B.PLANKS_DARK, null, 0);
  for (let y = GY + 1; y <= GY + 2; y++) { M.put(43, y, 64, B.AIR); M.put(45, y, 66, B.AIR); }
  for (let k = -5; k <= 5; k++) { if (k) { M.put(46, GY + 8 + k, 66, B.FLUFF + 5); M.put(46, GY + 8, 66 + k, B.FLUFF + 5); } }
  M.put(46, GY + 8, 66, B.LOG_DARK);
  for (const [x, z] of [[36, 71], [37, 71], [48, 64], [48, 65]]) M.put(x, GY + 1, z, B.HAY);
  for (let x = 17; x <= 63; x++) for (let z = 70; z <= 73; z++) if (M.get(x, GY, z) === B.TURF && !M.get(x, GY + 1, z)) M.put(x, GY, z, (x + z) % 5 ? B.PATH : B.GRAVEL);
  line(M, 37, GY + 1, 52, 44, 52, B.FENCE); M.put(40, GY + 1, 52, B.AIR);
  for (let k = 0; k < 90; k++) {
    const x = 28 + Math.floor(r() * 36), z = 3 + Math.floor(r() * 74);
    if (M.get(x, GY, z) !== B.TURF || M.get(x, GY + 1, z)) continue;
    M.put(x, GY + 1, z, r() < 0.6 ? B.TALL_GRASS : r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
  }
  boundary(w, 1);

  const fx = F.fx;
  return dressArena(w, r, finishCtf(w, {
    flag: F.flag, spawns: F.spawns, halls: F.halls, base: F.base,
    posts: [...F.posts, [56.5, GY + 5, 26.5], [56.5, GY + 5, 53.5]],
    lanes: {
      center: [[fx, Y + 1, 40], [fx + 4, Y + 1, 40], [22.5, Y + 1, 39.5], [33.5, GY + 1, 39.5], [40.5, GY + 1, 39.5], [46.5, GY + 1, 37.5], [55.5, GY + 1, 37.5], [62.5, GY + 1, 37.5]],
      north: [[fx, Y + 1, 40], [12.5, Y + 1, 31.5], [F.gx + 1.5, Y + 1, 14.5], [F.gx + 1.5, GY + 1, 7.5], [26.5, GY + 1, 7.5], [38.5, GY + 1, 8.5], [50.5, GY + 1, 8.5], [62.5, GY + 1, 7.5]],
      south: [[fx, Y + 1, 40], [12.5, Y + 1, 48.5], [F.gx + 1.5, Y + 1, 65.5], [F.gx + 1.5, GY + 1, 72.5], [26.5, GY + 1, 72.5], [38.5, GY + 1, 71.5], [50.5, GY + 1, 71.5], [62.5, GY + 1, 72.5]],
    },
    gy: GY, lowY: GY - 6,
    lobby: { x: 64, y: GY + 1, z: 37.5, yaw: 0 },
  }), { theme: 'medieval', bridges: 2, stairs: 1, pieces: { stalls: 2, yard: 1, watch: 1, lookout: 1, plaza: 1 } });
}
