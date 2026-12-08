// BRICKWATER TOWN: the classic Infection town, rebuilt. A grid of streets
// with shops and houses you can walk into (stairs, furniture, glass panes),
// awnings, balconies, rooftop plank bridges, a fountain plaza with railings,
// lamp posts, a churchyard with the zombie crypt, and a walled edge.
import { B, DIR, FACE, fill, clear, walls, ring, pattern, ladder, line, pillar, lampPost, tableSet, clutter, building, furnishHome, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';
import { tree } from '../../game/worldgen.js';

const WALLS = [B.GREEN_PLANKS, B.TERRACOTTA_BRICKS, B.SANDSTONE, B.WHITE_BRICKS, B.RED_BRICK, B.PLANKS, B.QUARTZ, B.BRICKS];
const TRIMS = [B.LOG_DARK, B.POLISHED, B.PLANKS_DARK, B.OAK_LOG];
const ROOFS = [B.ROOF, B.PLANKS_DARK, B.TERRACOTTA_BRICKS, B.ROOF, B.DARK_STONE];

export default {
  id: 'town',
  name: 'Brickwater Town',
  sky: 'day',
  fog: [70, 190],
  build,
};

function build(w, r) {
  const N = w.sx, M = N - 1, gy = 6;
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);
  fill(w, 0, gy, 0, M, gy, M, B.TURF);
  const posts = [], spawns = [];
  const BL = 24, RD = 6, O = 4, END = M - 4;  // block pitch, road width, first road, wall
  const isRoad = (v) => v >= O && v <= END && ((v - O) % BL + BL) % BL < RD;
  // Streets: cobble with polished curbs, gravel patches.
  for (let z = O; z <= END; z++) for (let x = O; x <= END; x++) {
    if (!isRoad(x) && !isRoad(z)) continue;
    const curbX = isRoad(x) && !isRoad(z) && (((x - O) % BL) === 0 || ((x - O) % BL) === RD - 1);
    const curbZ = isRoad(z) && !isRoad(x) && (((z - O) % BL) === 0 || ((z - O) % BL) === RD - 1);
    w.put(x, gy, z, curbX || curbZ ? B.POLISHED : (x * 7 + z * 13) % 11 === 0 ? B.GRAVEL : (x + z) % 2 ? B.COBBLE : B.STONE_TILES);
  }
  // Town wall with a rampart walk on top (crenels on the outer row only),
  // reached by framed ladders on the inner face.
  for (let i = 0; i <= M; i++) for (let y = gy + 1; y <= gy + 8; y++) {
    if (y === gy + 8 && i % 2) continue;
    const rows = y === gy + 8 ? [[i, 0], [i, M], [0, i], [M, i]] : [[i, 0], [i, M], [0, i], [M, i], [i, 1], [i, M - 1], [1, i], [M - 1, i]];
    for (const [x, z] of rows) w.put(x, y, z, y === gy + 7 ? B.POLISHED : y === gy + 1 ? B.COBBLE : B.BRICKS_MOSSY);
  }
  for (const c of [40, 88]) {
    for (const [x, z, f, ax] of [[2, c, 'e', 'z'], [M - 2, c, 'w', 'z'], [c, 2, 's', 'x'], [c, M - 2, 'n', 'x']]) {
      for (let y = gy + 1; y <= gy + 7; y++) {
        w.put(x, y, z, B.LADDER + FACE[f]);
        for (const k of [-1, 1]) w.put(ax === 'z' ? x : x + k, y, ax === 'z' ? z + k : z, B.POLISHED);
      }
      for (const k of [-1, 1]) w.put(ax === 'z' ? x : x + k, gy + 8, ax === 'z' ? z + k : z, B.LANTERN);
      const wx = f === 'e' ? 1 : f === 'w' ? M - 1 : x, wz = f === 's' ? 1 : f === 'n' ? M - 1 : z;
      posts.push({ x: wx + 0.5, y: gy + 8, z: wz + 0.5 });
    }
  }
  for (const c of [16, 64, 112]) for (const [x, z] of [[1, c], [M - 1, c], [c, 1], [c, M - 1]]) posts.push({ x: x + 0.5, y: gy + 8, z: z + 0.5 });
  // Blocks.
  const blocks = [];
  for (let bz = O + RD; bz <= END; bz += BL) for (let bx = O + RD; bx <= END; bx += BL) {
    const x1 = Math.min(bx + BL - RD - 1, END - 1), z1 = Math.min(bz + BL - RD - 1, END - 1);
    if (x1 - bx >= 8 && z1 - bz >= 8) blocks.push({ x0: bx, z0: bz, x1, z1, i: blocks.length });
  }
  const cols = Math.round(Math.sqrt(blocks.length));
  const plaza = blocks[Math.floor(blocks.length / 2)];
  const crypt = blocks[0];
  const crypt2 = blocks[blocks.length - 1];
  const zombieRooms = [];
  const flatRoofs = [];
  let towerSquare = null;
  for (const bk of blocks) {
    const { x0, z0, x1, z1 } = bk;
    if (bk === plaza) { buildPlaza(w, r, bk, gy, spawns, posts); continue; }
    if (bk === crypt || bk === crypt2) { zombieRooms.push(buildChurchyard(w, r, bk, gy, bk === crypt)); continue; }
    // The block north-west of the plaza is Clock Square (the tower goes in at the end).
    if (bk.i === 6 && blocks.length > 12) { towerSquare = bk; pattern(w, x0, gy, z0, x1, z1, (x, z) => ((x + z) % 2 ? B.STONE_TILES : B.COBBLE)); continue; }
    // Lots: split the block into 1..4 parcels with alleys.
    const wd = x1 - x0 + 1, dp = z1 - z0 + 1;
    const lots = [];
    const sx = wd >= 18 && r() < 0.75, sz = dp >= 18 && r() < 0.6;
    const hx = Math.floor(wd / 2), hz = Math.floor(dp / 2);
    for (const [a0, a1] of sx ? [[x0, x0 + hx - 2], [x0 + hx + 1, x1]] : [[x0, x1]]) {
      for (const [b0, b1] of sz ? [[z0, z0 + hz - 2], [z0 + hz + 1, z1]] : [[z0, z1]]) lots.push([a0, b0, a1, b1]);
    }
    for (const [lx0, lz0, lx1, lz1] of lots) {
      const shrink = r() < 0.35 ? 1 : 0;
      const X0 = lx0 + 1, Z0 = lz0 + 1 + shrink, X1 = lx1 - 1, Z1 = lz1 - 1;
      if (X1 - X0 < 5 || Z1 - Z0 < 5) { pocketGarden(w, r, lx0, lz0, lx1, lz1, gy); continue; }
      // Small footprints stay low (no skinny towers).
      const floors = Math.min(1 + Math.floor(r() * 3), X1 - X0 < 8 || Z1 - Z0 < 8 ? 2 : 3);
      const flat = r() < 0.5 || (X1 - X0 > 12 && Z1 - Z0 > 12);
      const wall = pick(r, WALLS), trim = pick(r, TRIMS);
      // Doors face the nearest street (north or south side of the lot) plus one side door.
      const front = lz0 === z0 ? Z0 : Z1, back = front === Z0 ? Z1 : Z0;
      const dx = X0 + 2 + Math.floor(r() * (X1 - X0 - 3));
      const doors = [[dx, front], [X0 + Math.floor((X1 - X0) / 2), back]];
      const b = building(w, r, {
        x0: X0, z0: Z0, x1: X1, z1: Z1, y: gy, floors, fh: 5, wall, trim, floor: pick(r, [B.PLANKS_DARK, B.PLANKS, B.STONE_TILES]),
        window: r() < 0.7 ? B.PANE : B.WINDOW, roof: flat ? 'flat' : 'gable', roofMat: flat ? B.STONE_TILES : pick(r, ROOFS), parapet: trim,
        doors, attic: !flat, webs: 0.3, furnish: furnishHome,
      });
      posts.push(...b.posts);
      if (flat) flatRoofs.push({ x0: X0, z0: Z0, x1: X1, z1: Z1, y: b.roofY + 1 });
      // Awning over the front door: plank slabs on fence posts.
      const out = front === Z0 ? -1 : 1;
      if (r() < 0.75) {
        for (let k = -1; k <= 1; k++) { w.put(dx + k, gy + 4, front + out, B.SLAB_PLANK); w.put(dx + k, gy + 4, front + out * 2, B.SLAB_PLANK); }
        w.put(dx - 1, gy + 1, front + out * 2, B.FENCE); w.put(dx - 1, gy + 2, front + out * 2, B.FENCE); w.put(dx - 1, gy + 3, front + out * 2, B.FENCE);
        w.put(dx + 1, gy + 1, front + out * 2, B.FENCE); w.put(dx + 1, gy + 2, front + out * 2, B.FENCE); w.put(dx + 1, gy + 3, front + out * 2, B.FENCE);
        w.put(dx, gy + 3, front + out, B.LANTERN_HANG);
      }
      // Balcony on the 2nd floor with fence railing and a door onto it.
      if (floors >= 2 && r() < 0.6) {
        const bx = X0 + 2 + Math.floor(r() * Math.max(1, X1 - X0 - 5));
        for (let k = 0; k < 3; k++) {
          w.put(bx + k, gy + 5, front + out, B.PLANKS_DARK);
          w.put(bx + k, gy + 6, front + out * 2, B.FENCE);
          w.put(bx + k, gy + 5, front + out * 2, B.PLANKS_DARK);
        }
        w.put(bx - 1, gy + 6, front + out, B.FENCE); w.put(bx + 3, gy + 6, front + out, B.FENCE);
        w.put(bx - 1, gy + 6, front + out * 2, B.FENCE); w.put(bx + 3, gy + 6, front + out * 2, B.FENCE);
        w.put(bx + 1, gy + 6, front, B.AIR); w.put(bx + 1, gy + 7, front, B.AIR);
        w.put(bx + 1, gy + 9, front + out, B.LANTERN_HANG);
      }
      // Flower boxes / barrels by the walls.
      if (r() < 0.5) clutter(w, r, X1 + 1 <= lx1 ? X1 + 1 : X0 - 1, gy + 1, Z0 + 1, 2);
    }
    dressBlock(w, r, bk, gy);
  }
  // Rooftop bridges between neighbouring flat roofs at the same height.
  for (let i = 0; i < flatRoofs.length; i++) for (let j = i + 1; j < flatRoofs.length; j++) {
    const a = flatRoofs[i], b = flatRoofs[j];
    if (a.y !== b.y) continue;
    // Side by side along x with a short gap.
    const gapX = b.x0 - a.x1 - 1, gapX2 = a.x0 - b.x1 - 1;
    const zo0 = Math.max(a.z0, b.z0) + 1, zo1 = Math.min(a.z1, b.z1) - 1;
    if (zo1 - zo0 >= 2 && (gapX > 0 && gapX <= 4 || gapX2 > 0 && gapX2 <= 4)) {
      const [lx, rx] = gapX > 0 ? [a.x1, b.x0] : [b.x1, a.x0];
      const zc = Math.floor((zo0 + zo1) / 2);
      for (let x = lx; x <= rx; x++) { w.put(x, a.y, zc, B.AIR); w.put(x, a.y, zc + 1, B.AIR); w.put(x, a.y - 1, zc, B.PLANKS); w.put(x, a.y - 1, zc + 1, B.PLANKS); if (x > lx && x < rx) { w.put(x, a.y, zc - 1, B.FENCE); w.put(x, a.y, zc + 2, B.FENCE); } }
      w.put(lx, a.y - 1, zc, B.STONE_TILES); w.put(rx, a.y - 1, zc, B.STONE_TILES);
    }
  }
  // Street lamps at crossings.
  for (let z = O; z <= END; z += BL) for (let x = O; x <= END; x += BL) {
    const cx = x + RD - 1, cz = z + RD - 1;
    if (isRoad(cx) && isRoad(cz) && w.get(cx, gy + 1, cz) === B.AIR) lampPost(w, cx, gy + 1, cz, 'w');
  }
  void cols; void DIR; void FACE; void clear; void walls; void ring; void ladder; void pillar; void tableSet; void line;
  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'medieval', pal: { tower: { wall: B.RED_BRICK, trim: B.WHITE_BRICKS, roof: B.STAIRS_DARK, roofTop: B.PLANKS_DARK, floor: B.PLANKS_DARK, window: B.WINDOW_WOOD, top: 'clock' } }, landmark: towerSquare ? { at: { x0: towerSquare.x0 + 3, z0: towerSquare.z0 + 3, y: gy + 1, rot: 0 } } : true, bridges: 3, stairs: 2, pieces: { stalls: 2, plaza: 1, parking: 2, watch: 1, yard: 2, lookout: 1 } }));
  if (towerSquare) {
    const { x0, z0, x1, z1 } = towerSquare;
    for (const [x, z] of [[x0 + 1, z0 + 1], [x1 - 1, z0 + 1], [x0 + 1, z1 - 1], [x1 - 1, z1 - 1]]) tree(w, x, gy + 1, z, r, { h: 4 });
    for (const [x, z, f] of [[x0 + 1, (z0 + z1) >> 1, 'e'], [x1 - 1, (z0 + z1) >> 1, 'w']]) w.put(x, gy + 1, z, B.BENCH_OAK + FACE[f]);
  }
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}

