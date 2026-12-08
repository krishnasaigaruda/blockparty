// Bed Wars middle landmarks: one big build per map in the middle island, each
// with ladders, floors and jump pads so fights happen above and below. Every
// builder paints its own core in the middle of the big middle island and
// returns { golds: [spot, spot] } (open floor spots; the layout decides what
// goes there). Coordinates are relative to the map centre; the
// centre cell itself always stays walkable at ground level (bots use it as a
// stepping stone).
import { B } from '../../engine/world/blocks.js';
import { TOP, C, faceOf, rockBody, blob, palm, lampPost } from './bwkit.js';

// Put relative to the map centre (y relative to TOP).
const P = (w) => (dx, y, dz, id) => w.put(C + dx, TOP + y, C + dz, id);
const spot = (dx, dz) => ({ x: C + dx + 0.5, y: TOP + 1, z: C + dz + 0.5 });
const AX = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DG = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

// The middle island: a blob with a floor painted by fn(dx, dz, d).
function midIsland(w, r, rx, rz, fn, soil = B.STONE, rock = B.STONE) {
  const cells = blob(C, C, rx, rz, r, B.STONE_TILES, 0.8);
  rockBody(w, r, cells, TOP, soil, rock, 1.0);
  for (const k of cells.keys()) {
    const [x, z] = k.split(',').map(Number);
    const dx = x - C, dz = z - C;
    w.put(x, TOP, z, fn(dx, dz, Math.hypot(dx / rx, dz / rz)));
  }
  return cells;
}

// A ladder column at (dx, dz) from y0 to y1 whose front points (fx, fz).
function ladder(w, dx, dz, y0, y1, fx, fz) {
  for (let y = y0; y <= y1; y++) w.put(C + dx, TOP + y, C + dz, B.LADDER + faceOf(fx, fz));
}

// Pyramid roof of stairs over a square of half-size n at height y, capped.
function pyramid(w, cx, cz, y, n, stair, cap) {
  for (let k = 0; k <= n; k++) {
    const m = n - k;
    for (let dz = -m; dz <= m; dz++) for (let dx = -m; dx <= m; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== m) continue;
      const f = m === 0 ? null : Math.abs(dx) >= Math.abs(dz) ? faceOf(-Math.sign(dx), 0) : faceOf(0, -Math.sign(dz));
      w.put(C + cx + dx, TOP + y + k, C + cz + dz, f == null ? cap : stair + f);
    }
  }
}

// ------------------------------------------------------------ Hearth Keep (Skyhearth Isles)

