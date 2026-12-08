// Hide & Seek map: Stonehollow Keep. A stone keep behind a curtain wall, at
// dusk. Ground floor: the great kitchen (hearth, prep tables, sacks and
// barrels), the pantry and the bakehouse, and a tall banquet hall; a wine
// cellar under the kitchen; upstairs off the hall gallery: the servants'
// dorm, the linen room, the lord's chamber and the study. The courtyard has
// a well, carts, a stable, a smithy and herb beds. The seekers wait in the
// gatehouse guardroom.
import { B, makeKit, F, GY, E, W, S, N } from './hskit.js';

export function build(w, r) {
  const k = makeKit(w, r);
  const { P, fill, clear, walls, put, putIf, room, floor, flight, door, clutter, lineProps, tableRow, tableSet, bed, lamp, tree, pick } = k;
  k.ground(B.TURF);

  const X0 = 32, X1 = 80, Z0 = 26, Z1 = 60;
  const Y1 = F + 5, U = Y1 + 1, TOP = U + 5;                     // slab 14, upstairs 15, roof 20
  const FOOD = [B.MELON, B.PUMPKIN, B.BASKET, B.CRATE_FRUIT, B.WELL_BUCKET, B.HAY];
  const STORE = [B.BARREL, B.BARREL_DARK, B.SANDBAGS, B.CRATE, B.CRATE_SMALL, B.BASKET, B.CRATE_FRUIT];
  const merlons = (x0, z0, x1, z1, y, id = B.BRICKS) => {
    for (let x = x0; x <= x1; x++) for (const z of [z0, z1]) if ((x - x0) % 2 === 0) P(x, y, z, id);
    for (let z = z0; z <= z1; z++) for (const x of [x0, x1]) if ((z - z0) % 2 === 0) P(x, y, z, id);
  };

  // --- courtyard and curtain wall
  floor(27, 23, 85, 89, GY, (x, z) => (r() < 0.6 ? B.COBBLE : r() < 0.5 ? B.GRAVEL : B.MOSSY_COBBLE));
  walls(26, F, 22, 86, F + 5, 90, B.BRICKS);
  for (let x = 26; x <= 86; x++) for (let y = F; y <= F + 5; y++) for (const z of [22, 90]) if (r() < 0.15) P(x, y, z, B.BRICKS_MOSSY);
  merlons(26, 22, 86, 90, F + 6);
  for (const [tx, tz] of [[26, 22], [86, 22], [26, 90], [86, 90]]) { fill(tx - 2, F, tz - 2, tx + 2, F + 8, tz + 2, B.BRICKS); merlons(tx - 2, tz - 2, tx + 2, tz + 2, F + 9); }
  for (let x = 30; x <= 82; x += 8) { P(x, F + 3, 89, B.WALL_LANTERN + N); }
  for (let z = 64; z <= 86; z += 8) { P(27, F + 3, z, B.WALL_LANTERN + E); P(85, F + 3, z, B.WALL_LANTERN + W); }

  // --- the keep
  fill(X0, GY, Z0, X1, GY, Z1, B.STONE_TILES);
  walls(X0, F, Z0, X1, TOP - 1, Z1, B.BRICKS);
  for (let x = X0; x <= X1; x++) for (let y = F; y < TOP; y++) for (const z of [Z0, Z1]) if (r() < 0.1) P(x, y, z, B.BRICKS_MOSSY);
  fill(X0, TOP, Z0, X1, TOP, Z1, B.DARK_STONE);
  merlons(X0, Z0, X1, Z1, TOP + 1);
  for (const [tx, tz] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]]) { fill(tx - 2, F, tz - 2, tx + 2, TOP + 5, tz + 2, B.BRICKS); merlons(tx - 2, tz - 2, tx + 2, tz + 2, TOP + 6); P(tx, TOP + 6, tz, B.LANTERN); }
  fill(X0 + 1, Y1, Z0 + 1, X1 - 1, Y1, 47, B.PLANKS_DARK);                 // floor over the kitchen side and the hall gallery
  // Arrow-slit windows.
  for (let x = X0 + 4; x <= X1 - 4; x += 4) for (const z of [Z0, Z1]) { if (z === Z1 && x >= 53 && x <= 59) continue; fill(x, F + 2, z, x, F + 3, z, B.PANE); fill(x, U + 1, z, x, U + 3, z, B.PANE); }
  for (let z = Z0 + 4; z <= Z1 - 4; z += 4) for (const x of [X0, X1]) { fill(x, F + 2, z, x, F + 3, z, B.PANE); fill(x, U + 1, z, x, U + 3, z, B.PANE); }
  // Interior walls.
  fill(X0 + 1, F, 44, X1 - 1, Y1 - 1, 44, B.BRICKS);
  fill(56, F, Z0 + 1, 56, Y1 - 1, 43, B.BRICKS);
  fill(57, F, 36, X1 - 1, Y1 - 1, 36, B.PLANKS_DARK);
  fill(X0 + 1, U, 44, X1 - 1, TOP - 1, 44, B.BRICKS);
  fill(45, U, Z0 + 1, 45, TOP - 1, 43, B.PLANKS_DARK);
  fill(56, U, Z0 + 1, 56, TOP - 1, 43, B.BRICKS);
  fill(57, U, 36, X1 - 1, TOP - 1, 36, B.PLANKS_DARK);
  door(43, F, 44, 44, 44, 3); door(67, F, 44, 68, 44); door(70, F, 36, 71, 36); door(56, F, 40, 56, 41);
  for (const x of [40, 50, 62, 74]) door(x, U, 44, x + 1, 44);
  door(45, U, 35, 45, 36); door(70, U, 36, 71, 36);
  door(55, F, Z1, 57, Z1, 3);
  // Porch steps and banners on the front.
  for (const x of [53, 59]) { P(x, F, Z1 + 1, B.PILLAR); P(x, F + 1, Z1 + 1, B.PILLAR); P(x, F + 2, Z1 + 1, B.LANTERN); }
  for (const x of [50, 62]) put(x, F + 4, Z1 + 1, B.BANNER_RED, S);

  // --- great kitchen
  fill(38, F, Z0 + 1, 48, Y1 - 1, 28, B.RED_BRICK);
  for (const x of [40, 43, 46]) { P(x, F, 28, B.FURNACE); clear(x, F + 1, 28, x, F + 1, 28); P(x, F + 2, 28, B.POT_RED); }
  fill(41, Y1, Z0 + 1, 45, TOP + 4, 27, B.RED_BRICK); P(43, TOP + 5, 27, B.SLAB_STONE);
  for (const z of [32, 36]) { tableRow(36, F, z, 14, true, B.TABLE_DARK, B.STOOL_DARK, 0.45); for (let x = 36; x < 50; x++) if (r() < 0.55) P(x, F + 1, z, pick(FOOD)); }
  lineProps(X0 + 1, 29, X0 + 1, 43, F, STORE, E, 0.8);
  lineProps(X0 + 2, 41, X0 + 6, 43, F, STORE, E, 0.5);
  for (const x of [50, 51]) for (let z = 29; z <= 31; z++) P(x, F, z, B.OAK_LOG);
  for (let z = 29; z <= 34; z++) put(55, F, z, B.PANTRY_SHELF, W);
  P(49, F, 29, B.WELL_BUCKET); P(37, F, 29, B.ANVIL_BLOCK); P(35, F, 29, B.CRAFTING);
  for (let z = 38; z <= 42; z++) P(52, F, z, B.FENCE_DARK);
  for (const [x, z] of [[38, 31], [46, 31], [38, 38], [46, 38], [42, 34]]) lamp(x, Y1, z);
  room('Kitchen', 43, F, 35, 7);
  // Wine cellar under the kitchen (stairs by the east wall).
  const CY = 4;
  clear(X0 + 1, CY, Z0 + 1, 55, CY + 3, 43);
  floor(X0 + 1, Z0 + 1, 55, 43, CY - 1, B.STONE_TILES);
  flight(53, CY, 42, N, 5, B.STAIRS_STONE, B.BRICKS, 2);
  for (const z of [29, 30, 34, 35]) for (let x = 35; x <= 50; x++) { if (x === 42 || x === 43) continue; P(x, CY, z, B.BARREL_DARK); if (r() < 0.6) P(x, CY + 1, z, B.BARREL_DARK); }
  clutter(34, CY, 38, 50, 42, [B.BARREL, B.CRATE, B.CRATE_SMALL, B.SANDBAGS, B.BARREL_DARK, B.CHEST_SMALL], 0.35, 0.3);
  for (const [x, z] of [[33, 27], [55, 27], [33, 43], [47, 43]]) putIf(x, CY + 2, z, B.COBWEB);
  for (const [x, z] of [[38, 32], [46, 32], [42, 39]]) P(x, CY + 3, z, B.LANTERN_HANG);
  room('Wine Cellar', 42, CY, 36, 7);
  // Pantry: shelves round the walls, food crates in the middle.
  for (let x = 58; x <= 78; x++) if (x !== 70 && x !== 71) put(x, F, 27, B.PANTRY_SHELF, S);
  for (let z = 28; z <= 35; z++) put(79, F, z, B.PANTRY_SHELF, W);
  clutter(59, F, 30, 76, 34, [...FOOD, B.SANDBAGS, B.BARREL, B.CRATE_FRUIT], 0.45, 0.35);
  for (const x of [62, 70, 76]) lamp(x, Y1, 31);
  room('Pantry', 68, F, 31, 6);
  // Bakehouse / scullery.
  for (const x of [58, 59, 60]) P(x, F, 37, B.FURNACE);
  fill(58, F + 1, 37, 60, Y1 - 1, 37, B.RED_BRICK);
  for (let x = 63; x <= 76; x++) if (x % 5 !== 0) { P(x, F, 40, B.TABLE_OAK); if (r() < 0.6) P(x, F + 1, 40, pick([B.BASKET, B.CRATE_FRUIT, B.WELL_BUCKET, B.MELON])); }
  lineProps(78, 37, 79, 43, F, [B.BARREL, B.SANDBAGS, B.BASKET, B.WELL_BUCKET], W, 0.7);
  lineProps(57, 42, 64, 43, F, [B.CRATE, B.BASKET, B.BARREL, B.HAY], N, 0.55);
  for (const x of [62, 72]) lamp(x, Y1, 40);
  room('Bakehouse', 68, F, 40, 5);
  // Banquet hall: long tables, high table, pillars, fireplace, chandeliers.
  for (const x of [38, 46, 54, 62, 70]) { fill(x, F, 48, x, Y1 - 1, 48, B.PILLAR); fill(x, F, 58, x, F + 4, 58, B.PILLAR); }
  for (let x = X0 + 1; x <= X1 - 1; x++) if (x < 76 || x > 79) P(x, U, 48, B.FENCE_DARK);
  for (const z of [51, 55]) { tableRow(39, F, z, 30, true, B.TABLE_DARK, B.CHAIR_DARK, 0.2); for (let x = 39; x < 69; x++) if (r() < 0.4) P(x, F + 1, z, pick([B.MELON, B.PUMPKIN, B.BASKET, B.CRATE_FRUIT, B.LANTERN])); }
  for (let z = 50; z <= 56; z++) P(35, F, z, B.TABLE_WALNUT);
  put(34, F, 53, B.CHAIR_WALNUT, E); put(34, F, 51, B.CHAIR_DARK, E); put(34, F, 55, B.CHAIR_DARK, E);
  for (const z of [50, 53, 56]) P(35, F + 1, z, pick([B.LANTERN, B.CRATE_FRUIT, B.MELON]));
  fill(X1 - 1, F, 53, X1 - 1, F + 4, 57, B.RED_BRICK); P(X1 - 1, F, 55, B.FURNACE); clear(X1 - 1, F + 1, 55, X1 - 1, F + 1, 55);
  put(75, F, 54, B.CHAIR_DARK, E); put(75, F, 56, B.CHAIR_DARK, E); P(73, F, 59, B.BARREL); P(72, F, 59, B.BARREL); P(X0 + 1, F, 59, B.BARREL); P(X0 + 2, F, 59, B.CHEST_SMALL);
  for (const x of [40, 48, 56, 64]) for (const z of [53]) { fill(x, TOP - 2, z, x, TOP - 1, z, B.FENCE_DARK); P(x, TOP - 3, z, B.LANTERN_HANG); }
  for (let x = 36; x <= 76; x += 5) { put(x, F + 3, 59, B.BANNER_RED, N); put(x + 2, U + 1, 49, B.BANNER_BLUE, S); }
  flight(77, F, 53, N, 6, B.STAIRS_DARK, B.BRICKS, 2);
  room('Banquet Hall', 56, F, 53, 9);
  room('Hall Gallery', 56, U, 46, 6);
  for (let x = X0 + 2; x <= X1 - 2; x += 6) putIf(x, U, 45, pick([B.CHEST_SMALL, B.BARREL, B.POT_FERN, B.CRATE_SMALL]));

  // --- upstairs
  // Servants' dorm.
  for (let x = 34; x <= 43; x += 3) { bed(x, U, Z0 + 1, S, B.FLUFF_BROWN); P(x, U, Z0 + 3, B.CHEST_SMALL); bed(x, U, 43, N, B.FLUFF_BROWN); P(x, U, 41, B.CHEST_SMALL); }
  for (let z = 32; z <= 37; z++) if (z !== 35) put(X0 + 1, U, z, B.CUPBOARD_DARK, E);
  tableSet(39, U, 35, B.TABLE_DARK, B.STOOL_DARK, B.LANTERN);
  lamp(38, TOP, 31); lamp(38, TOP, 39);
  room('Servants Dorm', 39, U, 35, 5);
  // Linen room: stacks of folded linen, chests and baskets.
  clutter(46, U, 27, 55, 43, [B.FLUFF_WHITE, B.FLUFF_WHITE, B.FLUFF_LIGHT_GRAY, B.CHEST_SMALL, B.BASKET, B.CRATE_SMALL, B.BARREL], 0.42, 0.45);
  lamp(50, TOP, 35);
  room('Linen Room', 50, U, 35, 4);
  // Lord's chamber.
  bed(62, U, 27, S, B.FLUFF_RED); bed(63, U, 27, S, B.FLUFF_RED);
  P(61, U, 27, B.TABLE_WALNUT); P(61, U + 1, 27, B.LANTERN); P(64, U, 27, B.TABLE_WALNUT);
  P(62, U, 29, B.CHEST_SMALL); P(63, U, 29, B.CHEST_SMALL);
  for (let x = 70; x <= 78; x++) if (x !== 72) put(x, U, 27, B.CUPBOARD_WALNUT, S);
  for (let x = 66; x <= 74; x++) for (let z = 30; z <= 34; z++) putIf(x, U, z, B.CARPET_RED);
  put(76, U, 33, B.SOFA_RED, W); put(76, U, 34, B.SOFA_RED, W); P(78, U, 35, B.POT_TREE); P(58, U, 35, B.POT_FERN); put(58, U, 31, B.CHAIR_WALNUT, E);
  lamp(66, TOP, 31); lamp(74, TOP, 31);
  room('Lords Chamber', 68, U, 31, 6);
  // Study: bookshelves and desks.
  for (let x = 58; x <= 78; x++) if (x !== 70 && x !== 71 && x !== 62 && x !== 63) fill(x, U, 37, x, U + 1, 37, B.BOOKSHELF);
  for (const x of [60, 66, 74]) { P(x, U, 41, B.TABLE_WALNUT); P(x + 1, U, 41, B.TABLE_WALNUT); put(x, U, 42, B.CHAIR_WALNUT, N); P(x + 1, U + 1, 41, B.LANTERN); }
  P(79, U, 43, B.CHEST_SMALL); P(57, U, 43, B.BOOKSHELF); P(57, U, 39, B.BOOKSHELF); P(79, U, 39, B.POT_FERN);
  lamp(68, TOP, 40);
  room('Study', 68, U, 40, 5);

  // --- courtyard
  // Well.
  const wx = 55, wz = 72;
  fill(wx, GY, wz, wx + 2, GY, wz + 2, B.COBBLE);
  for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) fill(wx + dx, F, wz + dz, wx + dx, F + 1, wz + dz, B.FENCE_DARK);
  for (const [dx, dz] of [[1, 0], [0, 1], [2, 1], [1, 2]]) P(wx + dx, F, wz + dz, B.COBBLE);
  P(wx + 1, F, wz + 1, B.WATER); P(wx + 1, GY, wz + 1, B.WATER);
  for (let dx = -1; dx <= 3; dx++) for (let k2 = 0; k2 < 2; k2++) { P(wx + dx, F + 2 + k2, wz - 1 + k2, B.STAIRS_DARK + S); P(wx + dx, F + 2 + k2, wz + 3 - k2, B.STAIRS_DARK + N); }
  for (let dx = -1; dx <= 3; dx++) P(wx + dx, F + 3, wz + 1, B.SLAB_DARK);
  P(wx + 3, F, wz + 3, B.WELL_BUCKET); P(wx - 1, F, wz + 3, B.BARREL);
  room('Well', 56, F, 73, 5);
  // Carts of hay and crates.
  const cart = (x, z, cargo) => { for (let i = 0; i < 3; i++) P(x + i, F, z, B.SLAB_PLANK); P(x - 1, F, z, B.FENCE_DARK); for (let i = 0; i < 2; i++) P(x + i, F + 1, z, pick(cargo)); };
  cart(42, 70, [B.HAY, B.CRATE, B.PUMPKIN]); cart(66, 78, [B.CRATE, B.BARREL, B.HAY]); cart(45, 82, [B.HAY, B.HAY, B.SANDBAGS]);
  // Training dummies and archery targets.
  for (const x of [64, 67, 70]) { P(x, F, 67, B.FENCE_DARK); P(x, F + 1, 67, B.HAY); P(x, F + 2, 67, B.PUMPKIN); }
  for (const x of [73, 76]) { fill(x, F, 64, x, F + 1, 64, B.HAY); P(x, F + 2, 64, B.FLUFF_RED); }
  // Stable along the west wall.
  fill(27, F + 4, 63, 34, F + 4, 84, B.SLAB_DARK);
  for (let z = 63; z <= 84; z += 3) fill(34, F, z, 34, F + 3, z, B.LOG_DARK);
  for (let z = 64; z <= 83; z++) if (z % 3 !== 0) { if (r() < 0.6) P(27, F, z, B.HAY); if (r() < 0.3) P(27, F + 1, z, B.HAY); if (z % 3 === 1) P(30, F, z, B.FENCE_DARK); }
  clutter(28, F, 64, 33, 83, [B.HAY, B.BARREL, B.WELL_BUCKET, B.SANDBAGS, B.CRATE], 0.18, 0.4);
  for (const z of [66, 75, 82]) P(32, F + 3, z, B.LANTERN_HANG);
  room('Stable', 30, F, 73, 5);
  // Smithy along the east wall.
  fill(78, F + 4, 63, 85, F + 4, 80, B.SLAB_DARK);
  for (let z = 63; z <= 80; z += 4) fill(78, F, z, 78, F + 3, z, B.LOG_DARK);
  fill(84, F, 66, 85, F + 2, 68, B.RED_BRICK); P(83, F, 67, B.FURNACE); P(83, F, 66, B.FURNACE);
  P(81, F, 70, B.ANVIL_BLOCK); P(81, F, 74, B.ANVIL_BLOCK); P(84, F, 72, B.WELL_BUCKET);
  for (let z = 70; z <= 79; z++) if (z % 2) put(85, F + 1, z, B.TOOL_RACK, W);
  clutter(79, F, 75, 84, 79, [B.BARREL, B.CRATE, B.CRATE_SMALL, B.SANDBAGS, B.OAK_LOG], 0.35, 0.3);
  for (const z of [68, 76]) P(81, F + 3, z, B.LANTERN_HANG);
  room('Smithy', 81, F, 72, 5);
  // Herb beds and trees.
  for (const [bx, bz] of [[38, 75], [46, 75], [62, 84], [70, 84]]) {
    for (let x = bx; x < bx + 5; x++) for (let z = bz; z < bz + 2; z++) { P(x, GY, z, B.LOAM); P(x, F, z, pick([B.FERN, B.HEDGE, B.PUMPKIN, B.FLOWER_RED, B.TALL_GRASS])); }
  }
  for (const [x, z] of [[37, 86], [75, 70], [40, 64]]) tree(x, F, z, { h: 5, leaf: B.LEAF_AUTUMN });
  clutter(36, F, 61, 76, 62, [B.BARREL, B.CRATE, B.HAY, B.SANDBAGS], 0.12, 0.3);
  for (const [x, z] of [[40, 68], [72, 72], [50, 86], [62, 70]]) { fill(x, F, z, x, F + 2, z, B.FENCE_DARK); P(x, F + 3, z, B.LANTERN); }
  room('Courtyard West', 44, F, 76, 6);
  room('Courtyard East', 68, F, 76, 6);
  room('Behind the Keep', 56, F, 24, 4);
  clutter(28, F, 23, 84, 25, [B.BARREL, B.CRATE, B.HAY, B.OAK_LOG, B.SANDBAGS], 0.12, 0.3);

  // --- gatehouse: the seekers' guardroom (door into the courtyard)
  const gDoor = [];
  for (let x = 55; x <= 57; x++) for (let y = F; y <= F + 2; y++) gDoor.push([x, y, 84]);
  fill(49, F, 84, 63, F + 8, 90, B.BRICKS);
  merlons(49, 84, 63, 90, F + 9);
  const sr = k.seekerRoom(50, 84, 62, 89, F, B.BRICKS, gDoor, { ceil: B.PLANKS_DARK, floorId: B.STONE_TILES, doorId: B.PLANKS_DARK, h: 5, yaw: 0 });
  put(51, F, 88, B.BENCH_DARK, N); put(52, F, 88, B.BENCH_DARK, N); put(60, F, 88, B.BENCH_DARK, N); put(61, F, 88, B.BENCH_DARK, N);
  for (const x of [52, 60]) put(x, F + 3, 85, B.BANNER_RED, S);
  fill(54, F + 4, 83, 58, F + 4, 83, B.BRICKS);
  for (const x of [53, 59]) P(x, F + 3, 83, B.WALL_LANTERN + N);

  k.bounds(26, 22, 86, 90);
  const spawns = k.spawnGrid(44, 64, 68, 68, F, 3);
  return { spawns, lobby: { x: 56.5, y: F, z: 66.5, yaw: Math.PI }, rooms: k.rooms, ...sr, release: { x: 56.5, y: F, z: 81.5 }, bounds: { x0: 27, z0: 23, x1: 85, z1: 89 }, voidY: -5 };
}

export default { id: 'stonehollow', name: 'Stonehollow Keep', atmo: 'twilight', build };
