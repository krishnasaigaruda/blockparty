// Hide & Seek map: Honeybrook House. A two-storey family home with an attic
// under a steep gable roof: living room with a fireplace, dining room, hall
// with the stairs, kitchen, den; upstairs two bedrooms, a playroom, a guest
// room and the landing. Out back a patio, vegetable beds, a garden shed and a
// treehouse; out front a lawn, a picket fence and the driveway. The seekers
// wait in the garage until its door rolls up.
import { B, makeKit, F, GY, E, W, S, N } from './hskit.js';

export function build(w, r) {
  const k = makeKit(w, r);
  const { P, fill, clear, walls, put, putIf, room, floor, gable, flight, windows, door, clutter, lineProps, tableRow, tableSet, bed, lamp, tree, pick } = k;
  k.ground(B.TURF);

  // --- the house shell
  const X0 = 36, X1 = 72, Z0 = 44, Z1 = 70;
  const Y1 = F + 4, U = Y1 + 1, Y2 = U + 4, A = Y2 + 1;          // first floor slab 13, standing 14, attic floor 18, standing 19
  fill(X0 - 1, GY, Z0 - 1, X1 + 1, GY, Z1 + 1, B.COBBLE);
  floor(X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, GY, B.PARQUET);
  walls(X0, F, Z0, X1, Y1 - 1, Z1, B.RED_BRICK);
  walls(X0, Y1, Z0, X1, Y1, Z1, B.LOG_DARK);
  walls(X0, U, Z0, X1, Y2 - 1, Z1, B.WHITE_PLANKS);
  for (const x of [X0, 50, 60, X1]) for (const z of [Z0, Z1]) fill(x, F, z, x, Y2 - 1, z, B.LOG_DARK);
  for (const z of [57]) for (const x of [X0, X1]) fill(x, U, z, x, Y2 - 1, z, B.LOG_DARK);
  fill(X0 + 1, Y1, Z0 + 1, X1 - 1, Y1, Z1 - 1, B.PLANKS);
  fill(X0, Y2, Z0, X1, Y2, Z1, B.PLANKS_DARK);
  gable(X0, Z0, X1, Z1, Y2, 'x', B.STAIRS_DARK, B.WHITE_PLANKS, B.SLAB_DARK, B.LOG_DARK);
  for (const x of [X0, X1]) for (let z = Z0 + 6; z <= Z1 - 6; z++) P(x, A + 5, z, B.LOG_DARK);   // a beam across each gable end
  // Chimney on the west gable.
  fill(X0 - 1, F, 61, X0 - 1, Y2 + 12, 63, B.RED_BRICK);
  P(X0 - 1, Y2 + 13, 61, B.SLAB_STONE); P(X0 - 1, Y2 + 13, 63, B.SLAB_STONE);
  // Interior walls (both storeys) with doorways.
  for (const [y0, y1] of [[F, Y1 - 1], [U, Y2 - 1]]) {
    for (const x of [50, 60]) fill(x, y0, Z0 + 1, x, y1, Z1 - 1, B.PLASTER);
    fill(X0 + 1, y0, 57, 49, y1, 57, B.PLASTER);
    fill(61, y0, 57, X1 - 1, y1, 57, B.PLASTER);
    for (const z of [50, 63]) for (const x of [50, 60]) door(x, y0, z, x, z + 1);
    door(43, y0, 57, 44, 57); door(65, y0, 57, 66, 57);
  }
  // Doors out: front (south), back (north, from the hall), kitchen side door.
  door(55, F, Z1, 56, Z1); door(55, F, Z0, 56, Z0); door(X1, F, 48, X1, 48);
  windows(X0, Z0, X1, Z1, F + 1, { every: 5, skip: (x, z) => (z === Z1 && x >= 53 && x <= 57) || (z === Z0 && x >= 53 && x <= 57) || (x === X1 && z >= 46 && z <= 49) || x === 50 || x === 60 || z === 57 });
  windows(X0, Z0, X1, Z1, U + 1, { every: 5, skip: (x) => x === 50 || x === 60 });
  // Round-ish attic windows in the gables.
  for (const x of [X0, X1]) { fill(x, A + 2, 55, x, A + 3, 58, B.PANE); fill(x, A + 1, 56, x, A + 4, 57, B.PANE); }
  // Porch.
  fill(50, GY, Z1 + 1, 61, GY, Z1 + 3, B.PLANKS_DARK);
  for (const x of [50, 61]) fill(x, F, Z1 + 3, x, F + 3, Z1 + 3, B.FENCE_DARK);
  fill(49, F + 4, Z1 + 1, 62, F + 4, Z1 + 4, B.SLAB_DARK);
  P(53, F + 3, Z1 + 2, B.LANTERN_HANG); P(58, F + 3, Z1 + 2, B.LANTERN_HANG);
  put(51, F, Z1 + 1, B.BENCH_OAK, S); put(52, F, Z1 + 1, B.BENCH_OAK, S);
  P(59, F, Z1 + 1, B.POT_TREE); P(60, F, Z1 + 1, B.POT_RED); P(54, F, Z1 + 3, B.POT_TULIP); P(57, F, Z1 + 3, B.POT_TULIP);

  // --- ground floor
  // Living room: fireplace, sofas, coffee table, shelves.
  fill(X0 + 1, F, 61, X0 + 1, F + 3, 65, B.BRICKS);
  P(X0 + 1, F, 63, B.FURNACE); clear(X0 + 1, F + 1, 63, X0 + 1, F + 1, 63); P(X0 + 1, F + 2, 62, B.POT_FERN); P(X0 + 1, F + 2, 64, B.POT_FERN);
  for (let z = 61; z <= 65; z++) put(42, F, z, B.SOFA_RED, W);
  put(39, F, 60, B.SOFA_RED, S); put(40, F, 60, B.SOFA_RED, S); put(39, F, 66, B.SOFA_RED, N);
  P(39, F, 63, B.TABLE_WALNUT); P(40, F, 63, B.TABLE_WALNUT); P(39, F + 1, 63, B.TABLE_LAMP);
  for (let x = 38; x <= 41; x++) for (let z = 61; z <= 65; z++) putIf(x, F, z, B.CARPET_RED);
  fill(44, F, 69, 48, F, 69, B.BOOKSHELF);
  fill(44, F + 1, 69, 46, F + 1, 69, B.BOOKSHELF);
  P(48, F, 58, B.FLOOR_LAMP); P(38, F, 58, B.POT_TREE); P(38, F, 68, B.FLOOR_LAMP); P(49, F, 68, B.POT_FERN);
  put(47, F, 63, B.TV_FLAT, W); P(48, F, 63, B.CUPBOARD_WALNUT + W); P(48, F, 62, B.BASKET); P(48, F, 64, B.CRATE_SMALL);
  put(45, F, 59, B.CHAIR_WALNUT, S); P(46, F, 59, B.TABLE_WALNUT); P(46, F + 1, 59, B.TABLE_LAMP);
  lamp(43, Y1, 63); lamp(39, Y1, 59);
  room('Living Room', 43, F, 63, 5);
  // Dining room.
  tableRow(40, F, 51, 7, true, B.TABLE_DARK, B.CHAIR_DARK, 0.1);
  P(42, F + 1, 51, B.POT_TULIP); P(45, F + 1, 51, B.TABLE_LAMP);
  for (let x = 38; x <= 48; x += 2) put(x, F, 45, B.CUPBOARD_DARK, S);
  put(39, F, 45, B.CUPBOARD_DARK, S); P(41, F, 45, B.POT_FERN); P(43, F, 45, B.BASKET); P(45, F, 45, B.CRATE_SMALL); P(47, F, 45, B.POT_RED);
  P(X0 + 1, F, 49, B.BARREL); P(X0 + 1, F, 53, B.POT_TREE); P(49, F, 55, B.FLOOR_LAMP); P(X0 + 1, F, 56, B.CHEST_SMALL);
  lamp(43, Y1, 51); lamp(46, Y1, 51);
  room('Dining Room', 43, F, 51, 5);
  // Hall: stairs up, coat stand, console table.
  flight(52, F, 64, N, 5, B.STAIRS_WALNUT, B.PLANKS_DARK, 2);
  for (let z = 58; z <= 69; z++) { P(55, F, z, B.CARPET_BLUE); P(56, F, z, B.CARPET_BLUE); }
  P(58, F, 68, B.TABLE_OAK); P(58, F + 1, 68, B.TABLE_LAMP); P(59, F, 68, B.POT_FERN); P(59, F, 66, B.BASKET); P(59, F, 65, B.STOOL_OAK);
  P(51, F, 69, B.POT_TREE); P(52, F, 69, B.FENCE_DARK); P(52, F + 1, 69, B.FENCE_DARK);
  P(59, F, 46, B.CRATE_SMALL); P(58, F, 46, B.BASKET); P(51, F, 46, B.BARREL); P(51, F, 47, B.POT_RED); put(59, F, 52, B.BENCH_OAK, W); put(59, F, 53, B.BENCH_OAK, W);
  P(59, F, 58, B.FLOOR_LAMP); P(51, F, 57, B.CHEST_SMALL);
  lamp(55, Y1, 66); lamp(55, Y1, 49);
  room('Hall', 56, F, 56, 4);
  // Kitchen: counters along the back wall, an island, a pantry wall.
  const back = [B.FRIDGE, B.COUNTER, B.COUNTER, B.OVEN, B.COUNTER, B.COUNTER_SINK, B.COUNTER, B.COUNTER, B.OVEN, B.COUNTER];
  back.forEach((id, i) => { put(61 + i, F, 45, id, S); if (i % 3 !== 0) put(61 + i, F + 2, 45, B.CUPBOARD_WALNUT, S); });
  P(62, F + 1, 45, B.MICROWAVE + S); P(67, F + 1, 45, B.POT_FERN);
  for (let x = 64; x <= 68; x++) { put(x, F, 50, B.COUNTER, N); if (x % 2) put(x, F, 51, B.STOOL_OAK); }
  P(65, F + 1, 50, B.CRATE_FRUIT); P(67, F + 1, 50, B.BASKET);
  for (let z = 46; z <= 55; z++) if (z !== 48) put(X1 - 1, F, z, z % 3 === 0 ? B.FRIDGE : B.PANTRY_SHELF, W);
  tableSet(64, F, 54, B.TABLE_OAK, B.CHAIR_OAK, B.POT_TULIP);
  P(61, F, 55, B.BASKET); P(61, F, 54, B.BARREL); P(61, F, 47, B.CRATE_FRUIT); P(62, F, 56, B.TRASH_CAN); P(69, F, 56, B.CRATE_SMALL);
  lamp(66, Y1, 48); lamp(66, Y1, 53);
  room('Kitchen', 66, F, 51, 5);
  // Den: desk, bookshelves, an arcade cabinet, a sofa and a TV.
  for (let z = 59; z <= 68; z++) if (z !== 63 && z !== 64) P(X1 - 1, F, z, B.BOOKSHELF);
  fill(X1 - 1, F + 1, 59, X1 - 1, F + 1, 61, B.BOOKSHELF);
  put(62, F, 68, B.DESK_COMPUTER, N); put(62, F, 67, B.CHAIR_DARK, S); P(63, F, 68, B.TABLE_DARK); P(63, F + 1, 68, B.TABLE_LAMP);
  put(61, F, 59, B.GAME_CABINET, E); put(61, F, 60, B.GAME_CABINET, E);
  for (let x = 65; x <= 68; x++) put(x, F, 60, B.SOFA_BLUE, S);
  put(66, F, 64, B.TV_FLAT, N); P(67, F, 64, B.CUPBOARD_OAK + N); P(65, F, 64, B.POT_FERN);
  for (let x = 65; x <= 68; x++) for (let z = 61; z <= 63; z++) putIf(x, F, z, B.CARPET_LIGHT_BLUE);
  P(70, F, 58, B.FLOOR_LAMP); P(61, F, 66, B.POT_TREE); P(69, F, 68, B.CHEST_SMALL); P(70, F, 63, B.CRATE_SMALL);
  lamp(66, Y1, 63);
  room('Den', 66, F, 63, 5);

  // --- upstairs
  // Railing round the stair hole.
  for (let z = 59; z <= 63; z++) P(54, U, z, B.FENCE_DARK);
  P(52, U, 64, B.FENCE_DARK); P(53, U, 64, B.FENCE_DARK); P(54, U, 64, B.FENCE_DARK);
  // Landing: reading nook and the attic stairs.
  flight(57, U, 49, S, 5, B.STAIRS_WALNUT, B.PLANKS_DARK, 2);
  for (let z = 49; z <= 54; z++) P(55, U, z, B.FENCE_DARK);
  put(51, U, 66, B.SOFA_GREEN, E); put(51, U, 67, B.SOFA_GREEN, E); P(51, U, 68, B.FLOOR_LAMP); P(51, U, 69, B.POT_FERN);
  for (let x = 54; x <= 59; x++) if (x !== 56) P(x, U, 69, B.BOOKSHELF);
  P(59, U, 66, B.CHEST_SMALL); P(59, U, 65, B.BASKET); P(52, U, 46, B.POT_TREE); P(53, U, 46, B.CRATE_SMALL); P(51, U, 46, B.BARREL); P(59, U, 57, B.POT_RED); P(51, U, 56, B.TABLE_OAK); P(51, U + 1, 56, B.TABLE_LAMP);
  lamp(56, Y2, 60); lamp(53, Y2, 52);
  room('Landing', 56, U, 60, 4);
  // Main bedroom.
  bed(X0 + 1, U, 62, E, B.FLUFF_BLUE); bed(X0 + 1, U, 63, E, B.FLUFF_BLUE);
  P(X0 + 1, U, 61, B.TABLE_WALNUT); P(X0 + 1, U + 1, 61, B.TABLE_LAMP); P(X0 + 1, U, 64, B.TABLE_WALNUT); P(X0 + 1, U + 1, 64, B.TABLE_LAMP);
  P(X0 + 3, U, 62, B.CHEST_SMALL); P(X0 + 3, U, 63, B.CHEST_SMALL);
  for (let x = 44; x <= 48; x++) put(x, U, 68, B.CUPBOARD_WALNUT, N);
  for (let x = 40; x <= 43; x++) for (let z = 61; z <= 64; z++) putIf(x, U, z, B.CARPET_PURPLE);
  put(48, U, 59, B.SOFA_PURPLE, W); put(48, U, 60, B.SOFA_PURPLE, W); P(48, U, 61, B.FLOOR_LAMP); P(38, U, 68, B.POT_TREE); P(38, U, 58, B.BASKET); P(43, U, 58, B.POT_FERN);
  put(45, U, 58, B.DESK_COMPUTER, S); put(45, U, 59, B.CHAIR_WALNUT, N);
  lamp(43, Y2, 63);
  room('Main Bedroom', 43, U, 63, 5);
  // Kids' room: bunk-ish beds, toy boxes, plush blocks and glowing toy cubes.
  bed(38, U, 46, S, B.FLUFF_RED); bed(41, U, 46, S, B.FLUFF_LIME);
  P(39, U, 46, B.TABLE_CHERRY); P(39, U + 1, 46, B.TABLE_LAMP);
  const toys = [B.FLUFF_RED, B.FLUFF_YELLOW, B.FLUFF_BLUE, B.FLUFF_LIME, B.LAMP_PINK, B.LAMP_CYAN, B.CHEST_SMALL, B.BASKET];
  clutter(44, U, 46, 48, 48, toys, 0.5, 0.2);
  clutter(38, U, 53, 41, 56, toys, 0.35, 0.25);
  tableSet(45, U, 53, B.TABLE_CHERRY, B.STOOL_CHERRY);
  for (let z = 50; z <= 56; z += 2) P(49, U, z, B.BOOKSHELF);
  for (let x = 42; x <= 47; x++) for (let z = 50; z <= 51; z++) putIf(x, U, z, B.CARPET_YELLOW);
  lamp(43, Y2, 51);
  room('Kids Room', 43, U, 51, 5);
  // Playroom: toy train table, building-block piles, arcade corner, bean bags.
  for (let x = 63; x <= 68; x++) for (let z = 49; z <= 51; z++) P(x, U, z, B.TABLE_OAK);
  for (let x = 63; x <= 68; x++) { P(x, U + 1, 49, B.RAIL); P(x, U + 1, 51, B.RAIL); }
  P(65, U + 1, 50, B.POT_TREE); P(67, U + 1, 50, B.LAMP_YELLOW);
  clutter(61, U, 54, 65, 56, [B.FLUFF_PINK, B.FLUFF_CYAN, B.FLUFF_ORANGE, B.FLUFF_PURPLE, B.LAMP_LIME, B.LAMP_ORANGE], 0.45, 0.25);
  put(70, U, 46, B.GAME_CABINET, W); put(70, U, 47, B.GAME_CABINET, W); put(70, U, 48, B.TV_RETRO, W);
  for (let x = 61; x <= 66; x++) put(x, U, 45, x % 2 ? B.CUPBOARD_CHERRY : B.CHEST_SMALL, S);
  P(70, U, 55, B.FLUFF_RED); P(70, U, 54, B.FLUFF_BLUE); P(69, U, 56, B.FLUFF_YELLOW); P(70, U, 52, B.BASKET);
  lamp(66, Y2, 50); lamp(66, Y2, 54);
  room('Playroom', 66, U, 51, 5);
  // Guest room.
  bed(X1 - 1, U, 65, W, B.FLUFF_GREEN); bed(X1 - 1, U, 66, W, B.FLUFF_GREEN);
  P(X1 - 1, U, 64, B.TABLE_OAK); P(X1 - 1, U + 1, 64, B.TABLE_LAMP); P(X1 - 1, U, 67, B.POT_FERN);
  for (let x = 61; x <= 64; x++) put(x, U, 68, B.CUPBOARD_OAK, N);
  put(62, U, 59, B.DESK_COMPUTER, S); put(62, U, 60, B.CHAIR_OAK, N); P(61, U, 59, B.FLOOR_LAMP);
  put(68, U, 59, B.SOFA_ORANGE, S); put(69, U, 59, B.SOFA_ORANGE, S); P(70, U, 59, B.POT_TREE); P(65, U, 59, B.BASKET); P(61, U, 64, B.CHEST_SMALL);
  lamp(66, Y2, 63);
  room('Guest Room', 66, U, 63, 5);

  // --- attic: boxes, old furniture and cobwebs
  const old = [B.CRATE, B.CRATE_SMALL, B.CHEST_SMALL, B.BARREL, B.BASKET, B.CRATE_DARK, B.FLOOR_LAMP, B.CHAIR_OAK, B.SOFA_BROWN, B.TABLE_OAK];
  clutter(38, A, 47, 52, 52, old, 0.4, 0.35);
  clutter(38, A, 61, 53, 67, old, 0.4, 0.35);
  clutter(61, A, 47, 70, 52, old, 0.42, 0.35);
  clutter(60, A, 58, 70, 67, old, 0.4, 0.35);
  for (const x of [40, 48, 56, 64, 70]) P(x, A + 5, 57, B.LANTERN_HANG);
  for (const [x, z] of [[37, 47], [71, 47], [37, 67], [71, 67], [45, 48], [66, 66]]) putIf(x, A + 2, z, B.COBWEB);
  room('Attic West', 45, A, 57, 6);
  room('Attic East', 65, A, 57, 6);

  // --- garage: the seekers' room (its door opens when the hunt starts)
  const gDoor = [];
  for (let x = 78; x <= 80; x++) for (let y = F; y <= F + 2; y++) gDoor.push([x, y, 70]);
  const sr = k.seekerRoom(74, 54, 84, 70, F, B.RED_BRICK, gDoor, { ceil: B.PLANKS_DARK, floorId: B.SMOOTH_STONE, doorId: B.WHITE_PLANKS, yaw: Math.PI });
  gable(74, 54, 84, 70, F + 4, 'z', B.STAIRS_DARK, B.WHITE_PLANKS, B.SLAB_DARK, B.LOG_DARK);
  for (let z = 56; z <= 68; z += 3) { P(75, F + 1, z, B.TOOL_RACK + E); P(83, F + 1, z + 1, B.TOOL_RACK + W); }
  P(76, F + 3, 62, B.LANTERN_HANG);
  put(75, F, 55, B.BENCH_OAK, S); put(76, F, 55, B.BENCH_OAK, S); put(82, F, 55, B.BENCH_OAK, S); put(83, F, 55, B.BENCH_OAK, S);

  // --- driveway, front yard
  floor(77, 71, 81, 89, GY, (x) => (x === 77 || x === 81 ? B.SMOOTH_STONE : B.ASPHALT));
  floor(55, Z1 + 4, 56, 89, GY, B.PATH);
  for (let x = 23; x <= 89; x++) if (x < 54 || x > 57) if (x < 76 || x > 82) { P(x, F, 89, B.PICKET_FENCE); }
  for (const x of [54, 57]) { P(x, F, 89, B.FENCE_DARK); P(x, F + 1, 89, B.LANTERN); }
  P(52, F, 88, B.MAILBOX_RED); P(83, F, 72, B.BIN_GREEN); P(84, F, 72, B.BIN_BLUE); P(85, F, 72, B.TRASH_CAN); P(83, F, 73, B.TRASH_CAN);
  for (const [x, z] of [[50, 80], [62, 80], [50, 87], [62, 87]]) P(x, F, z, B.STREET_LAMP);
  put(44, F, 86, B.BENCH_OAK, N); put(45, F, 86, B.BENCH_OAK, N); P(46, F, 86, B.POT_RED);
  P(66, F, 80, B.WELL_BUCKET);
  for (let x = 37; x <= 72; x++) if (x < 49 || x > 62) { P(x, GY, Z1 + 2, B.LOAM); P(x, F, Z1 + 2, x % 4 === 0 ? B.HEDGE : x % 4 === 2 ? B.POT_TULIP : r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW); }
  for (const [x, z] of [[30, 78], [70, 84], [26, 86], [86, 84]]) tree(x, F, z, { h: 5 });
  for (const [x, z] of [[40, 77], [41, 77], [64, 76], [65, 76], [33, 84]]) P(x, F, z, B.HEDGE);
  P(42, F, 79, B.PLANTER); P(68, F, 77, B.PLANTER); P(36, F, 74, B.POT_TREE); P(73, F, 74, B.BASKET);
  room('Front Yard', 45, F, 80, 8);
  room('Driveway', 79, F, 78, 5);

  // --- back garden: patio, vegetable beds, shed, treehouse
  floor(49, 34, 62, 42, GY, B.STONE_TILES);
  tableSet(53, F, 38, B.TABLE_OAK, B.CHAIR_OAK, B.POT_TULIP); tableSet(58, F, 38, B.TABLE_OAK, B.CHAIR_OAK);
  fill(56, F, 35, 56, F + 2, 35, B.FENCE); fill(55, F + 3, 34, 57, F + 3, 36, B.SLAB_CONCRETE_ORANGE);
  P(61, F, 41, B.FURNACE); put(61, F, 40, B.COUNTER, W); put(61, F, 42, B.COUNTER, W); P(50, F, 41, B.POT_TREE); P(50, F, 35, B.POT_FERN); P(61, F, 35, B.BARREL);
  for (const x of [49, 62]) P(x, F, 43, B.STREET_LAMP);
  room('Patio', 55, F, 38, 5);
  for (let z = 26; z <= 40; z += 2) for (let x = 25; x <= 44; x++) {
    if (x === 34 || x === 35) continue;
    if (z > 34 && x < 36) continue;
    P(x, GY, z, B.LOAM);
    const v = r();
    P(x, F, z, v < 0.25 ? B.PUMPKIN : v < 0.45 ? B.MELON : v < 0.6 ? B.HEDGE : v < 0.75 ? B.FERN : B.AIR);
  }
  P(36, F, 41, B.BASKET); P(37, F, 41, B.CRATE_FRUIT); P(44, F, 41, B.WELL_BUCKET); P(30, F, 41, B.CRATE_FRUIT); P(31, F, 41, B.BASKET);
  room('Vegetable Patch', 35, F, 32, 7);
  // Shed in the back corner.
  const s0 = 24, s1 = 32, t0 = 24, t1 = 31;
  floor(s0, t0, s1, t1, GY, B.PLANKS_DARK);
  walls(s0, F, t0, s1, F + 3, t1, B.WEATHERED_PLANKS);
  for (const x of [s0, s1]) for (const z of [t0, t1]) fill(x, F, z, x, F + 3, z, B.LOG_DARK);
  gable(s0, t0, s1, t1, F + 4, 'x', B.STAIRS_DARK, B.WEATHERED_PLANKS, B.SLAB_DARK);
  door(28, F, t1, 28, t1); P(26, F + 1, t1, B.PANE); P(30, F + 1, t1, B.PANE);
  clutter(s0 + 1, F, t0 + 1, s1 - 1, t0 + 2, [B.BARREL, B.CRATE, B.CRATE_SMALL, B.BASKET, B.DRUM_GREEN, B.POT_RED], 0.6, 0.3);
  P(s0 + 1, F, t1 - 1, B.CRAFTING); P(s1 - 1, F, t1 - 1, B.BARREL); P(s1 - 1, F, t1 - 2, B.POT_FERN);
  P(28, F + 3, 27, B.LANTERN_HANG);
  room('Garden Shed', 28, F, 27, 3);
  // Treehouse.
  const tx = 82, tz = 32, TY = F + 5;
  fill(tx, F, tz, tx, TY + 6, tz, B.OAK_LOG);
  fill(tx - 2, TY, tz - 2, tx + 2, TY, tz + 2, B.PLANKS);
  for (let x = tx - 2; x <= tx + 2; x++) { P(x, TY + 1, tz - 2, B.WEATHERED_PLANKS); P(x, TY + 1, tz + 2, B.WEATHERED_PLANKS); }
  for (let z = tz - 2; z <= tz + 2; z++) { P(tx + 2, TY + 1, z, B.WEATHERED_PLANKS); if (z !== tz) P(tx - 2, TY + 1, z, B.WEATHERED_PLANKS); }
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) fill(tx + dx, TY + 1, tz + dz, tx + dx, TY + 2, tz + dz, B.LOG);
  gable(tx - 2, tz - 2, tx + 2, tz + 2, TY + 3, 'x', B.STAIRS_PLANK, B.WEATHERED_PLANKS);
  for (let dy = 3; dy <= 6; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) + Math.abs(dz) >= 4 && Math.abs(dx) + Math.abs(dz) <= 5 && k.air(tx + dx, TY + dy, tz + dz) && r() < 0.8) P(tx + dx, TY + dy, tz + dz, B.OAK_LEAF);
  flight(tx - 8, F, tz, E, 6, B.STAIRS_PLANK, B.PLANKS_DARK);
  P(tx - 1, TY + 1, tz - 1, B.CHEST_SMALL); P(tx + 1, TY + 1, tz - 1, B.CRATE_SMALL); P(tx + 1, TY + 1, tz + 1, B.FLUFF_YELLOW); P(tx - 1, TY + 1, tz + 1, B.BASKET);
  P(tx, TY + 3, tz + 1, B.LANTERN_HANG);
  room('Treehouse', tx, TY + 1, tz, 2);
  for (const [x, z] of [[70, 26], [46, 25], [88, 40], [64, 30]]) tree(x, F, z, { h: 5 });
  for (const [x, z] of [[66, 36], [67, 36], [72, 40], [45, 36]]) P(x, F, z, B.HEDGE);
  P(68, F, 26, B.BASKET); P(87, F, 26, B.CRATE); P(86, F, 26, B.CRATE_SMALL); P(88, F, 50, B.BARREL); P(88, F, 51, B.BARREL); P(87, F, 50, B.DRUM_BLUE);
  room('Back Lawn', 75, F, 40, 7);

  // --- boundary: a tall leafy wall round the plot, trees beyond
  for (let i = 22; i <= 90; i++) for (const [x, z] of [[i, 22], [i, 90], [22, i], [90, i]]) { P(x, F, z, B.OAK_LEAF); P(x, F + 1, z, B.OAK_LEAF); }   // leafy boundary (not a prop)
  k.bounds(22, 22, 90, 90);
  for (let i = 16; i <= 96; i += 6) for (const [x, z] of [[i, 18], [i, 94], [18, i], [94, i]]) tree(x, F, z, { h: 5 + Math.floor(r() * 2), leaf: r() < 0.3 ? B.LEAF_AUTUMN : B.OAK_LEAF });
  k.lawn(23, 23, 89, 89, 0.05);

  const spawns = k.spawnGrid(38, 76, 48, 84, F, 2);
  return { spawns, lobby: { x: 45.5, y: F, z: 80.5, yaw: 0 }, rooms: k.rooms, ...sr, release: { x: 79.5, y: F, z: 72.5 }, bounds: { x0: 23, z0: 23, x1: 89, z1: 89 }, voidY: -5 };
}

export default { id: 'honeybrook', name: 'Honeybrook House', atmo: 'goldenDay', build };