// A white stone castle keep: arched gates on all four sides, a second floor
// (jump pads and ladders), walkable battlements, a tall central tower with a
// lookout and four corner turrets with pointed roofs. The two Gold generators
// sit inside the keep.
export function hearthKeep(w, r) {
  const put = P(w);
  midIsland(w, r, 12.5, 12.5, (dx, dz, d) => (d > 0.86 ? B.MOSS : d > 0.78 ? B.POLISHED : Math.abs(dx) <= 1 || Math.abs(dz) <= 1 ? B.CHALK_TILES : B.STONE_TILES));
  const WALL = B.CHALK_BRICKS, TRIM = B.CHALK_CHISELED, ROOF = B.STAIRS_SLATE_BRICK, CAP = B.SLATE;
  // Keep walls (|d| = 4), gates on the axes.
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m < 4) { for (let y = 1; y <= 8; y++) put(dx, y, dz, B.AIR); continue; }
    const t = Math.abs(dx) === 4 ? Math.abs(dz) : Math.abs(dx);
    for (let y = 1; y <= 8; y++) {
      let id = (y === 1 || y === 5) ? TRIM : WALL;
      if (t <= 1 && y <= 3) id = B.AIR;
      if (t === 0 && y === 4) id = B.AIR;
      if (t === 0 && (y === 6 || y === 7)) id = B.IRON_BARS;
      if (t === 3 && (y === 2 || y === 3)) id = B.IRON_BARS;
      put(dx, y, dz, id);
    }
  }
  // Second floor at y 5 with holes over the jump pads and the ladders.
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) put(dx, 5, dz, B.PLANKS_DARK);
  for (const [dx, dz] of [[2, 2], [-2, -2]]) { put(dx, 5, dz, B.AIR); put(dx, 0, dz, B.JUMP_PAD); }
  ladder(w, -3, 3, 1, 6, 1, 0);
  ladder(w, 3, -3, 1, 6, -1, 0);
  for (const [dx, dz] of [[0, 3], [0, -3], [3, 0], [-3, 0]]) put(dx, 4, dz, B.LANTERN_HANG);
  // Gold generators on the ground floor, banners on the inner walls.
  const golds = [[2, 0], [-2, 0]].map(([dx, dz]) => { put(dx, 0, dz, B.DIAMOND_GEN); return spot(dx, dz); });
  for (const [dx, dz, b] of [[0, 3, B.BANNER_RED], [0, -3, B.BANNER_BLUE]]) put(dx, 8, dz, b + faceOf(0, -Math.sign(dz)));
  // Upstairs: tables and crates.
  put(-2, 6, 2, B.TABLE_DARK); put(-1, 6, 2, B.CHAIR_DARK + faceOf(-1, 0)); put(2, 6, -2, B.BARREL); put(2, 6, -1, B.CRATE);
  // Roof (y 9) with a one-block overhang and crenellations.
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    put(dx, 9, dz, m === 5 ? TRIM : B.STONE_TILES);
    if (m === 5) put(dx, 10, dz, (dx + dz) % 2 ? WALL : B.AIR);
  }
  ladder(w, 3, 3, 6, 10, -1, 0);
  // Central tower: hollow 3x3 from the roof to y 17, door on the roof, ladder
  // inside, a crenellated lookout and a pointed roof with a flag.
  for (let y = 10; y <= 17; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dz) continue;
    put(dx, y, dz, y === 13 && (dx === 0 || dz === 0) ? B.GLASS : WALL);
  }
  put(0, 10, 1, B.AIR); put(0, 11, 1, B.AIR);
  ladder(w, 0, 0, 10, 19, 0, 1);
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (dx || dz) put(dx, 18, dz, m === 2 ? TRIM : B.STONE_TILES);
    if (m === 2) put(dx, 19, dz, Math.abs(dx) === 2 && Math.abs(dz) === 2 ? WALL : B.FENCE);
  }
  for (const [dx, dz] of DG) for (let y = 20; y <= 21; y++) put(dx * 2, y, dz * 2, B.FENCE);
  pyramid(w, 0, 0, 22, 2, ROOF, CAP);
  for (let y = 25; y <= 27; y++) put(0, y, 0, B.FENCE);
  put(1, 27, 0, B.FLUFF + 3); put(2, 27, 0, B.FLUFF + 3); put(1, 26, 0, B.FLUFF + 3);
  put(0, 21, 0, B.LANTERN_HANG);
  // Corner turrets with cone roofs.
  for (const [sx, sz] of DG) {
    const cx = sx * 5, cz = sz * 5;
    for (let y = 1; y <= 11; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const corner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
      put(cx + dx, y, cz + dz, corner ? TRIM : y % 4 === 3 && !dx !== !dz ? B.IRON_BARS : WALL);
    }
    pyramid(w, cx, cz, 12, 1, ROOF, CAP);
    put(cx, 14, cz, B.FENCE); put(cx, 15, cz, B.LANTERN);
  }
  // Lantern posts on the outer ring between the lanes and banners at gates.
  for (const [sx, sz] of DG) lampPost(w, C + sx * 8, TOP + 1, C + sz * 8, 3, B.FENCE_DARK, B.LANTERN);
  for (const [ax, az] of AX) for (const s of [-1, 1]) {
    const x = ax * 5 + (az ? s * 2 : 0), z = az * 5 + (ax ? s * 2 : 0);
    put(x, 4, z, B.LANTERN_HANG); put(x, 5, z, TRIM);
  }
  return { golds };
}

