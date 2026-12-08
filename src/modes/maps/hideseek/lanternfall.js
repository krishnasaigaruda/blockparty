// Hide & Seek map: Lanternfall Estate. A two-floor manor (library, parlour,
// grand hall, dining room, kitchen, bedrooms, study, storeroom), a market
// square with stalls, a store and an inn, a big warehouse with racks, a loft
// and an office, a greenhouse and shed, a stable and paddock, and the bell
// tower in the middle, where the seekers wait.
import { B, BLOCKS } from '../../../engine/world/blocks.js';
import { tree } from '../../../game/worldgen.js';

const SX = 112, SY = 48, SZ = 112;
const GY = 8, F = GY + 1;                 // grass top, standing level
const MAP_NAME = 'Lanternfall Estate';
const FE = 0, FW = 1, FS = 2, FN = 3;      // facings: stairs climb / chairs look toward +x, -x, +z, -z

// Seeker cell inside the bell tower.
const CELL = { x0: 54, x1: 58, z0: 44, z1: 48, y: F };
const CELL_SPAWN = { x: 56.5, y: F, z: 46.5, yaw: Math.PI };
const DOOR = [[56, F, 49], [56, F + 1, 49]];

export function buildMap(w, r) {
  const P = (x, y, z, id) => w.put(x, y, z, id);
  const G = (x, y, z) => w.get(x, y, z);
  const fill = (x0, y0, z0, x1, y1, z1, id) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) P(x, y, z, id);
  };
  const ring = (x0, y, z0, x1, z1, id) => {
    for (let x = x0; x <= x1; x++) { P(x, y, z0, id); P(x, y, z1, id); }
    for (let z = z0; z <= z1; z++) { P(x0, y, z, id); P(x1, y, z, id); }
  };
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const air = (x, y, z) => G(x, y, z) === B.AIR;
  const rooms = [];
  const room = (name, x, y, z, rad) => rooms.push({ name, x: x + 0.5, y, z: z + 0.5, r: rad });
  const stairs = (x, y, z, f, base = B.STAIRS_PLANK) => P(x, y, z, base + f);
  const chair = (x, y, z, f) => P(x, y, z, B.CHAIR + f);
  const lampPost = (x, z, y = F) => { fill(x, y, z, x, y + 2, z, B.FENCE); P(x, y + 3, z, B.LANTERN); };
  const putIf = (x, y, z, id) => { if (air(x, y, z)) P(x, y, z, id); };
  // A pile of crates/barrels/etc. in a little area, leaving gaps (hiding spots).
  const clutter = (x0, y, z0, x1, z1, opts, density = 0.6, stack = 0.3) => {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (!air(x, y, z) || r() > density) continue;
      const id = pick(opts);
      P(x, y, z, id);
      if ((id === B.CRATE || id === B.HAY) && r() < stack && air(x, y + 1, z)) P(x, y + 1, z, r() < 0.5 ? id : B.CRATE_SMALL);
    }
  };
  // Gable roof of stairs over [x0..x1] x [z0..z1] starting at height y (ridge along `axis`).
  const gable = (x0, z0, x1, z1, y, axis, base, end) => {
    if (axis === 'x') {
      const n = Math.ceil((z1 - z0 + 1) / 2);
      for (let k = 0; k < n; k++) {
        for (let x = x0 - 1; x <= x1 + 1; x++) {
          stairs(x, y + k, z0 - 1 + k, FS, base);
          stairs(x, y + k, z1 + 1 - k, FN, base);
        }
        if (end) for (let z = z0 + k; z <= z1 - k; z++) { P(x0, y + k, z, end); P(x1, y + k, z, end); }
      }
      if ((z1 - z0 + 1) % 2 === 1) for (let x = x0 - 1; x <= x1 + 1; x++) P(x, y + n - 1, z0 - 1 + n, base === B.STAIRS_STONE ? B.SLAB_STONE : B.SLAB_PLANK);
    } else {
      const n = Math.ceil((x1 - x0 + 1) / 2);
      for (let k = 0; k < n; k++) {
        for (let z = z0 - 1; z <= z1 + 1; z++) {
          stairs(x0 - 1 + k, y + k, z, FE, base);
          stairs(x1 + 1 - k, y + k, z, FW, base);
        }
        if (end) for (let x = x0 + k; x <= x1 - k; x++) { P(x, y + k, z0, end); P(x, y + k, z1, end); }
      }
      if ((x1 - x0 + 1) % 2 === 1) for (let z = z0 - 1; z <= z1 + 1; z++) P(x0 - 1 + n, y + n - 1, z, base === B.STAIRS_STONE ? B.SLAB_STONE : B.SLAB_PLANK);
    }
  };
  // Market stall: 3x3, front row (dz direction) is the counter.
  const stall = (x0, z0, front, col, goods) => {
    const fz = front > 0 ? z0 + 2 : z0, bz = front > 0 ? z0 : z0 + 2;
    for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) { P(x0 + dx, F, z0 + dz, B.FENCE); P(x0 + dx, F + 1, z0 + dz, B.FENCE); }
    for (let dz = 0; dz <= 2; dz++) for (let dx = 0; dx <= 2; dx++) P(x0 + dx, F + 2, z0 + dz, (dx + dz) % 2 ? B.FLUFF + 5 : col);
    P(x0 + 1, F, fz, B.TABLE);
    P(x0 + 1, F + 1, fz, goods[0]);
    P(x0 + 1, F, bz, goods[1] ?? B.BARREL);
    // Displays beside the stall.
    putIf(x0 - 1, F, fz, goods[2] ?? goods[0]);
    putIf(x0 + 3, F, fz, goods[0]);
    putIf(x0 + 3, F, bz, goods[1] ?? B.CRATE_SMALL);
  };
  const cart = (x, z, alongX, cargo) => {
    const cells = alongX ? [[0, 0], [1, 0], [2, 0]] : [[0, 0], [0, 1], [0, 2]];
    for (const [dx, dz] of cells) P(x + dx, F, z + dz, B.SLAB_PLANK);
    const h = alongX ? [x - 1, z] : [x, z - 1];
    P(h[0], F, h[1], B.FENCE);
    for (const [dx, dz] of cells.slice(0, 2)) if (r() < 0.8) P(x + dx, F + 1, z + dz, pick(cargo));
  };
  const bench = (x, z, f, n = 2, alongX = true) => { for (let i = 0; i < n; i++) stairs(alongX ? x + i : x, F, alongX ? z : z + i, f); };

  // --- ground
  fill(0, 0, 0, SX - 1, 0, SZ - 1, B.BEDROCK);
  fill(0, 1, 0, SX - 1, GY - 3, SZ - 1, B.STONE);
  fill(0, GY - 2, 0, SX - 1, GY - 1, SZ - 1, B.LOAM);
  fill(0, GY, 0, SX - 1, GY, SZ - 1, B.TURF);

  // --- roads and paths (buildings overwrite them)
  // Main road from the bell tower to the south gate.
  for (let z = 50; z <= 106; z++) for (let x = 52; x <= 59; x++) P(x, GY, z, x === 52 || x === 59 ? B.POLISHED : r() < 0.12 ? B.STONE : B.COBBLE);
  // Cross street between market and warehouse fronts.
  for (let z = 59; z <= 61; z++) for (let x = 5; x <= 106; x++) if (x < 52 || x > 59) P(x, GY, z, r() < 0.8 ? B.PATH : B.GRAVEL);

  mansion();
  tower();
  courtyard();
  garden();
  stable();
  market();
  warehouse();
  border();

  // --- grass and flowers on open lawns
  for (let z = 5; z < SZ - 5; z++) for (let x = 5; x < SX - 5; x++) {
    if (G(x, GY, z) !== B.TURF || !air(x, F, z)) continue;
    const k = r();
    if (k < 0.07) P(x, F, z, B.TALL_GRASS);
    else if (k < 0.085) P(x, F, z, r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
    else if (k < 0.088) P(x, F, z, B.FERN);
  }

  const hiderSpawns = [];
  for (let x = 50; x <= 61; x += 2) for (const z of [38, 39]) hiderSpawns.push({ x: x + 0.5, y: F, z: z + 0.5, yaw: 0 });
  return { name: MAP_NAME, spawns: hiderSpawns, lobby: { x: 56.5, y: F, z: 40.5, yaw: 0 }, rooms, cell: CELL, cellSpawn: CELL_SPAWN, door: DOOR, release: { x: 56.5, y: F, z: 51.5 }, bounds: { x0: 5, z0: 5, x1: SX - 6, z1: SZ - 6 }, voidY: -5 };

  // ============================================================ areas

  function mansion() {
    const X0 = 34, X1 = 77, Z0 = 8, Z1 = 33;
    const Y1 = F + 5, Y2 = Y1 + 6;                 // first floor slab (14), ceiling (20)
    fill(X0 - 1, GY, Z0 - 1, X1 + 1, GY, Z1 + 1, B.POLISHED);
    fill(X0 + 1, GY, Z0 + 1, X1 - 1, GY, Z1 - 1, B.PLANKS_DARK);
    for (let y = F; y <= Y2; y++) ring(X0, y, Z0, X1, Z1, y === Y1 || y === Y2 ? B.PLANKS_DARK : B.WHITE_BRICKS);
    for (const x of [X0, 41, 47, 64, 70, X1]) for (const z of [Z0, Z1]) fill(x, F, z, x, Y2, z, B.LOG_DARK);
    for (const z of [15, 20, 26]) for (const x of [X0, X1]) fill(x, F, z, x, Y2, z, B.LOG_DARK);
    fill(X0 + 1, Y1, Z0 + 1, X1 - 1, Y1, Z1 - 1, B.PLANKS_DARK);
    fill(X0 + 1, Y2, Z0 + 1, X1 - 1, Y2, Z1 - 1, B.PLANKS_DARK);
    fill(51, Y1, 21, 60, Y1, Z1 - 1, B.AIR);         // double-height front hall
    // Windows.
    for (const x of [37, 43, 50, 60, 66, 73]) for (const z of [Z0, Z1]) for (const y0 of [F + 1, Y1 + 2]) fill(x, y0, z, x + 1, y0 + 2, z, B.PANE);
    for (const z of [11, 23, 29]) for (const x of [X0, X1]) for (const y0 of [F + 1, Y1 + 2]) fill(x, y0, z, x, y0 + 2, z + 1, B.PANE);
    fill(54, Y1 + 1, Z1, 57, Y2 - 2, Z1, B.PANE);    // tall window over the door
    fill(55, F, Z1, 56, F + 2, Z1, B.AIR);           // front door
    // Interior walls (wood panelling) and doors.
    for (const [y0, y1] of [[F, Y1 - 1], [Y1 + 1, Y2 - 1]]) {
      for (const x of [47, 64]) { fill(x, y0, Z0 + 1, x, y0 + 1, Z1 - 1, B.PLANKS_DARK); fill(x, y0 + 2, Z0 + 1, x, y1, Z1 - 1, B.WHITE_BRICKS); }
      fill(65, y0, 20, X1 - 1, y1, 20, B.PLANKS);
      for (const [x, z] of [[47, 13], [47, 26], [64, 13], [64, 26]]) fill(x, y0, z, x, y0 + 2, z + 1, B.AIR);
    }
    fill(X0 + 1, Y1 + 1, 20, 46, Y2 - 1, 20, B.PLANKS);   // bedroom A | B
    fill(70, F, 20, 71, F + 2, 20, B.AIR);                 // kitchen | dining
    // Hip roof of slate stairs with a flat top and two chimneys.
    for (let k = 0; k <= 5; k++) {
      const y = Y2 + k, xa = X0 - 1 + k, xb = X1 + 1 - k, za = Z0 - 1 + k, zb = Z1 + 1 - k;
      if (k >= 1) fill(xa + 1, y, za + 1, xb - 1, y, zb - 1, B.DARK_STONE);
      for (let x = xa; x <= xb; x++) { stairs(x, y, za, FS, B.STAIRS_STONE); stairs(x, y, zb, FN, B.STAIRS_STONE); }
      for (let z = za + 1; z <= zb - 1; z++) { stairs(xa, y, z, FE, B.STAIRS_STONE); stairs(xb, y, z, FW, B.STAIRS_STONE); }
    }
    fill(X0 + 5, Y2 + 6, Z0 + 5, X1 - 5, Y2 + 6, Z1 - 5, B.SLAB_STONE);
    for (const [cx, cz] of [[40, 13], [71, 28]]) { fill(cx, Y2 + 1, cz, cx + 1, Y2 + 9, cz, B.BRICKS); P(cx, Y2 + 10, cz, B.SLAB_STONE); P(cx + 1, Y2 + 10, cz, B.SLAB_STONE); }
    // Porch with columns, hanging lanterns and potted bushes.
    fill(51, GY, Z1 + 1, 60, GY, Z1 + 4, B.STONE_TILES);
    for (const x of [51, 60]) for (const z of [Z1 + 1, Z1 + 4]) fill(x, F, z, x, F + 3, z, B.PILLAR);
    fill(50, F + 4, Z1 + 1, 61, F + 4, Z1 + 5, B.SLAB_STONE);
    P(53, F + 3, Z1 + 3, B.LANTERN_HANG); P(58, F + 3, Z1 + 3, B.LANTERN_HANG);
    P(53, F, Z1 + 1, B.HEDGE); P(58, F, Z1 + 1, B.HEDGE);
    bench(52, Z1 + 3, FW, 1, false); bench(59, Z1 + 3, FE, 1, false);
    // Flower beds along the front.
    for (let x = X0; x <= X1; x++) {
      if (x >= 50 && x <= 61) continue;
      P(x, GY, Z1 + 2, B.LOAM);
      P(x, F, Z1 + 2, x % 3 === 0 ? B.HEDGE : r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
    }
    // ---- ground floor
    // Library (west wing).
    for (let z = Z0 + 1; z <= Z1 - 1; z++) {
      const win = (z >= 11 && z <= 12) || (z >= 23 && z <= 24) || (z >= 29 && z <= 30);
      if (z >= 25 && z <= 29) continue;                  // fireplace wall
      fill(35, F, z, 35, win ? F : F + 3, z, B.BOOKSHELF);
    }
    for (let x = 36; x <= 46; x++) { const win = (x >= 37 && x <= 38) || (x >= 43 && x <= 44); fill(x, F, 9, x, win ? F : F + 3, 9, B.BOOKSHELF); }
    for (const z of [12, 15, 18]) for (let x = 37; x <= 45; x++) if (x !== 41) fill(x, F, z, x, F + 1, z, B.BOOKSHELF);
    P(41, F, 18, B.CRATE_SMALL);
    fill(35, F, 25, 35, F + 3, 25, B.BRICKS); fill(35, F, 29, 35, F + 3, 29, B.BRICKS); fill(35, F + 2, 26, 35, F + 3, 28, B.BRICKS);
    P(35, F, 27, B.FURNACE); P(35, F, 26, B.BRICKS); P(35, F, 28, B.BRICKS); P(35, F + 1, 27, B.AIR); P(35, F + 1, 26, B.AIR); P(35, F + 1, 28, B.AIR);
    chair(37, F, 26, FW); chair(37, F, 28, FW); P(36, F, 27, B.CARPET); P(37, F, 27, B.CARPET); P(38, F, 27, B.CARPET); P(36, F, 26, B.CARPET); P(36, F, 28, B.CARPET);
    for (const [tx, tz] of [[39, 23], [42, 29]]) {
      P(tx, F, tz, B.TABLE); P(tx + 1, F, tz, B.TABLE);
      chair(tx, F, tz - 1, FS); chair(tx + 1, F, tz - 1, FS); chair(tx, F, tz + 1, FN); chair(tx + 1, F, tz + 1, FN);
      P(tx + (r() < 0.5 ? 0 : 1), F + 1, tz, B.LANTERN_HANG);
    }
    P(46, F, 21, B.HEDGE); P(46, F, 32, B.HEDGE); P(45, F, 32, B.CRATE_SMALL); P(44, F, 32, B.CRATE_SMALL); P(46, F, 24, B.LAMP);
    P(36, F, 32, B.BARREL); P(37, F, 32, B.CHEST_SMALL);
    P(40, F + 3, 20, B.LANTERN_HANG); P(40, F + 3, 14, B.LANTERN_HANG);
    room('Library', 40, F, 20, 6);
    // Parlour behind the stairs.
    fill(54, F, 9, 57, F + 3, 9, B.BRICKS); P(55, F, 9, B.FURNACE); P(56, F, 9, B.FURNACE); P(55, F + 1, 9, B.AIR); P(56, F + 1, 9, B.AIR);
    P(55, F + 3, 10, B.LANTERN_HANG); P(56, F + 3, 10, B.LANTERN_HANG);
    for (let x = 54; x <= 57; x++) stairs(x, F, 15, FS);
    P(55, F, 12, B.TABLE); P(56, F, 12, B.TABLE); P(56, F + 1, 12, B.LANTERN_HANG);
    chair(52, F, 12, FE); chair(59, F, 12, FW);
    for (let x = 53; x <= 58; x++) for (let z = 11; z <= 14; z++) putIf(x, F, z, B.CARPET);
    P(48, F, 9, B.HEDGE); P(63, F, 9, B.HEDGE);
    fill(48, F, 10, 48, F + 1, 11, B.BOOKSHELF); fill(48, F, 17, 48, F, 19, B.SHELF);
    P(63, F, 18, B.BARREL); P(63, F, 19, B.BARREL); P(62, F, 19, B.CRATE_SMALL); P(63, F, 10, B.PUMPKIN);
    P(55, F + 4 - 1, 14, B.LANTERN_HANG);
    room('Parlour', 55, F, 16, 6);
    // Front hall: grand staircase, runner, pedestals, chandelier.
    for (let k = 0; k <= 5; k++) for (let x = 54; x <= 57; x++) { stairs(x, F + k, 26 - k, FN); if (k > 0) fill(x, F, 26 - k, x, F + k - 1, 26 - k, B.PLANKS_DARK); }
    for (let z = 27; z <= 32; z++) { P(55, F, z, B.CARPET); P(56, F, z, B.CARPET); }
    for (const x of [51, 60]) { P(x, F, 22, B.PILLAR); P(x, F + 1, 22, B.PUMPKIN); }
    P(50, F, 32, B.HEDGE); P(61, F, 32, B.HEDGE); P(52, F, 32, B.TABLE); P(52, F + 1, 32, B.LANTERN_HANG); P(59, F, 32, B.TABLE);
    bench(48, 29, FW, 3, false); bench(63, 29, FE, 3, false);
    P(62, F, 32, B.BARREL); P(49, F, 32, B.FENCE); P(49, F + 1, 32, B.FENCE);
    for (const [x, z] of [[55, 28], [56, 28], [55, 29], [56, 29]]) P(x, Y2 - 1, z, B.LANTERN_HANG);
    for (const [bx, bz] of [[48, 23], [48, 30], [63, 23], [63, 30]]) { P(bx, F + 2, bz, B.FLUFF); P(bx, F + 3, bz, B.FLUFF); P(bx, F + 4, bz, B.YELLOW_TRIM); }
    for (const x of [53, 58]) { P(x, F, 26, B.FENCE); P(x, F + 1, 26, B.LANTERN_HANG); }
    for (const x of [49, 62]) for (const z of [24, 28]) P(x, F + 4, z, B.LANTERN_HANG);
    for (let x = 52; x <= 59; x++) for (let z = 28; z <= 31; z++) putIf(x, F, z, B.CARPET);
    room('Grand Hall', 55, F, 29, 5);
    // Kitchen.
    const counter = [B.CRAFTING, B.FURNACE, B.FURNACE, B.CRAFTING, B.BARREL, B.CRAFTING, B.CRAFTING, B.FURNACE, B.CRAFTING, B.BARREL];
    counter.forEach((id, i) => { P(66 + i, F, 9, id); if (i % 3 !== 1) P(66 + i, F + 2, 9, B.SHELF); });
    for (let x = 69; x <= 72; x++) for (let z = 14; z <= 15; z++) P(x, F, z, B.TABLE);
    P(70, F + 1, 14, B.MELON); P(72, F + 1, 15, B.PUMPKIN); P(69, F + 1, 15, B.LANTERN_HANG);
    clutter(74, F, 15, 76, 19, [B.BARREL, B.CRATE, B.CRATE_SMALL, B.MELON, B.PUMPKIN, B.HAY, B.ROPE_COIL], 0.62, 0.35);
    fill(65, F, 9, 65, F + 2, 10, B.SHELF); P(65, F, 18, B.CRATE); P(65, F, 19, B.CRATE_SMALL); P(66, F, 19, B.BARREL);
    P(70, F + 3, 12, B.LANTERN_HANG); P(70, F + 3, 17, B.LANTERN_HANG);
    room('Kitchen', 70, F, 13, 5);
    // Dining room.
    for (let x = 67; x <= 74; x++) {
      P(x, F, 26, B.TABLE); P(x, F, 27, B.TABLE);
      if (x !== 70) chair(x, F, 25, FS);
      if (x !== 71) chair(x, F, 28, FN);
      if (x % 2 === 0) P(x, F + 1, x % 4 === 0 ? 26 : 27, pick([B.LANTERN_HANG, B.MELON, B.PUMPKIN, B.CRATE_SMALL]));
    }
    chair(66, F, 26, FE); chair(66, F, 27, FE); chair(75, F, 26, FW); chair(75, F, 27, FW);
    for (let x = 67; x <= 72; x++) P(x, F, 32, x === 70 ? B.BARREL : B.SHELF);
    P(69, F + 1, 32, B.LANTERN_HANG);
    fill(76, F, 29, 76, F, 31, B.BARREL); P(76, F + 1, 30, B.BARREL);
    P(65, F, 32, B.HEDGE); P(76, F, 21, B.HEDGE); P(76, F, 22, B.CRATE_SMALL); P(65, F, 21, B.PUMPKIN);
    P(70, Y1 - 1, 26, B.LANTERN_HANG); P(72, Y1 - 1, 27, B.LANTERN_HANG);
    room('Dining Room', 70, F, 29, 5);
    // ---- first floor
    const U = Y1 + 1;
    // Landing and balconies with railings.
    for (const x of [51, 52, 53, 58, 59, 60]) P(x, U, 20, B.FENCE);
    for (let z = 21; z <= 32; z++) { P(50, U, z, B.FENCE); P(61, U, z, B.FENCE); }
    P(49, U, 10, B.TABLE); chair(49, U, 11, FN); chair(50, U, 10, FW);
    fill(52, U, 9, 53, U + 1, 9, B.BOOKSHELF); P(58, U, 9, B.CHEST_SMALL); P(59, U, 9, B.HEDGE); P(48, U, 9, B.HEDGE);
    P(63, U, 9, B.CRATE_SMALL); P(63, U, 10, B.BARREL); P(62, U, 9, B.LAMP);
    bench(54, 9, FS, 2);
    P(48, U, 32, B.HEDGE); P(63, U, 32, B.HEDGE); P(48, U, 22, B.BARREL); P(63, U, 23, B.CRATE_SMALL);
    P(55, Y2 - 1, 14, B.LANTERN_HANG); P(56, Y2 - 1, 17, B.LANTERN_HANG);
    room('Landing', 55, U, 15, 5);
    // Bedroom A: double bed, desk, wardrobe.
    for (const z of [11, 12]) { P(35, U, z, B.FLUFF + 5); P(36, U, z, B.FLUFF + 1); P(37, U, z, B.FLUFF + 1); }
    P(35, U, 10, B.TABLE); P(35, U + 1, 10, B.LANTERN_HANG); P(35, U, 13, B.TABLE);
    P(38, U, 11, B.CHEST_SMALL);
    fill(45, U, 9, 46, U + 1, 9, B.SHELF);
    P(43, U, 9, B.TABLE); P(44, U, 9, B.TABLE); chair(43, U, 10, FN); P(44, U + 1, 9, B.LAMP);
    for (let x = 39; x <= 42; x++) for (let z = 13; z <= 16; z++) putIf(x, U, z, B.CARPET);
    P(46, U, 19, B.PUMPKIN); P(45, U, 19, B.CRATE_SMALL); P(35, U, 19, B.BARREL); P(36, U, 19, B.HEDGE);
    P(40, Y2 - 1, 15, B.LANTERN_HANG);
    room('Blue Bedroom', 40, U, 15, 4);
    // Bedroom B: twin beds.
    for (const [bx, col] of [[37, B.FLUFF + 6], [41, B.FLUFF + 3]]) { P(bx, U, 32, B.FLUFF + 5); P(bx, U, 31, col); P(bx, U, 30, col); P(bx, U, 29, B.CHEST_SMALL); }
    P(39, U, 32, B.TABLE); P(39, U + 1, 32, B.LANTERN_HANG);
    fill(35, U, 21, 35, U + 1, 22, B.SHELF);
    P(35, U, 26, B.TABLE); P(35, U, 27, B.TABLE); chair(36, U, 26, FW); P(35, U + 1, 27, B.LAMP);
    for (let x = 38; x <= 42; x++) for (let z = 24; z <= 26; z++) putIf(x, U, z, B.CARPET);
    P(46, U, 32, B.HEDGE); P(46, U, 21, B.CRATE); P(45, U, 21, B.BARREL); P(44, U, 32, B.PUMPKIN);
    P(40, Y2 - 1, 27, B.LANTERN_HANG);
    room('Rose Bedroom', 40, U, 26, 4);
    // Study.
    for (let z = 9; z <= 19; z++) if (z !== 11 && z !== 12 && z !== 17) fill(76, U, z, 76, U + 2, z, B.BOOKSHELF);
    P(70, U, 12, B.TABLE); P(71, U, 12, B.TABLE); chair(70, U, 13, FN); P(71, U + 1, 12, B.LANTERN_HANG);
    for (let x = 67; x <= 68; x++) for (let z = 16; z <= 17; z++) P(x, U, z, B.TABLE);
    P(67, U + 1, 16, B.CRATE_SMALL);
    chair(74, U, 16, FW); P(66, U, 9, B.CRATE_SMALL); P(66, U, 10, B.CRATE_SMALL); P(66, U + 1, 9, B.CRATE_SMALL); P(75, U, 19, B.CHEST_SMALL); P(65, U, 19, B.BARREL); P(73, U, 9, B.HEDGE);
    P(70, Y2 - 1, 15, B.LANTERN_HANG);
    room('Study', 70, U, 15, 4);
    // Storeroom (attic-like).
    clutter(66, U, 22, 69, 24, [B.CRATE, B.CRATE, B.CRATE_SMALL, B.BARREL], 0.65, 0.5);
    clutter(73, U, 22, 76, 25, [B.BARREL, B.BARREL, B.CRATE_SMALL, B.ROPE_COIL], 0.6, 0.2);
    clutter(70, U, 30, 76, 32, [B.PUMPKIN, B.HAY, B.CRATE, B.ROPE_COIL, B.CHEST_SMALL], 0.55, 0.3);
    fill(66, U, 32, 68, U + 1, 32, B.SHELF);
    chair(69, U, 27, FE); chair(72, U, 28, FS); P(76, U, 28, B.CHEST_SMALL);
    P(65, Y2 - 1, 21, B.COBWEB); P(76, Y2 - 1, 32, B.COBWEB); P(76, Y2 - 1, 21, B.COBWEB);
    P(71, Y2 - 1, 26, B.LANTERN_HANG);
    room('Storeroom', 70, U, 27, 4);
  }

  function tower() {
    const x0 = 53, x1 = 59, z0 = 43, z1 = 49, top = F + 10;
    fill(x0 - 1, GY, z0 - 1, x1 + 1, GY, z1 + 1, B.POLISHED);
    fill(x0 + 1, GY, z0 + 1, x1 - 1, GY, z1 - 1, B.STONE_TILES);
    for (let y = F; y <= top; y++) ring(x0, y, z0, x1, z1, y <= F + 4 ? B.BRICKS : B.STONE_TILES);
    for (const x of [x0, x1]) for (const z of [z0, z1]) fill(x, F, z, x, top, z, B.PILLAR);
    fill(x0 + 1, F + 4, z0 + 1, x1 - 1, F + 5, z1 - 1, B.PLANKS_DARK);   // cell ceiling + belfry floor
    // Belfry arches and the bell.
    for (let y = F + 6; y <= F + 8; y++) {
      for (let x = 55; x <= 57; x++) { P(x, y, z0, B.AIR); P(x, y, z1, B.AIR); }
      for (let z = 45; z <= 47; z++) { P(x0, y, z, B.AIR); P(x1, y, z, B.AIR); }
    }
    P(56, F + 9, 46, B.FENCE); P(56, F + 8, 46, B.GOLD_BLOCK); P(56, F + 7, 46, B.GOLD_BLOCK);
    fill(x0 + 1, top, z0 + 1, x1 - 1, top, z1 - 1, B.STONE_TILES);
    for (let k = 0; k <= 3; k++) {
      const y = top + 1 + k;
      for (let x = x0 - 1 + k; x <= x1 + 1 - k; x++) { stairs(x, y, z0 - 1 + k, FS, B.STAIRS_STONE); stairs(x, y, z1 + 1 - k, FN, B.STAIRS_STONE); }
      for (let z = z0 + k; z <= z1 - k; z++) { stairs(x0 - 1 + k, y, z, FE, B.STAIRS_STONE); stairs(x1 + 1 - k, y, z, FW, B.STAIRS_STONE); }
    }
    fill(55, top + 4, 45, 57, top + 4, 47, B.STONE_TILES);
    P(56, top + 5, 46, B.GOLD_BLOCK); P(56, top + 6, 46, B.LANTERN);
    P(56, F + 5, z1, B.GOLD_BLOCK);                                       // clock face
    // The cell: benches and a lantern; the door opens when the hunt starts.
    for (let z = 44; z <= 48; z++) { stairs(54, F, z, FW); stairs(58, F, z, FE); }
    P(56, F + 3, 46, B.LANTERN_HANG);
    for (const [x, y, z] of DOOR) P(x, y, z, B.PLANKS_DARK);
    P(56, F + 2, z1, B.LOG_DARK);
    P(55, F + 2, z1 + 1, B.LANTERN_HANG); P(57, F + 2, z1 + 1, B.LANTERN_HANG);
  }

  function courtyard() {
    // Plaza around the tower.
    for (let z = 40; z <= 53; z++) for (let x = 48; x <= 63; x++) {
      if (G(x, GY, z) !== B.TURF) continue;
      const edge = x === 48 || x === 63 || z === 40 || z === 53;
      P(x, GY, z, edge ? B.POLISHED : (x + z) % 2 ? B.STONE_TILES : r() < 0.15 ? B.COBBLE : B.STONE_TILES);
    }
    for (let z = 35; z <= 39; z++) for (let x = 53; x <= 58; x++) if (G(x, GY, z) === B.TURF) P(x, GY, z, B.STONE_TILES);
    for (const [x, z] of [[48, 40], [63, 40], [48, 53], [63, 53]]) lampPost(x, z);
    // Fountain (west).
    const fx = 40, fz = 47;
    for (let z = fz - 4; z <= fz + 4; z++) for (let x = fx - 4; x <= fx + 4; x++) {
      const d = Math.hypot(x - fx, z - fz);
      if (d < 2.7) { P(x, GY, z, B.WATER); P(x, GY - 1, z, B.STONE_TILES); }
      else if (d < 3.7) P(x, F, z, B.SLAB_STONE);
      else if (d < 4.6) P(x, GY, z, B.STONE_TILES);
    }
    P(fx, GY, fz, B.STONE_TILES); P(fx, F, fz, B.PILLAR); P(fx, F + 1, fz, B.PILLAR); P(fx, F + 2, fz, B.LANTERN);
    for (let x = 44; x <= 47; x++) for (const z of [46, 47]) P(x, GY, z, B.COBBLE);
    bench(38, 52, FS, 3); bench(38, 42, FN, 3);
    room('Fountain', fx, F, fz + 5, 5);
    // Gazebo (east).
    const gx = 71, gz = 47;
    fill(gx - 3, GY, gz - 3, gx + 3, GY, gz + 3, B.PLANKS);
    for (const dx of [-3, 3]) for (const dz of [-3, 3]) fill(gx + dx, F, gz + dz, gx + dx, F + 2, gz + dz, B.FENCE);
    for (let k = 0; k <= 3; k++) {
      const y = F + 3 + k;
      for (let x = gx - 4 + k; x <= gx + 4 - k; x++) { stairs(x, y, gz - 4 + k, FS); stairs(x, y, gz + 4 - k, FN); }
      for (let z = gz - 3 + k; z <= gz + 3 - k; z++) { stairs(gx - 4 + k, y, z, FE); stairs(gx + 4 - k, y, z, FW); }
    }
    P(gx, F + 7, gz, B.LANTERN);
    P(gx, F + 2, gz, B.LANTERN_HANG);
    P(gx, F, gz, B.TABLE); chair(gx - 1, F, gz, FE); chair(gx + 1, F, gz, FW); chair(gx, F, gz - 1, FS); chair(gx, F, gz + 1, FN);
    P(gx - 2, F, gz + 2, B.BARREL); P(gx + 2, F, gz - 2, B.CRATE_SMALL);
    for (let x = 64; x <= 67; x++) for (const z of [46, 47]) P(x, GY, z, B.COBBLE);
    room('Gazebo', gx, F, gz, 5);
    // Pumpkin patch.
    for (let z = 53; z <= 57; z++) for (let x = 66; x <= 79; x++) {
      if (z % 2 === 1) { P(x, GY, z, B.LOAM); if (r() < 0.55) P(x, F, z, r() < 0.8 ? B.PUMPKIN : B.MELON); }
      else P(x, GY, z, B.PATH);
    }
    P(79, F, 52, B.HAY); P(78, F, 52, B.HAY); P(79, F + 1, 52, B.HAY); P(66, F, 52, B.BARREL);
    // Scarecrow.
    P(72, F, 55, B.FENCE); P(72, F + 1, 55, B.HAY); P(72, F + 2, 55, B.PUMPKIN);
    room('Pumpkin Patch', 72, F, 55, 5);
    // Hedges along the south of the courtyard, trees and benches.
    for (let x = 30; x <= 81; x++) if (x < 50 || x > 61) if (G(x, F, 58) === B.AIR || BLOCKS[G(x, F, 58)].render === 'cross') P(x, F, 58, x % 9 === 4 ? B.AIR : B.HEDGE);
    for (const [tx, tz] of [[33, 40], [35, 55], [46, 55], [79, 39], [81, 49]]) tree(w, tx, F, tz, r, { log: B.OAK_LOG, leaf: B.OAK_LEAF, h: 4 + Math.floor(r() * 2) });
    bench(65, 40, FN, 3); bench(44, 40, FN, 3);
    clutter(64, F, 37, 66, 38, [B.CRATE, B.BARREL, B.CRATE_SMALL], 0.5, 0.2);
    room('Courtyard', 56, F, 39, 6);
  }

  function garden() {
    // Greenhouse.
    const x0 = 8, x1 = 24, z0 = 8, z1 = 22;
    fill(x0, GY, z0, x1, GY, z1, B.PATH);
    for (let y = F; y <= F + 3; y++) ring(x0, y, z0, x1, z1, B.WINDOW);
    for (let x = x0; x <= x1; x += 4) for (const z of [z0, z1]) fill(x, F, z, x, F + 4, z, B.LOG_DARK);
    for (let z = z0; z <= z1; z += 7) for (const x of [x0, x1]) fill(x, F, z, x, F + 4, z, B.LOG_DARK);
    fill(x0, F + 4, z0, x1, F + 4, z1, B.WINDOW);
    for (let x = x0; x <= x1; x += 4) fill(x, F + 4, z0, x, F + 4, z1, B.LOG_DARK);
    fill(x1, F, 14, x1, F + 2, 15, B.AIR);
    for (const bz of [10, 13, 17, 20]) for (let x = x0 + 2; x <= x1 - 3; x++) {
      if (x === 16) continue;
      P(x, GY, bz, B.LOAM);
      const k = r();
      P(x, F, bz, k < 0.25 ? B.MELON : k < 0.45 ? B.PUMPKIN : k < 0.65 ? B.HEDGE : k < 0.8 ? B.FERN : k < 0.9 ? B.FLOWER_RED : B.FLOWER_YELLOW);
    }
    P(x0 + 1, F, z0 + 1, B.BARREL); P(x0 + 1, F, z1 - 1, B.BARREL); P(x1 - 1, F, z0 + 1, B.HAY); P(x1 - 1, F, z1 - 1, B.CRATE_SMALL);
    P(x0 + 1, F, 15, B.TABLE); P(x0 + 1, F, 16, B.TABLE); P(x0 + 1, F + 1, 15, B.CRATE_SMALL); P(x0 + 1, F, 14, B.ROPE_COIL);
    P(16, F + 3, 15, B.LANTERN_HANG);
    room('Greenhouse', 16, F, 15, 6);
    // Garden shed.
    const sx0 = 10, sx1 = 18, sz0 = 40, sz1 = 48;
    fill(sx0, GY, sz0, sx1, GY, sz1, B.PLANKS_DARK);
    for (let y = F; y <= F + 3; y++) ring(sx0, y, sz0, sx1, sz1, B.PLANKS);
    for (const x of [sx0, sx1]) for (const z of [sz0, sz1]) fill(x, F, z, x, F + 3, z, B.LOG_DARK);
    gable(sx0, sz0, sx1, sz1, F + 4, 'x', B.STAIRS_PLANK, B.PLANKS);
    fill(sx1, F, 44, sx1, F + 2, 45, B.AIR);
    P(sx0, F + 1, 44, B.PANE); P(14, F + 1, sz0, B.PANE); P(14, F + 1, sz1, B.PANE);
    fill(11, F, 41, 13, F + 1, 41, B.SHELF); P(11, F, 47, B.BARREL); P(12, F, 47, B.BARREL); P(11, F + 1, 47, B.CRATE_SMALL);
    P(16, F, 41, B.CRAFTING); P(17, F, 41, B.CRATE); P(17, F, 47, B.HAY); P(16, F, 47, B.ROPE_COIL); P(11, F, 44, B.CRATE_SMALL);
    P(14, F + 3, 44, B.LANTERN_HANG);
    room('Garden Shed', 14, F, 44, 3);
    // Orchard: fruit trees with apple crates and hay.
    for (const [tx, tz] of [[9, 28], [15, 31], [21, 27], [27, 32], [11, 35], [23, 36], [30, 26]]) tree(w, tx, F, tz, r, { log: B.OAK_LOG, leaf: r() < 0.3 ? B.LEAF_AUTUMN : B.OAK_LEAF, h: 4 + Math.floor(r() * 2) });
    for (const [x, z, id] of [[12, 29, B.CRATE], [13, 29, B.CRATE_SMALL], [18, 33, B.HAY], [18, 34, B.HAY], [24, 29, B.CRATE], [26, 35, B.BARREL], [14, 36, B.CRATE_SMALL], [29, 30, B.HAY], [20, 30, B.PUMPKIN]]) putIf(x, F, z, id);
    room('Orchard', 18, F, 31, 8);
    // Pond with a plank bridge, stepping stones and reeds.
    for (let z = 49; z <= 56; z++) for (let x = 22; x <= 32; x++) {
      const d = Math.hypot((x - 27) / 5, (z - 52.5) / 3.6);
      if (d < 1) { P(x, GY, z, B.WATER); P(x, GY - 1, z, B.LOAM); if (r() < 0.06) P(x, GY - 1, z, B.GRAVEL); }
      else if (d < 1.25) P(x, GY, z, B.SAND);
    }
    for (let z = 49; z <= 56; z++) if (G(27, GY, z) === B.WATER || G(27, GY, z) === B.SAND) P(27, F, z, B.SLAB_PLANK);
    P(21, F, 50, B.FENCE); P(21, F + 1, 50, B.LANTERN_HANG); P(33, F, 55, B.BARREL); P(22, F, 56, B.ROPE_COIL);
    bench(23, 47, FN, 3);
    room('Pond', 27, F, 47, 6);
    // Topiary hedges.
    for (const [x, z] of [[8, 52], [8, 55], [12, 54], [16, 52], [16, 56], [19, 53]]) { P(x, F, z, B.HEDGE); if (r() < 0.6) P(x, F + 1, z, B.HEDGE); }
  }

  function stable() {
    const x0 = 84, x1 = 104, z0 = 8, z1 = 24;
    fill(x0, GY, z0, x1, GY, z1, B.PLANKS_DARK);
    for (let x = x0 + 1; x < x1; x++) for (let z = 15; z <= 17; z++) P(x, GY, z, r() < 0.7 ? B.GRAVEL : B.PATH);
    for (let y = F; y <= F + 4; y++) ring(x0, y, z0, x1, z1, B.PLANKS_DARK);
    for (let x = x0; x <= x1; x += 5) for (const z of [z0, z1]) fill(x, F, z, x, F + 4, z, B.LOG_DARK);
    gable(x0, z0, x1, z1, F + 5, 'x', B.STAIRS_PLANK, B.PLANKS_DARK);
    // Fill the space inside the roof so it reads as a solid loft from below.
    fill(x0 + 1, F + 5, z0 + 1, x1 - 1, F + 5, z1 - 1, B.PLANKS);
    for (const x of [x0, x1]) fill(x, F, 15, x, F + 3, 17, B.AIR);
    for (let x = x0 + 2; x < x1; x += 4) { P(x, F + 2, z0, B.PANE); P(x, F + 2, z1, B.PANE); }
    // Stalls with fence partitions and gates.
    for (const px of [88, 92, 96, 100]) for (const [za, zb] of [[9, 14], [18, 23]]) fill(px, F, za, px, F, zb, B.FENCE);
    for (let x = x0 + 1; x < x1; x++) {
      const gate = (x - x0) % 4 === 2 || (x - x0) % 4 === 3;
      if (!gate && G(x, F, 14) === B.AIR) P(x, F, 14, B.FENCE);
      if (!gate && G(x, F, 18) === B.AIR) P(x, F, 18, B.FENCE);
    }
    for (let sx = x0 + 1; sx < x1; sx += 4) {
      for (const [za, zb] of [[9, 13], [19, 23]]) clutter(sx, F, za, sx + 2, zb, [B.HAY, B.HAY, B.BARREL, B.CRATE_SMALL, B.ROPE_COIL, B.HAY], 0.38, 0.45);
    }
    for (let x = x0 + 3; x < x1; x += 5) P(x, F + 4, 16, B.LANTERN_HANG);
    room('Stable', 94, F, 16, 9);
    // Paddock.
    const px0 = 82, px1 = 104, pz0 = 30, pz1 = 54;
    for (let x = px0; x <= px1; x++) { P(x, F, pz0, B.FENCE); P(x, F, pz1, B.FENCE); }
    for (let z = pz0; z <= pz1; z++) { if (z < 40 || z > 42) P(px0, F, z, B.FENCE); P(px1, F, z, B.FENCE); }
    for (let x = px0 + 1; x < px1; x++) for (let z = pz0 + 1; z < pz1; z++) if (r() < 0.25) P(x, GY, z, B.PATH);
    for (const [x, z] of [[86, 34], [87, 34], [86, 35], [99, 50], [100, 50], [100, 49]]) { P(x, F, z, B.HAY); if (r() < 0.5) P(x, F + 1, z, B.HAY); }
    fill(92, F, 32, 97, F, 32, B.BARREL);
    cart(90, 44, true, [B.HAY, B.CRATE, B.PUMPKIN]);
    cart(98, 38, false, [B.CRATE_SMALL, B.BARREL, B.MELON]);
    for (let z = 45; z <= 52; z++) { P(103, F, z, B.OAK_LOG); if (z % 2) P(103, F + 1, z, B.OAK_LOG); }
    lampPost(82, 39); lampPost(82, 43);
    room('Paddock', 93, F, 42, 9);
    for (const [tx, tz] of [[80, 28], [106 - 2, 27]]) tree(w, tx, F, tz, r, { log: B.LOG, leaf: B.LEAF, h: 5 });
  }

  function market() {
    // Plaza paving.
    for (let z = 62; z <= 105; z++) for (let x = 6; x <= 49; x++) {
      const k = r();
      P(x, GY, z, k < 0.5 ? B.COBBLE : k < 0.8 ? B.STONE_TILES : k < 0.93 ? B.STONE : B.GRAVEL);
    }
    // Well.
    const wx = 26, wz = 75;
    for (let dz = 0; dz < 4; dz++) for (let dx = 0; dx < 4; dx++) {
      const edge = dx === 0 || dz === 0 || dx === 3 || dz === 3;
      P(wx + dx, GY, wz + dz, edge ? B.COBBLE : B.WATER);
      P(wx + dx, GY - 1, wz + dz, edge ? B.COBBLE : B.WATER);
      P(wx + dx, GY - 2, wz + dz, B.COBBLE);
      if (edge) P(wx + dx, F, wz + dz, B.SLAB_STONE);
    }
    for (const [dx, dz] of [[0, 0], [3, 0], [0, 3], [3, 3]]) { P(wx + dx, F, wz + dz, B.FENCE); P(wx + dx, F + 1, wz + dz, B.FENCE); }
    fill(wx, F + 2, wz, wx + 3, F + 2, wz + 3, B.SLAB_PLANK);
    P(wx + 1, F + 1, wz + 1, B.LANTERN_HANG);
    // Stalls.
    stall(8, 64, 1, B.FLUFF, [B.PUMPKIN, B.CRATE]);
    stall(15, 64, 1, B.FLUFF + 3, [B.MELON, B.BARREL]);
    stall(22, 64, 1, B.FLUFF + 2, [B.HAY, B.CRATE_SMALL]);
    stall(33, 64, 1, B.FLUFF + 1, [B.LANTERN, B.CRATE]);
    stall(40, 64, 1, B.FLUFF + 6, [B.BOOKSHELF, B.CRATE_SMALL]);
    stall(9, 81, -1, B.FLUFF + 2, [B.ROPE_COIL, B.BARREL]);
    stall(16, 81, -1, B.FLUFF, [B.PUMPKIN, B.HAY]);
    stall(36, 81, -1, B.FLUFF + 3, [B.CHEST_SMALL, B.CRATE]);
    stall(43, 81, -1, B.FLUFF + 1, [B.MELON, B.CRATE_SMALL]);
    cart(36, 73, true, [B.PUMPKIN, B.HAY, B.MELON]);
    cart(14, 73, false, [B.CRATE, B.BARREL, B.CRATE_SMALL]);
    clutter(44, F, 72, 47, 75, [B.CRATE, B.BARREL, B.CRATE_SMALL, B.HAY], 0.5, 0.3);
    clutter(7, F, 70, 9, 77, [B.BARREL, B.CRATE, B.PUMPKIN], 0.45, 0.2);
    for (const [x, z] of [[6, 62], [49, 62], [6, 86], [49, 86], [30, 70], [21, 84]]) lampPost(x, z);
    bench(20, 79, FN, 3); bench(31, 79, FN, 3);
    room('Market North', 27, F, 69, 9);
    room('Market South', 26, F, 83, 8);
    // General store.
    const s0 = 8, s1 = 22, t0 = 89, t1 = 103;
    fill(s0, GY, t0, s1, GY, t1, B.PLANKS);
    for (let y = F; y <= F + 4; y++) ring(s0, y, t0, s1, t1, B.TERRACOTTA_BRICKS);
    for (const x of [s0, s1]) for (const z of [t0, t1]) fill(x, F, z, x, F + 4, z, B.LOG_DARK);
    gable(s0, t0, s1, t1, F + 5, 'x', B.STAIRS_PLANK, B.TERRACOTTA_BRICKS);
    fill(s0 + 1, F + 5, t0 + 1, s1 - 1, F + 5, t1 - 1, B.PLANKS_DARK);
    fill(14, F, t0, 15, F + 2, t0, B.AIR);
    for (const x of [10, 11, 18, 19]) fill(x, F + 1, t0, x, F + 2, t0, B.PANE);
    for (const z of [94, 95, 99, 100]) { fill(s0, F + 1, z, s0, F + 2, z, B.PANE); fill(s1, F + 1, z, s1, F + 2, z, B.PANE); }
    for (let x = 10; x <= 16; x++) if (x !== 13) P(x, F, 93, B.TABLE);
    P(11, F + 1, 93, B.LANTERN_HANG); P(16, F + 1, 93, B.CRATE_SMALL);
    for (const z of [97, 100]) for (let x = 10; x <= 20; x++) if (x !== 15) { P(x, F, z, B.SHELF); P(x, F + 1, z, r() < 0.7 ? B.SHELF : pick([B.CRATE_SMALL, B.PUMPKIN, B.MELON])); }
    clutter(18, F, 90, 21, 92, [B.BARREL, B.PUMPKIN, B.MELON, B.HAY, B.CRATE], 0.6, 0.3);
    clutter(9, F, 101, 21, 102, [B.CRATE, B.CRATE_SMALL, B.BARREL, B.ROPE_COIL], 0.5, 0.4);
    P(9, F, 90, B.BOOKSHELF); P(9, F, 91, B.BOOKSHELF); P(9, F + 1, 90, B.BOOKSHELF);
    P(15, F + 3, 95, B.LANTERN_HANG); P(15, F + 3, 99, B.LANTERN_HANG);
    room('General Store', 15, F, 95, 5);
    // The inn.
    const i0 = 30, i1 = 46, j0 = 89, j1 = 103;
    fill(i0, GY, j0, i1, GY, j1, B.PLANKS_DARK);
    for (let y = F; y <= F + 4; y++) ring(i0, y, j0, i1, j1, y <= F ? B.COBBLE : B.WHITE_BRICKS);
    for (let x = i0; x <= i1; x += 4) for (const z of [j0, j1]) fill(x, F, z, x, F + 4, z, B.LOG_DARK);
    for (const x of [i0, i1]) for (let z = j0; z <= j1; z += 7) fill(x, F, z, x, F + 4, z, B.LOG_DARK);
    gable(i0, j0, i1, j1, F + 5, 'x', B.STAIRS_STONE, B.WHITE_BRICKS);
    fill(i0 + 1, F + 5, j0 + 1, i1 - 1, F + 5, j1 - 1, B.PLANKS_DARK);
    fill(37, F, j0, 38, F + 2, j0, B.AIR);
    for (const x of [32, 33, 41, 42]) fill(x, F + 1, j0, x, F + 2, j0, B.PANE);
    for (const z of [93, 94, 99, 100]) fill(i1, F + 1, z, i1, F + 2, z, B.PANE);
    for (let z = 92; z <= 100; z++) if (z !== 96) P(42, F, z, B.TABLE);
    P(42, F + 1, 93, B.LANTERN_HANG); P(42, F + 1, 99, B.BARREL);
    for (let z = 91; z <= 102; z++) { P(45, F, z, B.BARREL); if (z % 3 === 0) P(45, F + 1, z, B.BARREL); }
    P(44, F, 102, B.CRATE); P(44, F, 91, B.CRATE_SMALL);
    for (const [tx, tz] of [[33, 92], [33, 98], [37, 101]]) {
      P(tx, F, tz, B.TABLE); P(tx + 1, F, tz, B.TABLE);
      chair(tx - 1, F, tz, FE); chair(tx + 2, F, tz, FW); chair(tx, F, tz + 1, FN);
      if (r() < 0.6) P(tx, F + 1, tz, B.LANTERN_HANG);
    }
    fill(i0 + 1, F, 95, i0 + 1, F + 3, 95, B.BRICKS); fill(i0 + 1, F, 97, i0 + 1, F + 3, 97, B.BRICKS); P(i0 + 1, F, 96, B.FURNACE); fill(i0 + 1, F + 2, 96, i0 + 1, F + 3, 96, B.BRICKS);
    P(i0 + 1, F, 102, B.HEDGE); P(i0 + 1, F, 90, B.HEDGE); P(39, F, 102, B.BOOKSHELF); P(40, F, 102, B.CRATE_SMALL);
    for (const z of [92, 97, 101]) P(37, F + 3, z, B.LANTERN_HANG);
    room('Inn', 37, F, 96, 6);
  }

  function warehouse() {
    const X0 = 64, X1 = 103, Z0 = 62, Z1 = 101, H = F + 9;
    fill(X0, GY, Z0, X1, GY, Z1, B.STONE_TILES);
    for (let y = F; y < H; y++) ring(X0, y, Z0, X1, Z1, y <= F + 2 ? B.BRICKS : B.PLANKS_DARK);
    for (let x = X0; x <= X1; x += 6) for (const z of [Z0, Z1]) fill(x, F, z, x, H, z, B.LOG_DARK);
    for (let z = Z0; z <= Z1; z += 6) for (const x of [X0, X1]) fill(x, F, z, x, H, z, B.LOG_DARK);
    fill(X0, H, Z0, X1, H, Z1, B.PLANKS_DARK);
    ring(X0, H + 1, Z0, X1, Z1, B.BRICKS);
    for (let x = X0 + 5; x < X1 - 3; x += 9) for (let z = Z0 + 6; z < Z1 - 3; z += 10) fill(x, H, z, x + 1, H, z + 1, B.WINDOW);
    for (let x = X0 + 3; x < X1; x += 6) for (const z of [Z0, Z1]) fill(x, F + 5, z, x + 1, F + 6, z, B.PANE);
    fill(X0, F, 79, X0, F + 4, 83, B.AIR);           // loading door (west)
    fill(80, F, Z0, 82, F + 3, Z0, B.AIR);           // north door
    // Loft along the north wall with stairs up and a railing.
    const LY = F + 4;
    fill(X0 + 1, LY, Z0 + 1, X1 - 1, LY, 69, B.PLANKS);
    for (let x = X0 + 1; x < X1; x++) if (x < 66 || x > 67) P(x, LY + 1, 69, B.FENCE);
    for (let k = 0; k <= 4; k++) for (const x of [66, 67]) { stairs(x, F + k, 74 - k, FN); if (k > 0) fill(x, F, 74 - k, x, F + k - 1, 74 - k, B.PLANKS_DARK); }
    fill(80, LY, Z0 + 1, 82, LY, 64, B.AIR);         // keep headroom over the north door
    clutter(70, LY + 1, 63, 78, 67, [B.CRATE, B.CRATE_SMALL, B.BARREL, B.ROPE_COIL, B.CHEST_SMALL], 0.45, 0.4);
    clutter(85, LY + 1, 63, 101, 67, [B.HAY, B.CRATE, B.BARREL, B.CRATE_SMALL, B.ROPE_COIL], 0.4, 0.4);
    room('Loft', 84, LY + 1, 66, 10);
    // Office under the loft.
    for (let y = F; y <= F + 3; y++) { fill(91, y, Z0 + 1, 91, y, 69, B.PLANKS); fill(91, y, 69, X1 - 1, y, 69, B.PLANKS); }
    fill(96, F, 69, 97, F + 2, 69, B.AIR);
    fill(93, F + 1, 69, 94, F + 2, 69, B.PANE); fill(99, F + 1, 69, 100, F + 2, 69, B.PANE); fill(91, F + 1, 65, 91, F + 2, 66, B.PANE);
    P(98, F, 64, B.TABLE); P(99, F, 64, B.TABLE); chair(98, F, 65, FN); P(99, F + 1, 64, B.LAMP);
    fill(102, F, 63, 102, F + 2, 66, B.BOOKSHELF); P(92, F, 63, B.CRATE_SMALL); P(93, F, 63, B.CRATE_SMALL); P(92, F + 1, 63, B.CRATE_SMALL);
    P(92, F, 68, B.HEDGE); P(102, F, 68, B.CHEST_SMALL); P(95, F, 63, B.SHELF); P(96, F, 63, B.SHELF);
    P(97, F + 3, 66, B.LANTERN_HANG);
    room('Office', 97, F, 66, 4);
    // Under the loft (west part): barrels along the wall.
    for (let x = 68; x <= 89; x++) if (x < 80 || x > 82) { if (r() < 0.7) P(x, F, 63, r() < 0.7 ? B.BARREL : B.CRATE); }
    // Racks: back-to-back shelving aisles with cross gaps.
    for (const [ax, bx] of [[72, 73], [79, 80], [86, 87]]) for (let z = 73; z <= 96; z++) {
      if ((z >= 80 && z <= 81) || (z >= 88 && z <= 89)) continue;
      for (const x of [ax, bx]) {
        P(x, F, z, B.SHELF);
        P(x, F + 1, z, r() < 0.75 ? B.SHELF : pick([B.CRATE_SMALL, B.BARREL, B.ROPE_COIL]));
        P(x, F + 2, z, r() < 0.55 ? B.SHELF : r() < 0.5 ? B.CRATE_SMALL : B.AIR);
        if (r() < 0.25) P(x, F + 3, z, pick([B.CRATE, B.CRATE_SMALL, B.BARREL]));
      }
    }
    room('Racks', 80, F, 84, 8);
    // Crate yard: stacks with gaps.
    for (let z = 90; z <= 99; z++) for (let x = 91; x <= 101; x++) {
      if ((x - 91) % 3 === 2 || (z - 90) % 4 === 3) continue;
      if (r() < 0.12) continue;
      const h = 1 + Math.floor(r() * 3);
      for (let k = 0; k < h; k++) P(x, F + k, z, k === h - 1 && r() < 0.3 ? B.CRATE_SMALL : B.CRATE);
    }
    room('Crate Yard', 96, F, 94, 6);
    // Hay storage.
    for (let z = 73; z <= 81; z++) for (let x = 94; x <= 101; x++) {
      if ((x + z) % 5 === 0 || r() < 0.2) continue;
      const h = 1 + Math.floor(r() * 3);
      for (let k = 0; k < h; k++) P(x, F + k, z, B.HAY);
    }
    room('Hay Store', 97, F, 77, 5);
    // Barrel corner and the loading area.
    clutter(65, F, 88, 70, 100, [B.BARREL, B.BARREL, B.BARREL, B.CRATE_SMALL, B.ROPE_COIL], 0.55, 0.15);
    for (let x = 67; x <= 69; x++) for (let z = 77; z <= 78; z++) P(x, F, z, B.SLAB_PLANK);
    P(67, F + 1, 77, B.CRATE); P(68, F + 1, 77, B.CRATE); P(69, F + 1, 78, B.CRATE_SMALL);
    cart(68, 84, true, [B.CRATE, B.BARREL, B.HAY]);
    room('Loading Bay', 70, F, 81, 5);
    for (let x = 70; x < X1; x += 8) for (let z = 74; z < Z1; z += 9) P(x, H - 1, z, B.LANTERN_HANG);
  }

  function border() {
    const L0 = 4, L1 = SX - 5;
    // Old garden wall: mossy stone with leaves growing over the top.
    const wallAt = (x, z) => { P(x, F, z, r() < 0.4 ? B.BRICKS_MOSSY : B.COBBLE); P(x, F + 1, z, r() < 0.3 ? B.BRICKS_MOSSY : r() < 0.5 ? B.COBBLE : B.STONE); P(x, F + 2, z, B.OAK_LEAF); };
    for (let i = L0; i <= L1; i++) { wallAt(i, L0); wallAt(i, L1); wallAt(L0, i); wallAt(L1, i); }
    for (let i = L0; i <= L1; i += 8) for (const [x, z] of [[i, L0], [i, L1], [L0, i], [L1, i]]) { fill(x, F, z, x, F + 3, z, B.LOG_DARK); P(x, F + 4, z, B.LANTERN); }
    // South gate.
    for (const x of [51, 60]) { fill(x, F, L1, x, F + 4, L1, B.PILLAR); P(x, F + 5, L1, B.LANTERN); }
    fill(52, F, L1, 59, F + 3, L1, B.IRON_BARS);
    fill(52, F + 4, L1, 59, F + 4, L1, B.POLISHED);
    lampPost(51, 101); lampPost(60, 101);
    for (let z = 66; z <= 100; z += 11) { lampPost(51, z); lampPost(60, z); }
    // Trees outside the hedge.
    for (let i = 2; i < SX - 2; i += 5 + Math.floor(r() * 3)) {
      for (const [x, z] of [[i, 1], [i, SZ - 2], [1, i], [SX - 2, i]]) tree(w, x, F, z, r, { log: B.LOG_DARK, leaf: r() < 0.25 ? B.LEAF_AUTUMN : B.OAK_LEAF, h: 5 + Math.floor(r() * 3) });
    }
    // Invisible walls: on top of the hedge ring and around the world edge.
    for (let i = 0; i < SX; i++) for (let y = 1; y < SY; y++) {
      for (const [x, z] of [[i, 0], [i, SZ - 1], [0, i], [SX - 1, i]]) P(x, y, z, B.BARRIER);
      if (i >= L0 && i <= L1 && y >= F + 3) for (const [x, z] of [[i, L0], [i, L1], [L0, i], [L1, i]]) if (air(x, y, z)) P(x, y, z, B.BARRIER);
    }
  }
}

export default { id: 'lanternfall', name: MAP_NAME, atmo: 'manorNight', build: buildMap };