function buildPlaza(w, r, bk, gy, spawns, posts) {
  const { x0, z0, x1, z1 } = bk;
  pattern(w, x0, gy, z0, x1, z1, (x, z) => ((x + z) % 2 ? B.POLISHED : B.STONE_TILES));
  const cx = Math.floor((x0 + x1) / 2), cz = Math.floor((z0 + z1) / 2);
  // Fountain: quartz basin, railing, central column with water on top.
  for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) {
    const d = Math.max(Math.abs(x), Math.abs(z));
    // A gap in the middle of each side so anyone who falls in can climb out.
    if (d === 3 && (x === 0 || z === 0)) continue;
    if (d === 3) { w.put(cx + x, gy + 1, cz + z, B.QUARTZ); w.put(cx + x, gy + 2, cz + z, B.RAIL); }
    else w.put(cx + x, gy, cz + z, B.WATER);
  }
  for (let y = 1; y <= 3; y++) w.put(cx, gy + y, cz, B.QUARTZ);
  w.put(cx, gy + 4, cz, B.WATER);
  // Lamps, benches (chairs) and trees in the corners.
  for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) lampPost(w, cx + dx, gy + 1, cz + dz, dx < 0 ? 'e' : 'w');
  for (const [dx, dz, f] of [[-5, 0, 'e'], [5, 0, 'w'], [0, -5, 's'], [0, 5, 'n']]) { w.put(cx + dx, gy + 1, cz + dz, B.CHAIR + { e: 0, w: 1, s: 2, n: 3 }[f]); }
  tree(w, x0 + 1, gy + 1, z0 + 1, r, { h: 5 }); tree(w, x1 - 1, gy + 1, z1 - 1, r, { h: 5 });
  tree(w, x1 - 1, gy + 1, z0 + 1, r, { h: 5 }); tree(w, x0 + 1, gy + 1, z1 - 1, r, { h: 5 });
  // Market stalls.
  for (const [sx, sz] of [[x0 + 3, cz - 1], [x1 - 5, cz - 1]]) {
    for (const [px, pz] of [[sx, sz], [sx + 2, sz], [sx, sz + 2], [sx + 2, sz + 2]]) { w.put(px, gy + 1, pz, B.FENCE); w.put(px, gy + 2, pz, B.FENCE); }
    fill(w, sx, gy + 3, sz, sx + 2, gy + 3, sz + 2, B.FLUFF + Math.floor(r() * 4));
    w.put(sx + 1, gy + 1, sz + 1, B.TABLE); w.put(sx + 1, gy + 2, sz + 1, B.PUMPKIN);
  }
  for (let i = 0; i < 12; i++) spawns.push({ x: cx + Math.cos(i / 12 * Math.PI * 2) * 6 + 0.5, y: gy + 1, z: cz + Math.sin(i / 12 * Math.PI * 2) * 6 + 0.5, yaw: -i / 12 * Math.PI * 2 - Math.PI / 2 });
  posts.push({ x: cx + 0.5, y: gy + 1, z: cz - 5.5 });
}