// ------------------------------------------------------------ Twin Spires (Twinspire Rift)

// Two dark marble spires north and south of the middle, each with a balcony
// (jump pads up), floors inside (ladder) and a pointed roof, joined at y 12 by
// a railed sky bridge over the middle. Gold generators east and west.
export function twinSpires(w, r) {
  const put = P(w);
  midIsland(w, r, 11.5, 10, (dx, dz, d) => (d > 0.82 ? B.TURF : d > 0.72 ? B.POLISHED_DARK : (Math.abs(dx) + Math.abs(dz)) % 4 === 0 ? B.MARBLE_TILES : B.STONE_TILES));
  const WALL = B.MARBLE_BRICKS, EDGE = B.DARK_PILLAR, ROOF = B.STAIRS_DARK_BRICK, GLOW = B.SEA_LAMP;
  for (const s of [-1, 1]) {
    const cz = s * 6;
    for (let y = 1; y <= 18; y++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m < 2) { put(dx, y, cz + dz, B.AIR); continue; }
      const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
      let id = corner ? EDGE : y % 6 === 0 ? B.DARK_BRICKS : WALL;
      if (!corner && (dx === 0 || dz === 0) && y % 6 >= 2 && y % 6 <= 4) id = B.GLASS_PURPLE;
      put(dx, y, cz + dz, id);
    }
    // Door toward the middle, doors onto the balcony and the bridge.
    for (let y = 1; y <= 3; y++) put(0, y, cz - s * 2, B.AIR);
    for (const dx of [-2, 2]) for (const y of [7, 8]) put(dx, y, cz, B.AIR);
    for (const y of [13, 14]) put(0, y, cz - s * 2, B.AIR);
    // Floors inside at y 6 and 12, ladder up the back wall.
    for (const y of [6, 12]) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) put(dx, y, cz + dz, B.PLANKS_DARK);
    ladder(w, 0, cz + s, 1, 13, 0, -s);
    put(0, 5, cz, B.LANTERN_HANG); put(0, 11, cz, B.LANTERN_HANG); put(0, 17, cz, B.LANTERN_HANG);
    // Balcony ring at y 6 with a rail, jump pads beside it.
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== 3) continue;
      put(dx, 6, cz + dz, B.DARK_BRICKS);
      if (!(Math.abs(dx) === 3 && dz === 0)) put(dx, 7, cz + dz, B.FENCE_DARK);
    }
    for (const dx of [-4, 4]) put(dx, 0, cz, B.JUMP_PAD);
    // Pointed roof with a glowing tip.
    pyramid(w, 0, cz, 19, 3, ROOF, B.DARK_BRICKS);
    put(0, 23, cz, B.FENCE); put(0, 24, cz, GLOW); put(0, 25, cz, B.DIAMOND_BLOCK);
    for (const [dx, dz] of DG) put(dx * 3, 18, cz + dz * 3, GLOW);
  }
  // The sky bridge (y 12) with rails and lanterns hanging underneath.
  for (let dz = -3; dz <= 3; dz++) {
    for (let dx = -1; dx <= 1; dx++) put(dx, 12, dz, dx === 0 ? B.MARBLE_TILES : B.DARK_BRICKS);
    for (const dx of [-2, 2]) put(dx, 13, dz, B.FENCE_DARK);
    put(-2, 12, dz, B.DARK_BRICKS); put(2, 12, dz, B.DARK_BRICKS);
  }
  for (const dz of [-2, 0, 2]) put(0, 11, dz, B.LANTERN_HANG);
  for (const dz of [-3, 3]) for (const dx of [-2, 2]) put(dx, 11, dz, B.STAIRS_DARK_BRICK + faceOf(0, -Math.sign(dz)));
  // Gold generators east and west, cover walls and lamp posts.
  const golds = [[6, 0], [-6, 0]].map(([dx, dz]) => { put(dx, 0, dz, B.DIAMOND_GEN); return spot(dx, dz); });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let k = 0; k < 3; k++) put(sx * (5 + k), 1, sz * 3, k === 1 ? B.SLAB_STONE : B.WALL_STONE_TILE ?? B.FENCE);
    lampPost(w, C + sx * 9, TOP + 1, C + sz * 4, 3, B.FENCE_DARK, GLOW);
  }
  return { golds };
}

