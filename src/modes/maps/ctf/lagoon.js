// CORAL LAGOON (CTF): two palm-island forts across a warm, shallow lagoon.
// Each flag stands in the courtyard of a timber-walled island fort. The
// middle is a sand island with a beached shipwreck (walk through the hull or
// climb onto its broken decks); the north route follows a boardwalk with
// stilt huts and a little islet; the south route wades across the coral reef
// past a lifeguard tower and a sandbar. Everywhere else is knee-deep water.
import { B, fill, clear, ladder, flight } from '../kit.js';
import { tree } from '../../../game/worldgen.js';
import { mirrorX, terrain, boundary, sandbags, finishCtf } from '../arena.js';
import { dressArena } from '../dress.js';
import { fort } from './fort.js';

const GY = 8;               // shallows: sea floor GY - 2, water at GY - 1
const IG = GY + 1;          // base island ground
const Y = IG + 2;           // fort plateau
const cheb = (x, z, x0, x1, z0, z1) => Math.max(x0 - x, 0, x - x1, z0 - z, 0, z - z1);

export default { id: 'lagoon', name: 'Coral Lagoon', sky: 'day', fog: [75, 220], build };

function build(w, r) {
  const M = mirrorX(w);
  const hf = (x, z) => {
    const e = Math.min(x, z, 79 - z);
    if (e <= 1) return GY + 6;
    let h = GY - 2;
    h = Math.max(h, IG - cheb(x, z, 2, 31, 7, 72));
    h = Math.max(h, GY - cheb(x, z, 52, 63, 31, 48));
    h = Math.max(h, GY - Math.max(0, Math.round(Math.hypot(x - 49, z - 16)) - 2));
    h = Math.max(h, GY - Math.max(0, Math.round(Math.hypot(x - 44, z - 67)) - 2));
    return h;
  };
  terrain(M, hf, (x, z, h) => (h > GY + 1 ? [B.SANDSTONE, B.SANDSTONE] : h === IG && x < 27 ? [B.TURF, B.SAND] : h <= GY - 2 ? [(x * 3 + z * 5) % 7 === 0 ? B.GRAVEL : B.SAND, B.SAND] : [B.SAND, B.SAND]));
  for (let x = 2; x < 64; x++) for (let z = 2; z < 78; z++) if (hf(x, z) <= GY - 2) M.put(x, GY - 1, z, B.WATER);
  // Coral on the lagoon floor (under the water).
  for (let k = 0; k < 120; k++) {
    const x = 33 + Math.floor(r() * 31), z = 3 + Math.floor(r() * 74);
    if (hf(x, z) > GY - 2) continue;
    M.put(x, GY - 2, z, [B.FLUFF + 6, B.FLUFF + 4, B.FLUFF + 3, B.PRISM][Math.floor(r() * 4)]);
  }

  // ---- The island fort.
  const F = fort(M, { x0: 3, x1: 27, z0: 13, y: Y, gy: IG, style: 'court', wall: B.OAK_LOG, cap: B.PLANKS_DARK, floor: B.PLANKS, grid: B.SANDSTONE, hall: B.SANDSTONE, trim: B.PLANKS_DARK, towerMat: B.OAK_LOG });
  for (const [x, z] of [[30, 20], [30, 59], [31, 30], [31, 49], [5, 9], [20, 9], [5, 70], [20, 70]]) tree(M, x, IG + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.OAK_LEAF, h: 6 + Math.floor(r() * 2) });
  // Beach umbrellas and loungers.
  for (const [x, z, c] of [[29, 26, 6], [29, 53, 4]]) {
    for (let y = IG + 1; y <= IG + 3; y++) M.put(x, y, z, B.FENCE);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) M.put(x + dx, IG + 4, z + dz, B.FLUFF + c);
    M.put(x + 1, IG + 1, z + 1, B.SLAB_PLANK);
  }

  // ---- Centre: sand island and the beached shipwreck.
  for (let x = 55; x <= 63; x++) for (const z of [34, 45]) for (let y = GY + 1; y <= GY + 3; y++) {
    if ((x === 57 || x === 61) && y > GY + 1) continue;           // broken planks
    M.put(x, y, z, y === GY + 3 ? B.PLANKS : B.PLANKS_DARK);
  }
  for (let z = 34; z <= 45; z++) for (let y = GY + 1; y <= GY + 3; y++) if (z < 38 || z > 41) M.put(55, y, z, B.PLANKS_DARK);
  fill(M, 56, GY, 35, 63, GY, 44, B.PLANKS_DARK);
  for (const [za, zb] of [[35, 37], [42, 44]]) fill(M, 59, GY + 3, za, 63, GY + 3, zb, B.PLANKS);
  flight(M, 56, GY + 1, 35, 'e', 3, B.STAIRS_PLANK, B.PLANKS_DARK, GY + 1);
  flight(M, 56, GY + 1, 44, 'e', 3, B.STAIRS_PLANK, B.PLANKS_DARK, GY + 1);
  for (let y = GY + 4; y <= GY + 10; y++) M.put(63, y, 36, B.LOG_DARK);
  for (let z = 33; z <= 39; z++) M.put(63, GY + 9, z, z === 36 ? B.LOG_DARK : B.FENCE);
  for (let y = GY + 5; y <= GY + 8; y++) M.put(62, y, 36, B.FLUFF + 5);
  for (const [x, z] of [[58, 39], [60, 41], [62, 38]]) M.put(x, GY + 1, z, (x + z) % 2 ? B.CRATE : B.BARREL);
  M.put(58, GY + 2, 39, B.CHEST_SMALL);
  for (const [x, z] of [[53, 32], [53, 47]]) tree(M, x, GY + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.OAK_LEAF, h: 7 });
  sandbags(M, 50, 37, 50, 38, GY, B.SANDSTONE); sandbags(M, 50, 41, 50, 42, GY, B.SANDSTONE);

  // ---- North: boardwalk with stilt huts.
  for (let x = 31; x <= 63; x++) for (let z = 10; z <= 12; z++) M.put(x, GY, z, x % 5 === 0 ? B.PLANKS_DARK : B.PLANKS);
  for (let x = 32; x <= 63; x += 4) for (const z of [10, 12]) for (let y = GY - 2; y < GY; y++) M.put(x, y, z, B.LOG_DARK);
  for (let x = 33; x <= 63; x += 2) if (x % 6 !== 3) { M.put(x, GY + 1, 9, B.FENCE); M.put(x, GY + 1, 13, B.FENCE); }
  for (const [x0, door] of [[38, 40], [54, 56]]) {
    fill(M, x0, GY, 4, x0 + 4, GY, 8, B.PLANKS);
    for (const [px, pz] of [[x0, 4], [x0 + 4, 4], [x0, 8], [x0 + 4, 8]]) for (let y = GY - 2; y <= GY + 3; y++) M.put(px, y, pz, B.LOG_DARK);
    for (let x = x0; x <= x0 + 4; x++) for (let z = 4; z <= 8; z++) {
      const edge = x === x0 || x === x0 + 4 || z === 4 || z === 8;
      if (edge && M.get(x, GY + 1, z) !== B.LOG_DARK) { M.put(x, GY + 1, z, B.PLANKS); M.put(x, GY + 2, z, (x + z) % 2 ? B.PANE : B.PLANKS); M.put(x, GY + 3, z, B.PLANKS); }
      M.put(x, GY + 4, z, B.HAY);
    }
    M.put(door, GY + 1, 8, B.AIR); M.put(door, GY + 2, 8, B.AIR); M.put(door, GY + 1, 9, B.AIR);
    M.put(x0 + 1, GY + 1, 5, B.BARREL); M.put(x0 + 3, GY + 3, 6, B.LANTERN_HANG);
  }
  tree(M, 49, GY + 1, 16, r, { log: B.JUNGLE_LOG, leaf: B.OAK_LEAF, h: 6 });

  // ---- South: reef rocks, coral heads, a lifeguard tower, the sandbar.
  for (const [x, z, hh] of [[36, 62], [39, 72], [47, 60], [52, 73], [57, 63], [58, 70]].map(([x, z], i) => [x, z, 1 + (i % 2)])) {
    for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 1; dz++) for (let y = GY - 1; y <= GY - 1 + hh; y++) M.put(x + dx, y, z + dz, (dx + dz + y) % 3 === 0 ? B.MOSS : B.COBBLE);
    M.put(x, GY + hh, z, B.FLUFF + [6, 4, 3][(x + z) % 3]);
  }
  for (const [px, pz] of [[50, 65], [52, 65], [50, 67], [52, 67]]) for (let y = GY - 1; y <= GY + 4; y++) M.put(px, y, pz, B.OAK_LOG);
  fill(M, 50, GY + 5, 65, 52, GY + 5, 67, B.PLANKS);
  for (let x = 50; x <= 52; x++) for (const z of [65, 67]) M.put(x, GY + 6, z, B.FENCE);
  for (let y = GY - 1; y <= GY + 4; y++) M.put(51, y, 67, B.PLANKS);
  ladder(M, 51, 66, GY - 1, GY + 5, 'n');
  for (const [x, z] of [[50, 65], [52, 65], [50, 67], [52, 67]]) for (let y = GY + 6; y <= GY + 7; y++) M.put(x, y, z, B.FENCE);
  fill(M, 50, GY + 8, 65, 52, GY + 8, 67, B.FLUFF + 3);
  M.put(43, GY + 1, 66, B.CRATE); M.put(45, GY + 1, 68, B.BARREL);
  boundary(w, 1);

  const fx = F.fx;
  return dressArena(w, r, finishCtf(w, {
    flag: F.flag, spawns: F.spawns, halls: F.halls, base: F.base,
    posts: [...F.posts, [61.5, GY + 4, 36.5], [52.5, GY + 6, 66.5]],
    lanes: {
      center: [[fx, Y + 1, 40], [fx + 4, Y + 1, 40], [22.5, Y + 1, 39.5], [31.5, IG + 1, 39.5], [39.5, GY - 1, 39.5], [47.5, GY - 1, 39.5], [53.5, GY + 1, 39.5], [58.5, GY + 1, 39.5], [62.5, GY + 1, 39.5]],
      north: [[fx, Y + 1, 40], [18.5, Y + 1, 30.5], [F.gx + 1.5, Y + 1, 15.5], [F.gx + 1.5, IG + 1, 9.5], [27.5, IG + 1, 11.5], [34.5, GY + 1, 11.5], [46.5, GY + 1, 11.5], [56.5, GY + 1, 11.5], [62.5, GY + 1, 11.5]],
      south: [[fx, Y + 1, 40], [18.5, Y + 1, 49.5], [F.gx + 1.5, Y + 1, 64.5], [F.gx + 1.5, IG + 1, 70.5], [27.5, IG + 1, 68.5], [35.5, GY - 1, 67.5], [44.5, GY + 1, 67.5], [54.5, GY - 1, 69.5], [62.5, GY - 1, 66.5]],
    },
    gy: GY, lowY: GY - 6,
    lobby: { x: 64, y: GY + 1, z: 39.5, yaw: 0 },
  }), { theme: 'tropical', bridges: 2, stairs: 1, pieces: { watch: 2, yard: 1, stalls: 1, lookout: 1 } });
}