// Churchyard with gravestones, dead trees, and the crypt the zombies rise from.
function buildChurchyard(w, r, bk, gy, west) {
  const { x0, z0, x1, z1 } = bk;
  pattern(w, x0, gy, z0, x1, z1, (x, z) => ((x * 3 + z * 5) % 7 === 0 ? B.PATH : B.TURF));
  ring(w, x0, gy + 1, z0, x1, z1, B.FENCE);
  const mx = Math.floor((x0 + x1) / 2), mz = Math.floor((z0 + z1) / 2);
  for (const [x, z] of [[mx, z0], [mx + 1, z0], [mx, z1], [mx + 1, z1], [x0, mz], [x1, mz], [x0, mz + 1], [x1, mz + 1]]) w.put(x, gy + 1, z, B.AIR);
  // Crypt: dark stone vault, two exits.
  const c0x = mx - 4, c1x = mx + 4, c0z = mz - 3, c1z = mz + 3;
  fill(w, c0x, gy, c0z, c1x, gy, c1z, B.DARK_STONE);
  walls(w, c0x, gy + 1, c0z, c1x, gy + 5, c1z, B.DARK_STONE);
  clear(w, c0x + 1, gy + 1, c0z + 1, c1x - 1, gy + 4, c1z - 1);
  fill(w, c0x, gy + 5, c0z, c1x, gy + 5, c1z, B.DARK_STONE);
  for (let x = c0x - 1; x <= c1x + 1; x++) { w.put(x, gy + 6, c0z - 1 + 0, B.SLAB_STONE); w.put(x, gy + 6, c1z, B.SLAB_STONE); }
  for (let y = gy + 1; y <= gy + 3; y++) { w.put(mx, y, c0z, B.AIR); w.put(mx + 1, y, c0z, B.AIR); w.put(mx, y, c1z, B.AIR); w.put(mx + 1, y, c1z, B.AIR); }
  for (const [x, z] of [[c0x + 1, c0z + 1], [c1x - 1, c0z + 1], [c0x + 1, c1z - 1], [c1x - 1, c1z - 1]]) w.put(x, gy + 4, z, B.COBWEB);
  w.put(mx, gy + 4, mz, B.LANTERN_HANG);
  for (const x of [c0x, c1x]) w.put(x, gy + 2, mz, B.IRON_BARS);
  // Gravestones.
  for (let k = 0; k < 14; k++) {
    const x = x0 + 2 + Math.floor(r() * (x1 - x0 - 3)), z = z0 + 2 + Math.floor(r() * (z1 - z0 - 3));
    if (x >= c0x - 1 && x <= c1x + 1 && z >= c0z - 1 && z <= c1z + 1) continue;
    if (Math.abs(x - mx) < 2 || Math.abs(z - mz) < 2) continue;
    w.put(x, gy + 1, z, r() < 0.6 ? B.SLAB_STONE : B.COBBLE);
  }
  tree(w, west ? x0 + 2 : x1 - 2, gy + 1, z0 + 2, r, { log: B.LOG_DARK, leaf: B.LEAF_AUTUMN, h: 5 });
  return { x0: c0x + 1, z0: c0z + 1, x1: c1x - 1, z1: c1z - 1, y: gy + 1 };
}