// ------------------------------------------------------------ Elder Tree (Eightfold Reach)

// A giant tree: a hollow trunk you can walk through, root flares, a ring deck
// at y 6 (ladders and jump pads), a higher lookout ring inside the canopy,
// branches and lanterns hanging from the leaves.
export function elderTree(w, r) {
  const put = P(w);
  midIsland(w, r, 12.5, 12.5, (dx, dz, d) => (d > 0.84 ? B.MOSS : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? B.PATH : d < 0.42 ? B.PODZOL : B.MOSS), B.MUD);
  const LOG = B.WALNUT_LOG, PLANK = B.WALNUT_PLANKS, LEAF = B.OAK_LEAF;
  // Trunk 3x3 up to y 21, hollow at the base with doorways east and west.
  for (let y = 1; y <= 21; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) put(dx, y, dz, LOG);
  for (let y = 1; y <= 2; y++) for (let dx = -1; dx <= 1; dx++) put(dx, y, 0, B.AIR);
  put(0, 3, 0, B.LANTERN_HANG);
  // Root flares on the diagonals.
  for (const [sx, sz] of DG) { put(sx * 2, 1, sz * 2, LOG); put(sx * 2, 2, sz * 2, LOG); put(sx * 3, 1, sz * 3, LOG); put(sx * 2, 1, sz, LOG); put(sx, 1, sz * 2, LOG); }
  // Ring deck at y 6 on four log posts, railing, ladders up the trunk.
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m < 2) continue;
    put(dx, 6, dz, PLANK);
    if (m === 4 && !(Math.abs(dx) <= 1 || Math.abs(dz) <= 1)) put(dx, 7, dz, B.FENCE_WALNUT);
  }
  for (const [sx, sz] of DG) for (let y = 1; y <= 5; y++) put(sx * 4, y, sz * 4, LOG);
  ladder(w, 0, 2, 1, 7, 0, 1);
  ladder(w, 0, -2, 1, 7, 0, -1);
  for (const [dx, dz] of [[5, 2], [-5, -2], [2, -5], [-2, 5]]) put(dx, 0, dz, B.JUMP_PAD);
  for (const [sx, sz] of DG) put(sx * 3, 5, sz * 3, B.LANTERN_HANG);
  // Lookout ring at y 12, ladder from the deck.
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m < 2) continue;
    put(dx, 12, dz, PLANK);
    if (m === 3 && !(dx === 0 || dz === 0)) put(dx, 13, dz, B.FENCE_WALNUT);
  }
  ladder(w, 2, 0, 7, 13, 1, 0);
  // Branches on the diagonals at y 10 and y 15, out to the canopy.
  for (const [sx, sz] of DG) for (let k = 2; k <= 6; k++) put(sx * k, k < 4 ? 9 + k - 2 : 11, sz * k, LOG);
  for (const [ax, az] of AX) for (let k = 2; k <= 6; k++) put(ax * k, 15 + (k > 4 ? 1 : 0), az * k, LOG);
  // Canopy: an ellipsoid of leaves from y 15 to 23, lanterns underneath.
  for (let y = 15; y <= 23; y++) for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) {
    const e = (dx / 8) ** 2 + (dz / 8) ** 2 + ((y - 19) / 4.2) ** 2;
    if (e > 1 || (e > 0.8 && ((dx * 7 + dz * 13 + y * 5) % 9 === 0))) continue;
    if (Math.max(Math.abs(dx), Math.abs(dz)) <= 3 && y <= 15) continue;   // headroom over the lookout
    if (!w.get(C + dx, TOP + y, C + dz)) put(dx, y, dz, LEAF);
  }
  for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, -4], [4, -4], [-4, 4]]) {
    let y = 15;
    while (y < 22 && !w.get(C + dx, TOP + y, C + dz)) y++;
    put(dx, y - 1, dz, B.LANTERN_HANG);
  }
  // Gold generators on the diagonals with mushroom rings.
  const golds = [[7, 7], [-7, -7]].map(([dx, dz]) => { put(dx, 0, dz, B.DIAMOND_GEN); return spot(dx, dz); });
  for (const [dx, dz] of [[7, -7], [-7, 7]]) { put(dx, 1, dz, B.CAP_RED); put(dx + Math.sign(dx), 1, dz, B.MUSHROOM); put(dx, 1, dz + Math.sign(dz), B.MUSHROOM); }
  return { golds };
}

