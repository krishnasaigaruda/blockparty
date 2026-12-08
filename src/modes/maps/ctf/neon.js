// NEON HEIGHTS (CTF): two corporate HQ compounds at either end of a night
// city block. Each flag sits in the lobby of its HQ keep (doors front and
// sides, roof walk). The middle is a plaza around a giant holo-billboard,
// overlooked by two tall towers joined by a glass skybridge. The north route
// climbs onto an elevated highway; the south route drops into a subway
// underpass that runs under the plaza as a tunnel. Neon signs, lamp strips
// and street furniture everywhere; a wall of skyscrapers rings the map.
import { B, fill, clear, walls, flight, building, lampPost } from '../kit.js';
import { mirrorX, terrain, boundary, sandbags, finishCtf } from '../arena.js';
import { dressArena } from '../dress.js';
import { fort } from './fort.js';

const GY = 8, Y = 10;
const NEON = [B.FLUFF + 6, B.FLUFF + 4, B.FLUFF + 3, B.FLUFF + 2];

export default { id: 'neon', name: 'Neon Heights', sky: 'neon', fog: [55, 180], build };

function build(w, r) {
  const M = mirrorX(w);
  terrain(M, (x, z) => (Math.min(x, z, 79 - z) <= 1 ? GY + 16 : GY), (x, z, h) => [h > GY ? B.DARK_STONE : B.POLISHED, B.STONE]);
  // Skyline: lit windows on the ring of skyscrapers.
  for (let x = 0; x < 64; x++) for (let z = 0; z < 80; z++) {
    if (Math.min(x, z, 79 - z) !== 1) continue;
    for (let y = GY + 2; y <= GY + 15; y++) if (y % 3 !== 0 && (x + z + (y >> 2)) % 3 === 0) M.put(x, y, z, (x * 7 + y) % 11 === 0 ? NEON[(x + y) % 4] : B.LAMP);
  }

  // ---- Streets: dark asphalt, painted lines, sidewalks.
  const road = (x0, z0, x1, z1, alongX) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const mid = alongX ? (z === Math.floor((z0 + z1) / 2)) : (x === Math.floor((x0 + x1) / 2));
      const dash = alongX ? x % 4 < 2 : z % 4 < 2;
      M.put(x, GY, z, mid && dash ? B.YELLOW_TRIM : B.DARK_STONE);
    }
  };
  road(28, 35, 63, 44, true);
  road(28, 7, 63, 13, true);
  road(43, 14, 45, 65, false);
  for (let x = 28; x <= 63; x++) for (const z of [34, 45]) M.put(x, GY, z, B.STONE_TILES);

  // ---- HQ compound.
  const F = fort(M, { x0: 3, x1: 27, z0: 12, y: Y, gy: GY, style: 'keep', wall: B.DARK_STONE, cap: B.QUARTZ, floor: B.POLISHED, grid: B.LAMP, hall: B.QUARTZ, trim: B.POLISHED, keepMat: B.QUARTZ, roofMat: B.DARK_STONE, towerMat: B.DARK_STONE });
  for (let z = 14; z <= 30; z += 4) M.put(3, Y + 3, z, NEON[(z >> 2) % 4]);
  for (const z of [34, 45]) for (let y = Y + 2; y <= Y + 4; y++) M.put(F.fx + 5, y, z, B.LAMP);

  // ---- Plaza with the holo-billboard and a fountain ring.
  for (let x = 52; x <= 63; x++) for (let z = 28; z <= 51; z++) if (z < 35 || z > 44) M.put(x, GY, z, (x + z) % 2 ? B.STONE_TILES : B.QUARTZ);
  for (let x = 62; x <= 63; x++) for (let z = 38; z <= 41; z++) for (let y = GY + 1; y <= GY + 18; y++) {
    const band = y % 4;
    M.put(x, y, z, y <= GY + 2 ? B.DARK_STONE : band === 0 ? B.LAMP : band === 1 ? NEON[(y >> 2) % 4] : B.DARK_STONE);
  }
  for (let x = 58; x <= 63; x++) for (let z = 36; z <= 43; z++) if (x === 58 || z === 36 || z === 43) { M.put(x, GY + 1, z, B.SLAB_STONE); }
  for (let x = 59; x <= 61; x++) for (let z = 37; z <= 42; z++) M.put(x, GY, z, B.WATER);
  sandbags(M, 53, 31, 54, 31, GY + 1, B.DARK_STONE); sandbags(M, 53, 48, 54, 48, GY + 1, B.DARK_STONE);
  for (const [x, z] of [[50, 37], [50, 42], [56, 29], [56, 50]]) { M.put(x, GY + 1, z, B.CRATE); M.put(x, GY + 2, z, B.LAMP); }

  // ---- Buildings: arcade, noodle bar, and the two towers with a skybridge.
  const bld = (o) => building(M, r, { y: GY, floors: 2, fh: 5, floor: B.POLISHED, roof: 'flat', roofMat: B.DARK_STONE, parapet: B.QUARTZ, rail: B.IRON_BARS, ladderRoof: true, window: B.GLASS, ...o });
  const arcade = bld({ x0: 32, z0: 17, x1: 41, z1: 28, wall: B.DARK_STONE, trim: B.LAMP, doors: [[36, 28], [37, 28], [41, 22], [32, 22]] });
  const noodle = bld({ x0: 32, z0: 51, x1: 41, z1: 62, wall: B.RED_BRICK, trim: B.QUARTZ, doors: [[36, 51], [37, 51], [41, 57], [32, 57]] });
  const tower = (z0) => bld({ x0: 47, z0, x1: 52, z1: z0 + 8, floors: 3, wall: B.QUARTZ, trim: B.DARK_STONE, doors: [[49, z0 === 15 ? z0 + 8 : z0], [52, z0 + 4]] });
  const t1 = tower(15), t2 = tower(56);
  for (const z0 of [15, 56]) for (let y = GY + 1; y <= GY + 15; y += 5) for (let z = z0; z <= z0 + 8; z++) M.put(47, y + 4, z, NEON[(z + y) % 4]);
  // Glass skybridge between the north towers (straddles the centre line).
  fill(M, 53, GY + 15, 18, 63, GY + 15, 20, B.POLISHED);
  for (let x = 53; x <= 63; x++) { M.put(x, GY + 16, 17, B.PANE); M.put(x, GY + 16, 21, B.PANE); M.put(x, GY + 17, 17, B.PANE); M.put(x, GY + 17, 21, B.PANE); M.put(x, GY + 18, 19, B.LAMP); }
  for (let x = 53; x <= 63; x++) for (const z of [17, 21]) M.put(x, GY + 18, z, B.DARK_STONE);
  for (let x = 53; x <= 63; x++) for (const z of [18, 20]) M.put(x, GY + 18, z, B.DARK_STONE);
  for (const z of [18, 19, 20]) M.put(52, GY + 16, z, B.AIR);
  // Neon signs on the facades.
  const sign = (x, y0, z0, z1, c) => { for (let z = z0; z <= z1; z++) { M.put(x, y0, z, c); if ((z - z0) % 2 === 0) M.put(x, y0 + 1, z, c); } };
  sign(42, GY + 7, 19, 26, NEON[0]); sign(42, GY + 7, 53, 60, NEON[1]); sign(31, GY + 8, 20, 25, NEON[2]); sign(31, GY + 8, 54, 59, NEON[3]);

  // ---- North: the elevated highway (ramp up from the street).
  flight(M, 30, GY + 1, 9, 'e', 5, B.STAIRS_STONE, B.DARK_STONE, GY + 1, 3, 's');
  for (let x = 35; x <= 63; x++) for (let z = 8; z <= 12; z++) M.put(x, GY + 5, z, z === 8 || z === 12 ? B.QUARTZ : z === 10 && x % 4 < 2 ? B.YELLOW_TRIM : B.DARK_STONE);
  for (let x = 35; x <= 63; x++) for (const z of [8, 12]) M.put(x, GY + 6, z, x % 2 ? B.IRON_BARS : B.QUARTZ);
  for (let x = 38; x <= 63; x += 6) for (const z of [8, 12]) for (let y = GY + 1; y <= GY + 4; y++) M.put(x, y, z, B.PILLAR);
  for (const [x, z] of [[45, 10], [57, 9]]) { M.put(x, GY + 6, z, B.CRATE); M.put(x + 1, GY + 6, z, B.BARREL); }
  for (let x = 40; x <= 63; x += 8) { M.put(x, GY + 7, 8, B.LAMP); M.put(x, GY + 7, 12, B.LAMP); }

  // ---- South: subway underpass and tunnel.
  clear(M, 35, GY - 2, 67, 63, GY, 70);
  fill(M, 35, GY - 3, 67, 63, GY - 3, 70, B.DARK_STONE);
  for (let x = 35; x <= 63; x++) { M.put(x, GY - 3, 68, x % 4 < 2 ? B.YELLOW_TRIM : B.DARK_STONE); for (const z of [66, 71]) for (let y = GY - 2; y <= GY - 1; y++) M.put(x, y, z, x % 5 === 0 ? B.LAMP : B.STONE_TILES); }
  flight(M, 37, GY - 2, 67, 'w', 3, B.STAIRS_STONE, B.DARK_STONE, GY - 3, 4, 's');
  flight(M, 44, GY - 2, 67, 'n', 3, B.STAIRS_STONE, B.DARK_STONE, GY - 3, 3, 'e');
  fill(M, 50, GY, 66, 63, GY, 71, B.POLISHED);
  for (let x = 50; x <= 63; x += 4) for (const z of [67, 70]) M.put(x, GY - 1, z, B.LANTERN_HANG);
  for (let x = 36; x <= 49; x++) for (const z of [66, 71]) if (M.get(x, GY + 1, z) === B.AIR && x !== 44 && x !== 45 && x !== 46) M.put(x, GY + 1, z, B.IRON_BARS);

  // ---- Street furniture.
  for (const [x, z, d] of [[30, 33, 'e'], [42, 33, 'w'], [30, 46, 'e'], [42, 46, 'w'], [52, 14, 'n'], [52, 65, 's']]) lampPost(M, x, GY + 1, z, d, 4);
  for (const [x, z] of [[34, 37], [34, 42], [39, 39], [47, 36], [47, 43]]) { M.put(x, GY + 1, z, (x + z) % 2 ? B.BARREL : B.CRATE); }
  for (const [x, z] of [[35, 14], [38, 30], [36, 49], [39, 65]]) { M.put(x, GY + 1, z, B.CRATE_SMALL); M.put(x + 1, GY + 1, z, B.BARREL); }
  boundary(w, 1);

  const fx = F.fx;
  return dressArena(w, r, finishCtf(w, {
    flag: F.flag, spawns: F.spawns, halls: F.halls, base: F.base,
    posts: [...F.posts, [58.5, GY + 16, 19.5], ...arcade.posts.map((p) => [p.x, p.y, p.z]), ...noodle.posts.map((p) => [p.x, p.y, p.z]), ...t1.posts.map((p) => [p.x, p.y, p.z]), ...t2.posts.map((p) => [p.x, p.y, p.z])],
    lanes: {
      center: [[fx, Y + 1, 40], [fx + 4, Y + 1, 40], [22.5, Y + 1, 39.5], [30.5, GY + 1, 39.5], [40.5, GY + 1, 39.5], [48.5, GY + 1, 39.5], [55.5, GY + 1, 34.5], [62.5, GY + 1, 34.5]],
      north: [[fx, Y + 1, 40], [12.5, Y + 1, 31.5], [F.gx + 1.5, Y + 1, 14.5], [F.gx + 1.5, GY + 1, 8.5], [27.5, GY + 1, 10.5], [40.5, GY + 6, 10.5], [52.5, GY + 6, 10.5], [62.5, GY + 6, 10.5]],
      south: [[fx, Y + 1, 40], [12.5, Y + 1, 48.5], [F.gx + 1.5, Y + 1, 65.5], [F.gx + 1.5, GY + 1, 71.5], [30.5, GY + 1, 70.5], [40.5, GY - 2, 68.5], [50.5, GY - 2, 68.5], [62.5, GY - 2, 68.5]],
    },
    gy: GY, lowY: GY - 7,
    lobby: { x: 64, y: GY + 1, z: 33.5, yaw: 0 },
  }), { theme: 'neon', bridges: 2, stairs: 1, pieces: { parking: 2, stalls: 1, yard: 1, plaza: 1, tank: 1 } });
}