// Sidewalks round the block, planters / benches / barrels against blank
// walls (never in front of a door or an alley mouth), path stones and
// trees in the yards between the houses.
function dressBlock(w, r, bk, gy) {
  const { x0, z0, x1, z1 } = bk;
  const air = (x, y, z) => w.get(x, y, z) === B.AIR;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (w.get(x, gy, z) !== B.TURF) continue;
    const ring = x === x0 || x === x1 || z === z0 || z === z1;
    if (ring) w.put(x, gy, z, (x + z) % 2 ? B.STONE_TILES : B.POLISHED);
    else if ((x * 5 + z * 3) % 7 === 0) w.put(x, gy, z, B.PATH);
  }
  const cells = [];
  for (let x = x0 + 1; x < x1; x++) cells.push([x, z0], [x, z1]);
  for (let z = z0 + 1; z < z1; z++) cells.push([x0, z], [x1, z]);
  const wallAt = (cx, cz) => !air(cx, gy + 1, cz) && !air(cx, gy + 2, cz);
  for (const [x, z] of cells) {
    if (!air(x, gy + 1, z) || !air(x, gy + 2, z)) continue;
    const ix = x === x0 ? 1 : x === x1 ? -1 : 0, iz = z === z0 ? 1 : z === z1 ? -1 : 0;
    const sx = iz ? 1 : 0, sz = ix ? 1 : 0;
    if (!wallAt(x + ix, z + iz) || !wallAt(x + ix + sx, z + iz + sz) || !wallAt(x + ix - sx, z + iz - sz)) continue;
    if (r() > 0.2) continue;
    const out = ix === 1 ? 'w' : ix === -1 ? 'e' : iz === 1 ? 'n' : 's';
    const k = r();
    w.put(x, gy + 1, z, k < 0.35 ? B.HEDGE : k < 0.6 ? B.CHAIR + FACE[out] : k < 0.82 ? B.BARREL : B.CRATE_SMALL);
  }
  // Trees where the yard has room for a canopy (5x5 of open outdoor ground).
  const trees = [];
  const open = (cx, cz) => {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const g0 = w.get(cx + dx, gy, cz + dz);
      if ((g0 !== B.TURF && g0 !== B.PATH) || !air(cx + dx, gy + 1, cz + dz) || !air(cx + dx, gy + 4, cz + dz)) return false;
    }
    return true;
  };
  for (let z = z0 + 3; z <= z1 - 3; z++) for (let x = x0 + 3; x <= x1 - 3; x++) {
    if (trees.some(([tx, tz]) => Math.abs(tx - x) < 6 && Math.abs(tz - z) < 6) || !open(x, z) || r() > 0.5) continue;
    tree(w, x, gy + 1, z, r, { h: 4 + Math.floor(r() * 2), leaf: r() < 0.25 ? B.LEAF_AUTUMN : B.OAK_LEAF });
    trees.push([x, z]);
  }
}