// ------------------------------------------------------------ Lighthouse (Lantern Ring)

// A red and white striped lighthouse: doors on all sides, a balcony at y 6
// (jump pads), a ladder to the gallery at y 20 and a glowing lamp room under
// a domed cap. A ring of paper lantern posts around the base.
export function lighthouse(w, r) {
  const put = P(w);
  midIsland(w, r, 12.5, 12.5, (dx, dz, d) => (d > 0.85 ? B.TURF : d > 0.75 ? B.CHALK_BRICKS : ((Math.round(Math.hypot(dx, dz))) % 3 === 0 ? B.CHALK_TILES : B.STONE_TILES)));
  const circ = (dx, dz) => Math.hypot(dx, dz);
  for (let y = 1; y <= 20; y++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const d = circ(dx, dz);
    if (d <= 2.3) { put(dx, y, dz, B.AIR); continue; }
    if (d > 3.3) continue;
    const band = Math.floor((y - 1) / 4) % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE;
    let id = y <= 2 ? B.CHALK_BRICKS : band;
    if ((dx === 0 || dz === 0) && y % 4 === 3 && y > 4) id = B.GLASS;
    put(dx, y, dz, id);
  }
  for (const [ax, az] of AX) for (let y = 1; y <= 3; y++) put(ax * 3, y, az * 3, B.AIR);
  ladder(w, 0, -2, 1, 21, 0, 1);
  put(0, 10, 0, B.LANTERN_HANG);
  // Balcony at y 6 with doors out, railing, jump pads beside it.
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const d = circ(dx, dz);
    if (d > 3.3 && d <= 4.6) { put(dx, 6, dz, B.CHALK_BRICKS); if (d > 3.9) put(dx, 7, dz, B.FENCE); }
  }
  for (const [ax, az] of AX) { put(ax * 3, 7, az * 3, B.AIR); put(ax * 3, 8, az * 3, B.AIR); put(ax * 4, 7, az * 4, B.AIR); }
  for (const [dx, dz] of [[6, 2], [-6, -2], [2, -6], [-2, 6]]) put(dx, 0, dz, B.JUMP_PAD);
  // Gallery at y 20, glass lamp room, the lamp, domed cap and rod.
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const d = circ(dx, dz);
    if (d <= 4.6) put(dx, 20, dz, d <= 2.3 ? B.PLANKS_DARK : B.CHALK_BRICKS);
    if (d > 3.9 && d <= 4.6) put(dx, 21, dz, B.IRON_FENCE);
    for (let y = 21; y <= 23; y++) if (d > 2.3 && d <= 3.3) put(dx, y, dz, (dx === 0 || dz === 0) && y === 22 ? B.AIR : B.GLASS);
    if (d <= 3.3) put(dx, 24, dz, d > 2.3 ? B.STAIRS_CONCRETE_RED + (Math.abs(dx) >= Math.abs(dz) ? faceOf(-Math.sign(dx), 0) : faceOf(0, -Math.sign(dz))) : B.CONCRETE_RED);
    if (d <= 2.3) put(dx, 25, dz, d > 1.3 ? B.CONCRETE_RED : B.GOLD_BLOCK);
  }
  put(0, 20, -2, B.LADDER + faceOf(0, 1));
  for (let y = 21; y <= 23; y++) put(1, y, 1, y === 22 ? B.SEA_LAMP : B.LAMP_YELLOW);
  put(0, 26, 0, B.FENCE); put(0, 27, 0, B.LANTERN);
  // Paper lantern posts in a ring (off the lanes), and a few benches.
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * Math.PI / 4;
    const x = Math.round(Math.cos(a) * 9), z = Math.round(Math.sin(a) * 9);
    for (let y = 1; y <= 3; y++) put(x, y, z, B.FENCE_DARK);
    put(x, 4, z, k % 2 ? B.PAPER_LANTERN_RED : B.PAPER_LANTERN_WHITE);
  }
  const golds = [[7, 0], [-7, 0]].map(([dx, dz]) => { put(dx, 0, dz, B.DIAMOND_GEN); return spot(dx, dz); });
  for (const [dx, dz] of [[0, 7], [0, -7]]) { put(dx, 1, dz, B.BENCH_DARK + faceOf(0, -Math.sign(dz))); put(dx - 1, 1, dz, B.BARREL); put(dx + 1, 1, dz, B.ROPE_COIL); }
  return { golds };
}

