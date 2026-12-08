// Hide & Seek map: Brightfield School. A two-storey school round a long
// locker corridor: classrooms full of desks, a library, a cafeteria, a tall
// gym, a science lab, an art room, a music room and a staff room, with a
// playground, a sports court and a bike shed outside. The seekers wait in
// the head teacher's office by the entrance lobby.
import { B, makeKit, F, GY, E, W, S, N } from './hskit.js';

export function build(w, r) {
  const k = makeKit(w, r);
  const { P, fill, clear, walls, put, putIf, room, floor, checker, gable, hip, flight, windows, door, clutter, lineProps, tableRow, tableSet, lamp, tree, pick } = k;
  k.ground(B.TURF);

  const X0 = 28, X1 = 84, Z0 = 28, Z1 = 64;
  const Y1 = F + 4, U = Y1 + 1, TOP = U + 4;                      // slab 13, upstairs 14, roof base 18
  const DESK = B.TABLE_ASHWOOD, SEAT = B.CHAIR_ASHWOOD;
  const LOCKERS = [B.FRIDGE_STEEL, B.FRIDGE_STEEL, B.CUPBOARD_ASHWOOD];

  // --- shell
  fill(X0, GY, Z0, X1, GY, Z1, B.SMOOTH_STONE);
  floor(X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, GY, checker(B.CONCRETE_WHITE, B.CONCRETE_LIGHT_GRAY));
  walls(X0, F, Z0, X1, TOP - 1, Z1, B.RED_BRICK);
  walls(X0, Y1, Z0, X1, Y1, Z1, B.CONCRETE_WHITE);
  for (let x = X0; x <= X1; x += 8) for (const z of [Z0, Z1]) fill(x, F, z, x, TOP - 1, z, B.CONCRETE_WHITE);
  fill(X0 + 1, Y1, Z0 + 1, X1 - 1, Y1, Z1 - 1, B.CONCRETE_LIGHT_GRAY);
  floor(X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, Y1, B.PARQUET);
  clear(62, Y1, 49, X1 - 1, Y1, Z1 - 1);                             // the gym is double height
  windows(X0, Z0, X1, Z1, F + 1, { every: 4, wd: 2, ht: 2, id: B.WINDOW_MODERN, skip: (x, z) => x % 8 === 0 || (x + 1) % 8 === 0 || (z === Z1 && x >= 53 && x <= 59) });
  windows(X0, Z0, X1, Z1, U + 1, { every: 4, wd: 2, ht: 2, id: B.WINDOW_MODERN, skip: (x) => x % 8 === 0 || (x + 1) % 8 === 0 });
  // Roof: a low hip of slate with a flat top and a little clock tower over the entrance.
  fill(X0, TOP, Z0, X1, TOP, Z1, B.CONCRETE_LIGHT_GRAY);
  hip(X0, Z0, X1, Z1, TOP, B.STAIRS_SLATE_BRICK, B.DARK_BRICKS, 5);
  fill(53, TOP, 58, 59, TOP + 8, 64, B.RED_BRICK);
  for (const [x, z] of [[56, 64], [56, 58], [53, 61], [59, 61]]) P(x, TOP + 6, z, B.WALL_CLOCK + (z === 64 ? E : z === 58 ? W : x === 53 ? N : S));
  P(56, TOP + 6, 64, B.GOLD_BLOCK);
  hip(53, 58, 59, 64, TOP + 9, B.STAIRS_SLATE_BRICK, B.DARK_BRICKS);
  // Inner walls: the corridor (z 45..47) and the rooms off it.
  for (const [y0, y1] of [[F, Y1 - 1], [U, TOP - 1]]) { fill(X0 + 1, y0, 44, X1 - 1, y1, 44, B.PLASTER); fill(X0 + 1, y0, 48, X1 - 1, y1, 48, B.PLASTER); }
  for (const x of [43, 58]) for (const [y0, y1] of [[F, Y1 - 1], [U, TOP - 1]]) fill(x, y0, Z0 + 1, x, y1, 43, B.PLASTER);
  fill(72, U, Z0 + 1, 72, TOP - 1, 43, B.PLASTER);
  fill(51, F, 49, 51, Y1 - 1, Z1 - 1, B.PLASTER);                     // cafeteria | office + lobby
  fill(61, F, 49, 61, TOP - 1, Z1 - 1, B.PLASTER);                    // lobby | gym
  fill(51, U, 49, 51, TOP - 1, Z1 - 1, B.PLASTER);                    // classroom D | staff room
  fill(52, F, 56, 57, Y1 - 1, 56, B.PLASTER);                         // office | lobby
  fill(57, F, 49, 57, Y1 - 1, 55, B.PLASTER);                         // office | passage
  // Doorways.
  for (const x of [36, 50, 66]) { door(x, F, 44, x + 1, 44); door(x, U, 44, x + 1, 44); }
  door(78, U, 44, 79, 44);
  for (const x of [40, 72]) { door(x, F, 48, x + 1, 48); }
  door(40, U, 48, 41, 48); door(55, U, 48, 56, 48);
  door(58, F, 48, 60, 48, 3);                                          // passage from the lobby to the corridor
  door(61, F, 59, 61, 60);                                             // lobby | gym
  door(51, F, 60, 51, 61);                                             // lobby | cafeteria
  door(55, F, Z1, 57, Z1, 3);                                          // front doors
  door(X0, F, 46, X0, 46); door(X1, F, 46, X1, 46);                    // corridor end doors
  // Corridor: lockers, notice boards, the stairs.
  for (const [y, z, f] of [[F, 45, S], [F, 47, N], [U, 45, S], [U, 47, N]]) for (let x = X0 + 2; x <= X1 - 2; x++) {
    if (k.G(x, y, z === 45 ? 44 : 48) === B.AIR || (x >= 32 && x <= 38 && z === 45)) continue;
    if (x % 6 < 3 && r() < 0.8) put(x, y, z, pick(LOCKERS), f);
  }
  flight(32, F, 46, E, 5, B.STAIRS_CONCRETE_GRAY, B.CONCRETE_GRAY, 2, N);
  for (let x = 32; x <= 36; x++) P(x, U, 47, B.IRON_FENCE);
  for (let x = 34; x <= 80; x += 8) { P(x, Y1 - 1, 46, B.CEILING_LIGHT); P(x, TOP - 1, 46, B.CEILING_LIGHT); }
  for (const x of [40, 64, 76]) { put(x, F + 1, 44, B.WANTED_BOARD, S); put(x, U + 1, 48, B.WANTED_BOARD, N); }
  room('Corridor West', 38, F, 46, 4); room('Corridor East', 74, F, 46, 4); room('Upper Corridor', 56, U, 46, 6);

  // A classroom: desks in rows facing the board, teacher's desk, shelves.
  const classroom = (x0, z0, x1, z1, y, name, boardSouth = false) => {
    const fz = boardSouth ? z1 : z0;                                   // board wall
    const step = boardSouth ? -1 : 1, face = boardSouth ? S : N;
    fill(x0 + 3, y + 1, fz - step, x1 - 3, y + 2, fz - step, B.CONCRETE_GREEN);            // chalkboard in the wall
    for (let x = x0 + 3; x <= x1 - 3; x++) P(x, y, fz - step, B.WHITE_PLANKS);
    put(Math.floor((x0 + x1) / 2), y, fz + step * 2, B.DESK_COMPUTER, boardSouth ? N : S);
    put(Math.floor((x0 + x1) / 2), y, fz + step, SEAT, boardSouth ? N : S);
    for (let row = 0; row < 3; row++) for (let x = x0 + 1; x <= x1 - 1; x += 3) {
      const z = fz + step * (4 + row * 3);
      if ((z - z0) * (z - z1) > 0 || z === z0 || z === z1) continue;
      P(x, y, z, DESK); P(x + 1, y, z, DESK);
      if (r() < 0.85) put(x, y, z + step, SEAT, face); if (r() < 0.85) put(x + 1, y, z + step, SEAT, face);
      if (r() < 0.3) P(x, y + 1, z, pick([B.LAPTOP + (boardSouth ? N : S), B.BASKET, B.POT_CACTUS]));
    }
    const bz = boardSouth ? z0 : z1;
    for (let x = x0; x <= x1; x++) if (r() < 0.55 && k.G(x, y, bz + (boardSouth ? -1 : 1)) !== B.AIR) putIf(x, y, bz, pick([B.CUPBOARD_ASHWOOD, B.BOOKSHELF, B.POT_FERN, B.TRASH_CAN, B.BASKET, B.CHEST_SMALL]), boardSouth ? S : N);
    putIf(x0, y, fz + step, B.POT_TREE); putIf(x1, y, fz + step, B.TRASH_CAN);
    for (let x = x0 + 2; x <= x1 - 2; x += 5) lamp(x, y + 4, Math.floor((z0 + z1) / 2), B.CEILING_LIGHT);
    room(name, Math.floor((x0 + x1) / 2), y, Math.floor((z0 + z1) / 2), 5);
  };

  // --- ground floor
  classroom(X0 + 1, Z0 + 1, 42, 43, F, 'Classroom A');
  classroom(44, Z0 + 1, 57, 43, F, 'Classroom B');
  // Library.
  for (const z of [31, 34, 37, 40]) for (let x = 61; x <= 81; x++) if (x !== 70 && x !== 71) fill(x, F, z, x, F + 1, z, B.BOOKSHELF);
  for (let x = 59; x <= 83; x++) if (r() < 0.6) putIf(x, F, 29, pick([B.BOOKSHELF, B.BOOKSHELF, B.POT_FERN, B.SOFA_GREEN + S]));
  tableSet(64, F, 42, DESK, SEAT, B.TABLE_LAMP); tableSet(77, F, 42, DESK, SEAT, B.LAPTOP); put(70, F, 42, B.SOFA_GREEN, N); put(71, F, 42, B.SOFA_GREEN, N);
  for (const x of [64, 76]) lamp(x, Y1, 36, B.CEILING_LIGHT);
  room('Library', 70, F, 36, 7);
  // Cafeteria.
  for (const z of [52, 57]) tableRow(X0 + 3, F, z, 18, true, B.TABLE_WALNUT, B.STOOL_WALNUT, 0.25);
  for (let x = X0 + 1; x <= 50; x++) { put(x, F, Z1 - 1, x % 5 === 0 ? B.FRIDGE_STEEL : x % 3 === 0 ? B.OVEN : B.COUNTER, N); if (x % 4 === 1) P(x, F + 1, Z1 - 1, pick([B.CRATE_FRUIT, B.BASKET, B.MICROWAVE + N])); }
  for (const x of [X0 + 1, 50]) for (let z = 50; z <= 60; z += 3) P(x, F, z, pick([B.TRASH_CAN, B.BIN_GREEN, B.BIN_BLUE, B.CRATE_FRUIT]));
  for (let x = 32; x <= 48; x += 5) { lamp(x, Y1, 52, B.CEILING_LIGHT); lamp(x, Y1, 58, B.CEILING_LIGHT); }
  room('Cafeteria', 40, F, 56, 8);
  // Lobby with a reception desk, trophy shelves and plants.
  for (let x = 53; x <= 56; x++) put(x, F, 59, B.COUNTER, S);
  P(54, F + 1, 59, B.LAPTOP + S); put(52, F, 63, B.METAL_BENCH, E); put(60, F, 63, B.METAL_BENCH, W);
  P(52, F, 57, B.POT_TREE); P(60, F, 57, B.POT_TREE); fill(60, F, 61, 60, F + 1, 62, B.SHELF); P(60, F + 2, 61, B.GOLD_BLOCK);
  lamp(56, Y1, 61, B.CEILING_LIGHT);
  room('Lobby', 56, F, 61, 3);
  // Passage to the corridor.
  P(58, F, 50, B.POT_FERN); P(60, F, 53, B.TRASH_CAN); P(60, F, 55, B.CUPBOARD_ASHWOOD + W);
  // Gym: double height, mats, ball bins, benches, climbing frame.
  floor(62, 49, X1 - 1, Z1 - 1, GY, (x, z) => (x === 62 || z === 49 || x === X1 - 1 || z === Z1 - 1 || x === 73 ? B.CONCRETE_WHITE : B.PARQUET));
  for (let z = 50; z <= 62; z += 2) for (const x of [63, 82]) if (r() < 0.8) P(x, F, z, pick([B.SANDBAGS, B.BASKET, B.FLUFF_BLUE, B.CRATE]));
  for (let x = 65; x <= 80; x += 4) { put(x, F, 50, B.BENCH_ASHWOOD, S); put(x + 1, F, 50, B.BENCH_ASHWOOD, S); }
  clutter(66, F, 59, 72, 62, [B.SANDBAGS, B.FLUFF_RED, B.FLUFF_BLUE, B.LAMP_ORANGE, B.BASKET, B.DRUM_RED], 0.35, 0.4);
  for (let y = F; y <= F + 5; y++) for (let z = 53; z <= 57; z++) P(X1 - 1, y, z, (y + z) % 2 ? B.FENCE : B.AIR);
  for (const x of [76, 77]) for (const y of [F + 3, F + 6]) P(x, y, 53, B.SLAB_CONCRETE_ORANGE);
  for (const z of [53, 59]) for (const x of [66, 78]) P(x, TOP - 1, z, B.CEILING_LIGHT);
  for (const x of [64, 82]) { fill(x, F, 56, x, F + 3, 56, B.IRON_FENCE); P(x === 64 ? 65 : 81, F + 3, 56, B.LAMP_ORANGE); }
  room('Gym', 72, F, 56, 8);

  // --- upstairs
  classroom(X0 + 1, Z0 + 1, 42, 43, U, 'Classroom C');
  // Science lab.
  for (const z of [33, 37, 41]) for (let x = 46; x <= 55; x++) { put(x, U, z, x % 4 === 0 ? B.COUNTER_SINK : B.COUNTER, N); if (r() < 0.25) P(x, U + 1, z, pick([B.WELL_BUCKET, B.POT_CACTUS, B.LAPTOP + N])); if (x % 3 === 0) put(x, U, z + 1, B.STOOL_ASHWOOD); }
  for (let x = 45; x <= 56; x++) put(x, U, Z0 + 1, x % 3 ? B.CUPBOARD_ASHWOOD : B.FRIDGE_STEEL, S);
  lamp(50, TOP, 36, B.CEILING_LIGHT);
  room('Science Lab', 50, U, 36, 5);
  // Art room: easels, paint drums, a big table.
  for (let x = 61; x <= 69; x++) for (const z of [38, 39]) P(x, U, z, B.TABLE_OAK);
  for (let x = 61; x <= 69; x += 2) P(x, U + 1, 38, pick([B.DRUM_RED, B.DRUM_BLUE, B.DRUM_YELLOW, B.BASKET, B.POT_TULIP]));
  for (let x = 60; x <= 70; x += 2) { P(x, U, 31, B.FENCE); put(x, U + 1, 31, B.PLAQUE_WOOD, S); put(x, U, 33, B.STOOL_OAK); }
  lineProps(59, 42, 71, 43, U, [B.DRUM_RED, B.DRUM_BLUE, B.DRUM_YELLOW, B.DRUM_GREEN, B.BASKET, B.CRATE_SMALL], N, 0.6);
  lamp(65, TOP, 36, B.CEILING_LIGHT);
  room('Art Room', 65, U, 36, 5);
  // Music room: drums, sofas, cabinets.
  clutter(74, U, 30, 82, 33, [B.DRUM_RED, B.DRUM_BLUE, B.DRUM_GRAY, B.DRUM_YELLOW], 0.45, 0);
  for (let x = 74; x <= 82; x++) put(x, U, 43, x % 3 ? B.SOFA_PURPLE : B.CUPBOARD_DARK, N);
  put(83, U, 37, B.TV_RETRO, W); put(83, U, 36, B.GAME_CABINET, W); P(73, U, 37, B.POT_FERN);
  lamp(78, TOP, 37, B.CEILING_LIGHT);
  room('Music Room', 78, U, 37, 5);
  // Classroom D (over the cafeteria) and the staff room.
  classroom(X0 + 1, 49, 50, Z1 - 1, U, 'Classroom D', true);
  for (let x = 52; x <= 60; x++) put(x, U, Z1 - 1, x === 56 ? B.FRIDGE : x % 3 === 0 ? B.MICROWAVE : B.COUNTER, N);
  put(52, U, 52, B.SOFA_BLUE, E); put(52, U, 53, B.SOFA_BLUE, E); put(52, U, 54, B.SOFA_BLUE, E);
  tableSet(56, U, 55, B.TABLE_OAK, B.CHAIR_OAK, B.POT_TULIP); P(60, U, 50, B.POT_TREE); P(60, U, 58, B.BOOKSHELF); P(60, U, 59, B.BOOKSHELF); P(53, U, 49 + 1, B.TRASH_CAN);
  lamp(56, TOP, 55, B.CEILING_LIGHT);
  room('Staff Room', 56, U, 56, 4);

  // --- the head teacher's office: the seekers' room
  const oDoor = [[54, F, 56], [54, F + 1, 56]];
  const sr = k.seekerRoom(51, 48, 57, 56, F, B.PLASTER, oDoor, { ceil: B.CONCRETE_LIGHT_GRAY, floorId: B.PARQUET, doorId: B.DOOR_DARK + S, h: 4, yaw: Math.PI });
  put(53, F, 50, B.DESK_COMPUTER, S); put(53, F, 51, B.CHAIR_DARK, N); fill(56, F, 49, 56, F + 1, 51, B.BOOKSHELF); P(52, F, 55, B.POT_TREE);

  // --- outside: playground, sports court, bike shed, front garden
  floor(X0, Z1 + 1, X1, Z1 + 3, GY, B.PAVEMENT);
  floor(54, Z1 + 4, 58, 89, GY, B.PAVEMENT);
  for (const x of [52, 60]) for (const z of [70, 78, 86]) P(x, F, z, B.STREET_LAMP);
  for (let x = 30; x <= 82; x++) if (x < 53 || x > 59) { P(x, GY, Z1 + 4, B.LOAM); P(x, F, Z1 + 4, x % 3 === 0 ? B.HEDGE : x % 3 === 1 ? B.PLANTER : B.FLOWER_YELLOW); }
  // Flagpole.
  fill(64, F, 70, 64, F + 9, 70, B.IRON_FENCE); fill(65, F + 7, 70, 67, F + 8, 70, B.CONCRETE_BLUE);
  // Sports court (east front).
  floor(66, 72, 86, 88, GY, (x, z) => (x === 66 || x === 86 || z === 72 || z === 88 || x === 76 ? B.CONCRETE_WHITE : B.CONCRETE_GREEN));
  for (const x of [66, 86]) { fill(x, F, 79, x, F + 3, 81, B.IRON_FENCE); fill(x, F + 3, 79, x, F + 3, 81, B.CONCRETE_WHITE); }
  for (const z of [72, 88]) for (let x = 67; x <= 85; x += 4) put(x, F, z, B.METAL_BENCH, z === 72 ? S : N);
  room('Sports Court', 76, F, 80, 8);
  // Playground (west front): climbing frame, slide, sandpit.
  floor(26, 70, 48, 88, GY, (x, z) => (x >= 30 && x <= 38 && z >= 80 && z <= 86 ? B.SAND : B.TURF));
  for (const [x, z] of [[40, 72], [46, 72], [40, 78], [46, 78]]) fill(x, F, z, x, F + 3, z, B.FENCE);
  fill(40, F + 4, 72, 46, F + 4, 78, B.SLAB_CONCRETE_RED);
  flight(43, F, 81, N, 4, B.STAIRS_CONCRETE_YELLOW, B.CONCRETE_YELLOW);
  for (let i = 0; i < 4; i++) P(37 - i, F + 3 - i, 75, B.SLAB_CONCRETE_BLUE);
  clutter(31, F, 81, 37, 85, [B.BASKET, B.CHEST_SMALL, B.FLUFF_RED, B.FLUFF_YELLOW], 0.15, 0);
  for (const [x, z] of [[28, 72], [28, 76], [48, 86]]) { put(x, F, z, B.BENCH_OAK, E); put(x, F, z + 1, B.BENCH_OAK, E); P(x, F, z + 2, B.TRASH_CAN); }
  room('Playground', 40, F, 79, 8);
  // Bike shed behind the school.
  fill(32, F + 3, 18 + 4, 52, F + 3, 25, B.CORRUGATED);
  for (const x of [32, 42, 52]) for (const z of [22, 25]) fill(x, F, z, x, F + 2, z, B.IRON_FENCE);
  for (let x = 33; x <= 51; x += 2) { P(x, F, 23, B.IRON_FENCE); if (r() < 0.5) P(x + 1, F, 24, pick([B.BIN_GREEN, B.BIN_BLUE, B.DRUM_GRAY, B.CRATE])); }
  clutter(56, F, 20, 84, 26, [B.BIN_GREEN, B.BIN_BLUE, B.TRASH_CAN, B.CRATE, B.DRUM_GRAY, B.SANDBAGS], 0.12, 0.2);
  for (const [x, z] of [[24, 30], [24, 44], [24, 58], [88, 32], [88, 50], [62, 22], [88, 66]]) tree(x, F, z, { h: 5 });
  room('Bike Shed', 42, F, 23, 6);
  room('Back Yard', 70, F, 23, 7);
  room('West Side', 25, F, 46, 3); room('East Side', 87, F, 46, 3);
  for (let i = 20; i <= 90; i++) for (const [x, z] of [[i, 19], [i, 90], [21, i], [90, i]]) if (z >= 19) P(x, F, z, B.CHAIN_FENCE);
  k.bounds(21, 19, 90, 90);
  k.lawn(22, 20, 89, 89, 0.04);

  const spawns = k.spawnGrid(30, 66, 50, 68, F, 3);
  return { spawns, lobby: { x: 56.5, y: F, z: 70.5, yaw: Math.PI }, rooms: k.rooms, ...sr, release: { x: 54.5, y: F, z: 58.5 }, bounds: { x0: 22, z0: 20, x1: 89, z1: 89 }, voidY: -5 };
}

export default { id: 'brightfield', name: 'Brightfield School', atmo: 'hazyDay', build };