// A lot too small for a house: a little garden with hedges, flowers, a bench and a tree.
function pocketGarden(w, r, lx0, lz0, lx1, lz1, gy) {
  const X0 = lx0 + 1, Z0 = lz0 + 1, X1 = lx1 - 1, Z1 = lz1 - 1;
  if (X1 < X0 || Z1 < Z0) return;
  const cx = Math.floor((X0 + X1) / 2), cz = Math.floor((Z0 + Z1) / 2);
  const along = X1 - X0 >= Z1 - Z0;
  for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) {
    w.put(x, gy, z, (x + z) % 3 ? B.TURF : B.PATH);
    const side = along ? (z === Z0 || z === Z1) : (x === X0 || x === X1);
    const mid = along ? Math.abs(x - cx) <= 1 : Math.abs(z - cz) <= 1;
    if (side && !mid) w.put(x, gy + 1, z, B.HEDGE);
    else if (!side && r() < 0.18 && (x !== cx || z !== cz)) w.put(x, gy + 1, z, pick(r, [B.FLOWER_RED, B.FLOWER_YELLOW, B.TALL_GRASS, B.FERN]));
  }
  if (X1 - X0 >= 4 && Z1 - Z0 >= 4) tree(w, cx, gy + 1, cz, r, { h: 4 });
  else w.put(cx, gy + 1, cz, B.HEDGE);
  const bx = along ? X0 + 1 : cx + 1, bz = along ? cz + 1 : Z0 + 1;
  if (w.get(bx, gy + 1, bz) !== B.OAK_LOG) w.put(bx, gy + 1, bz, B.CHAIR + (along ? FACE.e : FACE.s));
}