// ------------------------------------------------------------ Galleon (Corsair Cove)

// A pirate galleon run aground in a sand bank. Its hull is breached at the
// waterline, so all four lanes walk straight into the hold (lanterns, cargo);
// a jump pad under each hatch and a long ladder up the main mast lead to the
// main deck (y 4), the stern castle with its cabin and quarterdeck (y 8) and
// the crow's nest (y 19). The bowsprit reaches out over the void. Gold
// generators on the sand beside the ship.
export function galleon(w, r) {
  const put = P(w);
  midIsland(w, r, 13.5, 10.5, (dx, dz, d) => (d > 0.9 ? B.SANDSTONE : B.SAND), B.SANDSTONE, B.SANDSTONE);
  const HULL = B.WALNUT_PLANKS, DECK = B.PLANKS_DARK, TRIM = B.YELLOW_TRIM, SAIL = B.FLUFF_WHITE;
  const hb = (x) => (x > 5 ? 3 - (x - 5) * 0.5 : x < -9 ? 2.5 : 3);
  const onShip = (x, z) => x >= -11 && x <= 11 && Math.abs(z) <= hb(x);
  const edgeOf = (x, z) => !onShip(x, z + 1) || !onShip(x, z - 1) || !onShip(x + 1, z) || !onShip(x - 1, z);
  for (let x = -11; x <= 11; x++) for (let z = -3; z <= 3; z++) {
    if (!onShip(x, z)) continue;
    const edge = edgeOf(x, z);
    put(x, 0, z, edge ? HULL : DECK);
    for (let y = -1; y >= -3; y--) if (edge || y === -1) put(x, y, z, HULL);
    // Hull sides (y 1..3) with portholes, breached where the lanes come in.
    const breach = Math.abs(x) <= 1 || x >= 9 || (x === -11 && Math.abs(z) <= 1);
    for (let y = 1; y <= 3; y++) put(x, y, z, edge && !breach ? (y === 2 && x % 3 === 0 ? B.PIPE_STEEL_H + faceOf(0, Math.sign(z)) : y === 3 ? TRIM : HULL) : B.AIR);
    // Main deck (y 4) with bulwarks and a rail.
    put(x, 4, z, edge ? HULL : DECK);
    if (edge && x > -7) { put(x, 5, z, HULL); if (x % 2 === 0) put(x, 6, z, B.FENCE_DARK); }
  }
  // Hold: lanterns, cargo along the walls, a pad under each hatch.
  for (const x of [-8, -4, 4, 8]) put(x, 3, 0, B.LANTERN_HANG);
  for (const [x, z] of [[-4, 2], [-5, 2], [3, -2], [4, -2], [7, 2], [-8, -2]]) put(x, 1, z, (x + z) % 2 ? B.BARREL : B.CRATE);
  put(-5, 2, 2, B.CRATE_SMALL);
  for (const x of [6, -6]) { put(x, 0, 0, B.JUMP_PAD); put(x, 4, 0, B.AIR); }
  // Stern castle on the main deck: a cabin (y 5..7) and the quarterdeck (y 8).
  for (let x = -11; x <= -7; x++) for (let z = -3; z <= 3; z++) {
    if (!onShip(x, z)) continue;
    const edge = x === -11 || x === -7 || edgeOf(x, z);
    for (let y = 5; y <= 7; y++) put(x, y, z, edge ? (y === 6 && (z === 0 || Math.abs(z) === 2) && x !== -7 ? B.GLASS : y === 7 ? TRIM : HULL) : B.AIR);
    put(x, 8, z, DECK);
    if (edge) put(x, 9, z, x === -7 && Math.abs(z) <= 1 ? B.AIR : B.FENCE_DARK);
  }
  put(-7, 5, 0, B.AIR); put(-7, 6, 0, B.AIR);
  put(-9, 7, 0, B.LANTERN_HANG); put(-10, 5, -1, B.TABLE_WALNUT); put(-10, 5, 1, B.CHEST_SMALL); put(-8, 5, 2, B.BARREL);
  for (const z of [-2, 2]) for (let y = 5; y <= 9; y++) put(-6, y, z, B.LADDER + faceOf(1, 0));
  for (const z of [-3, 3]) { put(-7, 9, z, B.FENCE_DARK); put(-7, 10, z, B.LANTERN); }
  put(-10, 9, 0, B.FENCE_DARK); put(-10, 10, 0, B.WALL_CLOCK + faceOf(1, 0));
  for (const z of [-2, 2]) { put(-12, 6, z, B.LANTERN_HANG); put(-12, 7, z, HULL); }
  put(-12, 8, 0, B.BANNER_BLACK + faceOf(-1, 0));
  // Masts with yards and sails; a ladder from the hold to the crow's nest.
  for (const [mx, top] of [[-3, 23], [4, 19]]) {
    for (let y = 1; y <= top; y++) put(mx, y, 0, B.LOG_DARK);
    const y0 = 10, y1 = top - 5;
    for (const yy of [y0, y1]) for (let z = -4; z <= 4; z++) if (z) put(mx, yy, z, B.LOG_DARK);
    for (let y = y0 + 1; y < y1; y++) for (let z = -4; z <= 4; z++) put(mx + 1, y, z, Math.abs(z) === 4 && (y === y0 + 1 || y === y1 - 1) ? B.AIR : SAIL);
    put(mx + 1, Math.floor((y0 + y1) / 2), 0, B.FLUFF_BLACK);
    put(mx, top + 1, 0, B.FENCE_DARK); put(mx, top + 2, 0, B.BANNER_BLACK + faceOf(1, 0));
  }
  ladder(w, -4, 0, 1, 20, -1, 0);
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m === 0 || (dx === -1 && dz === 0)) continue;
    put(-3 + dx, 19, dz, DECK);
    if (m === 2) put(-3 + dx, 20, dz, B.FENCE_DARK);
  }
  // Bowsprit over the void, figurehead trim.
  for (let k = 0; k <= 5; k++) put(12 + k, 5 + Math.floor(k / 2), 0, B.LOG_DARK);
  put(11, 4, 0, TRIM); put(11, 5, 0, HULL);
  // Sand bank dressing: palms, treasure piles, a broken spar, rope coils.
  palm(w, C + 15, TOP + 1, C + 5, r, 6);
  palm(w, C - 15, TOP + 1, C - 5, r, 6);
  for (const [dx, dz] of [[2, 6], [-2, -6]]) { put(dx, 1, dz, B.CRATE); put(dx + 1, 1, dz, B.GOLD_BLOCK); put(dx, 2, dz, B.CRATE_SMALL); }
  for (let k = 0; k < 4; k++) put(-3 + k, 1, 7, B.LOG_DARK);
  const golds = [[6, 6], [-6, -6]].map(([dx, dz]) => { put(dx, 0, dz, B.DIAMOND_GEN); return spot(dx, dz); });
  for (const [dx, dz] of [[6, 6], [-6, -6]]) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) put(dx + a * 2, 1, dz + b * 2, B.ROPE_COIL);
  return { golds };
}

// ------------------------------------------------------------ Neon Tower (Neon Heights)

// A glass and steel tower on a lit plaza: doors on all four sides, floors at
// y 6 and 12 (ladder), a balcony ring at y 6 (jump pads), a roof deck at y 18
// with a glowing clock crown and an antenna.
export function neonTower(w, r) {
  const put = P(w);
  midIsland(w, r, 12.5, 12.5, (dx, dz, d) => (d > 0.86 ? B.GLOW_STRIP : d > 0.78 ? B.ASPHALT : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? B.ROAD_LINE : B.PAVEMENT), B.CONCRETE_GRAY, B.DARK_STONE);
  const bands = [B.LAMP_MAGENTA, B.LAMP_CYAN, B.LAMP_PURPLE];
  for (let y = 1; y <= 17; y++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m < 3) { put(dx, y, dz, B.AIR); continue; }
    const corner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
    put(dx, y, dz, corner ? B.POLISHED_DARK : y % 6 === 0 ? bands[(y / 6 - 1) % 3] : B.GLASS_GRAY);
  }
  for (const [ax, az] of AX) for (let y = 1; y <= 3; y++) for (let t = -1; t <= 1; t++) put(ax * 3 + (az ? t : 0), y, az * 3 + (ax ? t : 0), B.AIR);
  for (const y of [6, 12]) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) put(dx, y, dz, B.CONCRETE_BLACK);
  ladder(w, -2, -2, 1, 19, 1, 0);
  for (const y of [5, 11, 17]) put(0, y, 0, B.CEILING_LIGHT);
  put(2, 7, 2, B.GAME_CABINET); put(2, 7, -2, B.GAME_CABINET); put(-2, 13, 2, B.SERVER_RACK); put(2, 13, 2, B.SERVER_RACK);
  // Balcony ring at y 6 with doors in, glass railing, jump pads.
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m < 4) continue;
    put(dx, 6, dz, m === 5 ? B.GLOW_STRIP : B.STEEL_PLATE);
    if (m === 5) put(dx, 7, dz, B.GLASS_RAILING);
  }
  for (const [ax, az] of AX) for (const y of [7, 8]) put(ax * 3, y, az * 3, B.AIR);
  for (const [dx, dz] of [[6, 2], [-6, -2], [2, -6], [-2, 6]]) put(dx, 0, dz, B.JUMP_PAD);
  // Roof deck at y 18, railing, the clock crown and antenna.
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    put(dx, 18, dz, m === 4 ? B.GLOW_STRIP : B.STEEL_PLATE);
    if (m === 4) put(dx, 19, dz, B.GLASS_RAILING);
  }
  put(-2, 18, -2, B.LADDER + faceOf(1, 0));
  for (let y = 19; y <= 25; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const face = y >= 21 && y <= 23;
    put(dx, y, dz, face ? (y === 22 && (dx === 0 || dz === 0) ? B.LAMP_YELLOW : B.LAMP_WHITE) : B.POLISHED_DARK);
  }
  for (let y = 26; y <= 28; y++) put(0, y, 0, y === 28 ? B.LAMP_RED : B.PIPE_STEEL);
  // Plaza: street lamps, benches, planters.
  for (const [sx, sz] of DG) {
    put(sx * 8, 1, sz * 4, B.STREET_LAMP); put(sx * 4, 1, sz * 8, B.STREET_LAMP);
    put(sx * 9, 1, sz * 6, B.PLANTER); put(sx * 6, 1, sz * 9, B.PLANTER);
  }
  const golds = [[7, 7], [-7, -7]].map(([dx, dz]) => { put(dx, 0, dz, B.DIAMOND_GEN); return spot(dx, dz); });
  for (const [dx, dz] of [[7, -7], [-7, 7]]) { put(dx, 1, dz, B.METAL_BENCH); put(dx + Math.sign(dx), 1, dz, B.HYDRANT); }
  return { golds };
}
