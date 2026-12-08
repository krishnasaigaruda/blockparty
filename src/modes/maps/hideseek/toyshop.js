// Hide & Seek map: Tinkertop Toys. A big two-floor toy store on a town
// street. Downstairs: shelf aisles full of toys, a checkout, a plush corner
// piled with soft blocks and a building-block castle with a toy train; up the
// middle stairs: an arcade, a board-game library, a party room and a corner
// of dollhouses. Behind it all a stockroom of racks and boxes with a loading
// alley. The seekers wait in the staff room.
import { B, makeKit, F, GY, E, W, S, N } from './hskit.js';

export function build(w, r) {
  const k = makeKit(w, r);
  const { P, fill, clear, walls, put, putIf, room, floor, checker, flight, door, clutter, tableSet, lamp, pick } = k;
  k.ground(B.TURF);

  const X0 = 30, X1 = 82, Z0 = 34, Z1 = 72;
  const Y1 = F + 5, U = Y1 + 1, TOP = U + 4;                 // first floor slab 14, standing 15, roof 19
  const TOYS = [B.FLUFF_RED, B.FLUFF_BLUE, B.FLUFF_YELLOW, B.FLUFF_LIME, B.FLUFF_PINK, B.FLUFF_PURPLE, B.FLUFF_ORANGE, B.FLUFF_CYAN,
    B.LAMP_RED, B.LAMP_BLUE, B.LAMP_YELLOW, B.LAMP_LIME, B.LAMP_PINK, B.CHEST_SMALL, B.CRATE_RED, B.BASKET, B.DRUM_RED, B.DRUM_BLUE, B.DRUM_YELLOW];
  const SOFT = [B.FLUFF_PINK, B.FLUFF_WHITE, B.FLUFF_LIGHT_BLUE, B.FLUFF_YELLOW, B.FLUFF_PURPLE, B.FLUFF_BROWN, B.FLUFF_LIME];

  // --- street out front
  floor(24, 74, 88, 79, GY, B.PAVEMENT);
  floor(24, 80, 88, 86, GY, (x, z) => (z === 83 && x % 4 < 2 ? B.ROAD_LINE : B.ASPHALT));
  floor(24, 87, 88, 89, GY, B.PAVEMENT);
  for (let x = 26; x <= 86; x += 8) { P(x, F, 75, B.STREET_LAMP); P(x + 2, F, 88, B.STREET_LAMP); }
  for (const x of [34, 50, 64, 78]) { put(x, F, 76, B.METAL_BENCH, S); put(x + 1, F, 76, B.METAL_BENCH, S); P(x + 2, F, 76, B.PLANTER); P(x - 1, F, 76, B.TRASH_CAN); }
  P(44, F, 78, B.HYDRANT); P(70, F, 78, B.MAILBOX_BLUE); P(29, F, 78, B.BIN_GREEN); P(30, F, 78, B.BIN_BLUE);
  for (const x of [40, 41, 42]) P(x, F, 85, B.TRAFFIC_CONE);
  // A balloon cart on the pavement.
  P(60, F, 77, B.SLAB_PLANK); P(61, F, 77, B.SLAB_PLANK); P(59, F, 77, B.FENCE);
  for (const [x, c] of [[60, B.FLUFF_RED], [61, B.FLUFF_YELLOW]]) { P(x, F + 1, 77, B.FENCE); P(x, F + 2, 77, c); }
  for (let x = 24; x <= 88; x++) P(x, F, 89, B.PICKET_FENCE);
  room('Street', 56, F, 80, 10);

  // --- the store shell
  fill(X0, GY, Z0, X1, GY, Z1, B.CONCRETE_WHITE);
  floor(X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, GY, checker(B.CONCRETE_WHITE, B.CONCRETE_LIGHT_BLUE));
  walls(X0, F, Z0, X1, Y1 - 1, Z1, B.WHITE_BRICKS);
  walls(X0, U, Z0, X1, TOP - 1, Z1, B.WHITE_BRICKS);
  fill(X0, Y1, Z0, X1, Y1, Z1, B.CONCRETE_LIGHT_GRAY);
  floor(X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, Y1, B.PARQUET);
  fill(X0, TOP, Z0, X1, TOP, Z1, B.CONCRETE_WHITE);
  // Front: blue shopfront, yellow upper storey, striped parapet.
  fill(X0, F, Z1, X1, Y1 - 1, Z1, B.CONCRETE_LIGHT_BLUE);
  fill(X0, U, Z1, X1, TOP - 1, Z1, B.CONCRETE_YELLOW);
  for (let x = X0; x <= X1; x++) { P(x, TOP + 1, Z1, x % 4 < 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE); P(x, TOP + 1, Z0, B.WHITE_BRICKS); }
  for (let z = Z0; z <= Z1; z++) { P(X0, TOP + 1, z, B.WHITE_BRICKS); P(X1, TOP + 1, z, B.WHITE_BRICKS); }
  for (const x of [X0, X1]) fill(x, F, Z1, x, TOP + 1, Z1, B.CONCRETE_RED);
  fill(33, F + 1, Z1, 51, F + 3, Z1, B.GLASS); fill(61, F + 1, Z1, 79, F + 3, Z1, B.GLASS);
  for (const x of [37, 42, 47, 65, 70, 75]) fill(x, F + 1, Z1, x, F + 3, Z1, B.CONCRETE_LIGHT_BLUE);
  door(55, F, Z1, 57, Z1, 3);
  for (let x = 32; x <= 80; x++) if (x < 54 || x > 58) put(x, F + 4, Z1 + 1, (x >> 2) % 2 ? B.AWNING_RED : B.AWNING_BLUE, S);
  // Marquee of glowing toy blocks over the door, and upstairs windows.
  for (let x = 52; x <= 60; x++) P(x, F + 4, Z1 + 1, [B.LAMP_RED, B.LAMP_YELLOW, B.LAMP_LIME, B.LAMP_BLUE, B.LAMP_PINK][x % 5]);
  for (let x = 34; x <= 78; x += 6) if (x < 52 || x > 60) fill(x, U + 1, Z1, x + 2, U + 2, Z1, B.GLASS);
  fill(53, U + 1, Z1, 59, U + 2, Z1, B.GLASS_PINK);
  for (let z = Z0 + 3; z <= Z1 - 3; z += 6) for (const x of [X0, X1]) { fill(x, F + 2, z, x, F + 3, z + 1, B.GLASS); fill(x, U + 1, z, x, U + 2, z + 1, B.GLASS); }
  // Stepped sign gable over the entrance.
  for (let k2 = 0; k2 < 4; k2++) fill(48 + k2 * 2, TOP + 2 + k2, Z1, 64 - k2 * 2, TOP + 2 + k2, Z1, [B.CONCRETE_RED, B.CONCRETE_YELLOW, B.CONCRETE_LIME, B.CONCRETE_BLUE][k2]);
  for (let x = 50; x <= 62; x += 3) P(x, TOP + 3, Z1 + 1, B.LAMP_WHITE);
  // Rooftop: vents, a water tank and a big toy block on top.
  fill(40, TOP + 1, 44, 42, TOP + 2, 46, B.STEEL_PLATE); fill(70, TOP + 1, 40, 71, TOP + 3, 41, B.CORRUGATED);
  fill(55, TOP + 1, 52, 57, TOP + 3, 54, B.LAMP_RED); fill(56, TOP + 4, 53, 56, TOP + 4, 53, B.LAMP_YELLOW);

  // --- ground floor
  // Staff room: the seekers' room (door opens into the aisles).
  const sDoor = [[40, F, 38], [40, F + 1, 38], [40, F, 39], [40, F + 1, 39]];
  const sr = k.seekerRoom(X0, Z0, 40, 43, F, B.PLASTER, sDoor, { ceil: B.CONCRETE_LIGHT_GRAY, floorId: B.PARQUET, doorId: B.DOOR_OAK + E, h: 5, yaw: -Math.PI / 2 });
  put(31, F, 35, B.FRIDGE, E); put(31, F, 36, B.COUNTER, E); put(31, F, 37, B.MICROWAVE, E); P(39, F, 42, B.POT_FERN);
  put(33, F, 42, B.SOFA_GRAY, N); put(34, F, 42, B.SOFA_GRAY, N); P(35, F, 39, B.TABLE_OAK);
  // Shelf aisles (west half).
  for (const [ax, bx] of [[34, 35], [42, 43], [48, 49]]) for (let z = 46; z <= 68; z++) {
    if (z === 56 || z === 57) continue;
    for (const x of [ax, bx]) {
      P(x, F, z, B.SHELF);
      P(x, F + 1, z, r() < 0.55 ? B.SHELF : pick(TOYS));
      if (r() < 0.6) P(x, F + 2, z, pick(TOYS));
    }
  }
  for (const x of [32, 38, 39, 45, 46, 52]) for (let z = 46; z <= 68; z += 3) if (r() < 0.6) putIf(x, F, z, pick([B.BASKET, B.DRUM_RED, B.DRUM_BLUE, B.FLUFF_RED, B.CHEST_SMALL, B.CRATE_RED, B.DRUM_YELLOW]));
  for (let x = 31; x <= 52; x++) if (r() < 0.5) putIf(x, F, 44, pick(TOYS));
  room('Aisles', 42, F, 57, 9);
  // Checkout by the door.
  for (let x = 62; x <= 68; x++) put(x, F, 66, B.COUNTER, S);
  P(63, F + 1, 66, B.LAPTOP + S); P(66, F + 1, 66, B.BASKET); P(68, F + 1, 66, B.LAMP_PINK);
  put(64, F, 68, B.GAME_CABINET, W); P(61, F, 70, B.POT_TREE); P(69, F, 70, B.POT_TREE); P(53, F, 70, B.POT_TREE); P(59, F, 70, B.CRATE_RED);
  for (let x = 62; x <= 68; x++) if (x % 2) P(x, F, 64, pick([B.BASKET, B.CHEST_SMALL, B.FLUFF_YELLOW]));
  for (let x = 71; x <= 80; x += 3) { P(x, F, 70, B.SHELF); P(x, F + 1, 70, pick(TOYS)); P(x + 1, F, 70, pick(TOYS)); }
  room('Checkout', 65, F, 68, 4);
  // Plush corner: carpet and piles of soft blocks.
  floor(62, 35, 81, 48, GY, checker(B.FLUFF_PINK, B.FLUFF_WHITE));
  for (let z = 36; z <= 47; z++) for (let x = 63; x <= 80; x++) {
    if ((x + z * 3) % 7 === 0 || r() > 0.42) continue;
    P(x, F, z, pick(SOFT));
    if (r() < 0.3) P(x, F + 1, z, pick(SOFT));
  }
  // A big teddy in the corner.
  fill(78, F, 36, 80, F + 2, 37, B.FLUFF_BROWN); fill(78, F + 3, 36, 80, F + 4, 37, B.FLUFF_BROWN);
  P(78, F + 5, 36, B.FLUFF_BROWN); P(80, F + 5, 36, B.FLUFF_BROWN); P(79, F + 3, 38, B.FLUFF_BLACK); P(79, F + 1, 38, B.FLUFF_WHITE);
  for (let x = 63; x <= 66; x++) put(x, F, 48, B.SOFA_PINK, N);
  room('Plush Corner', 71, F, 42, 6);
  // Building-block castle with a toy train round it.
  const cx0 = 68, cx1 = 76, cz0 = 52, cz1 = 60;
  for (let x = cx0 - 2; x <= cx1 + 2; x++) { P(x, F, cz0 - 2, B.RAIL); P(x, F, cz1 + 2, B.RAIL); }
  for (let z = cz0 - 1; z <= cz1 + 1; z++) { P(cx0 - 2, F, z, B.RAIL); P(cx1 + 2, F, z, B.RAIL); }
  const brick = (x, y, z) => [B.CONCRETE_RED, B.CONCRETE_YELLOW, B.CONCRETE_BLUE, B.CONCRETE_LIME][(x + y + z) & 3];
  for (let y = F; y <= F + 2; y++) for (let x = cx0; x <= cx1; x++) for (const z of [cz0, cz1]) if (!(z === cz1 && x >= 71 && x <= 73 && y < F + 2)) P(x, y, z, brick(x, y, z));
  for (let y = F; y <= F + 2; y++) for (let z = cz0; z <= cz1; z++) for (const x of [cx0, cx1]) P(x, y, z, brick(x, y, z));
  for (const [tx, tz] of [[cx0, cz0], [cx1, cz0], [cx0, cz1], [cx1, cz1]]) { fill(tx, F + 3, tz, tx, F + 4, tz, B.CONCRETE_BLUE); P(tx, F + 5, tz, B.LAMP_RED); }
  for (let x = cx0; x <= cx1; x += 2) { P(x, F + 3, cz0, B.CONCRETE_YELLOW); P(x, F + 3, cz1, B.CONCRETE_YELLOW); }
  clutter(cx0 + 1, F, cz0 + 1, cx1 - 1, cz1 - 2, [B.LAMP_LIME, B.LAMP_BLUE, B.FLUFF_YELLOW, B.CHEST_SMALL, B.LAMP_PINK], 0.35, 0.1);
  tableSet(63, F, 54, B.TABLE_CHERRY, B.STOOL_CHERRY, B.LAMP_YELLOW); tableSet(63, F, 59, B.TABLE_CHERRY, B.STOOL_CHERRY);
  for (let z = 51; z <= 62; z += 2) P(81, F, z, pick([B.CHEST_SMALL, B.BASKET, B.FLUFF_BLUE, B.DRUM_GREEN]));
  room('Block Castle', 72, F, 56, 6);
  // Middle walkway: the stairs up, a display table, ceiling lights.
  flight(56, F, 50, N, 6, B.STAIRS_CHERRY, B.CHERRY_PLANKS, 2);
  for (let z = 58; z <= 70; z++) { P(56, F, z, B.CARPET_RED); P(57, F, z, B.CARPET_RED); }
  for (const z of [60, 64]) { P(54, F, z, B.TABLE_CHERRY); P(54, F + 1, z, pick(TOYS)); P(59, F, z, B.TABLE_CHERRY); P(59, F + 1, z, pick(TOYS)); }
  for (let x = 34; x <= 78; x += 7) for (let z = 40; z <= 68; z += 7) P(x, Y1 - 1, z, B.CEILING_LIGHT);
  room('Entrance', 56, F, 64, 4);
  // Doors into the stockroom.
  door(61, F, Z0, 62, Z0); door(52, F, Z0, 52, Z0);

  // --- upstairs
  for (let z = 45; z <= 50; z++) { P(55, U, z, B.FENCE_CHERRY); P(58, U, z, B.FENCE_CHERRY); }
  P(56, U, 51, B.FENCE_CHERRY); P(57, U, 51, B.FENCE_CHERRY);
  // Arcade.
  for (const z of [36, 40, 44]) for (let x = 32; x <= 47; x++) { if (x === 39 || x === 40) continue; put(x, U, z, B.GAME_CABINET, z === 44 ? N : S); }
  for (const z of [38, 42]) for (let x = 33; x <= 46; x += 3) put(x, U, z, B.STOOL_DARK);
  for (let x = 32; x <= 47; x++) for (let z = 46; z <= 48; z++) if (r() < 0.12) putIf(x, U, z, pick([B.TRASH_CAN, B.LAMP_PURPLE, B.LAMP_CYAN, B.FLUFF_PURPLE]));
  for (let x = 34; x <= 46; x += 6) for (const z of [38, 46]) P(x, TOP - 1, z, B.CEILING_LIGHT);
  room('Arcade', 40, U, 41, 6);
  // Board-game library.
  for (const z of [53, 57, 61]) for (let x = 32; x <= 47; x++) if (x !== 39 && x !== 40) fill(x, U, z, x, U + 1, z, B.BOOKSHELF);
  tableSet(35, U, 66, B.TABLE_OAK, B.CHAIR_OAK, B.CHEST_SMALL); tableSet(41, U, 66, B.TABLE_OAK, B.CHAIR_OAK); tableSet(46, U, 69, B.TABLE_OAK, B.CHAIR_OAK, B.LAMP_YELLOW);
  for (let x = 31; x <= 48; x += 2) putIf(x, U, 71, pick([B.CHEST_SMALL, B.CRATE_SMALL, B.POT_FERN, B.BASKET]));
  for (const z of [55, 59, 65, 69]) P(39, TOP - 1, z, B.CEILING_LIGHT);
  room('Game Library', 40, U, 62, 7);
  // Party room: tables, presents, balloons on posts.
  for (const [tx, tz] of [[65, 56], [70, 56], [75, 56], [65, 63], [70, 63], [75, 63]]) tableSet(tx, U, tz, B.TABLE_CHERRY, B.CHAIR_CHERRY, r() < 0.5 ? B.MELON : B.LAMP_PINK);
  for (let x = 62; x <= 81; x += 3) { P(x, U, 71, B.FENCE); P(x, U + 1, 71, B.FENCE); P(x, U + 2, 71, pick([B.FLUFF_RED, B.FLUFF_YELLOW, B.FLUFF_BLUE, B.FLUFF_PINK])); }
  clutter(62, U, 67, 81, 69, [B.CHEST_SMALL, B.CRATE_RED, B.CHEST_SMALL, B.BASKET], 0.3, 0.2);
  for (const z of [56, 63]) for (const x of [68, 73]) P(x, TOP - 1, z, B.LANTERN_HANG);
  room('Party Room', 71, U, 61, 7);
  // Dollhouses with open fronts and a toy car track.
  const dollhouse = (x0, z0, col) => {
    fill(x0, U, z0, x0 + 4, U + 2, z0 + 3, col);
    clear(x0 + 1, U, z0 + 1, x0 + 3, U + 1, z0 + 3);
    fill(x0 + 1, U, z0 + 3, x0 + 3, U + 1, z0 + 3, B.AIR);
    for (let k2 = 0; k2 < 3; k2++) for (let z = z0 - 1; z <= z0 + 4; z++) { P(x0 + k2, U + 3 + k2, z, B.STAIRS_CHERRY + E); P(x0 + 4 - k2, U + 3 + k2, z, B.STAIRS_CHERRY + W); }
    for (let z = z0; z <= z0 + 3; z++) for (let k2 = 0; k2 < 2; k2++) for (let x = x0 + 1 + k2; x <= x0 + 3 - k2; x++) P(x, U + 3 + k2, z, col);
    P(x0 + 1, U, z0 + 1, B.CHEST_SMALL); P(x0 + 3, U, z0 + 1, B.FLUFF_PINK);
  };
  dollhouse(63, 36, B.WHITE_PLANKS); dollhouse(70, 36, B.CONCRETE_PINK); dollhouse(77, 36, B.CONCRETE_LIGHT_BLUE);
  floor(62, 44, 81, 48, Y1, (x, z) => (z === 44 || z === 48 || x === 62 || x === 81 ? B.CONCRETE_GRAY : B.CONCRETE_BLACK));
  for (const [x, c] of [[65, B.FLUFF_RED], [70, B.FLUFF_BLUE], [76, B.FLUFF_YELLOW]]) P(x, U, 46, c);
  room('Dollhouses', 71, U, 41, 6);
  room('Upper Hall', 56, U, 60, 4);
  for (const z of [55, 63, 70]) for (const x of [52, 60]) putIf(x, U, z, pick([B.POT_TREE, B.BASKET, B.CHEST_SMALL]));

  // --- stockroom behind
  const R0 = 20;
  floor(X0, R0, X1, Z0 - 1, GY, B.SMOOTH_STONE);
  walls(X0, F, R0, X1, F + 5, Z0, B.WHITE_BRICKS);
  fill(X0, F + 6, R0, X1, F + 6, Z0, B.CONCRETE_LIGHT_GRAY);
  door(52, F, Z0, 52, Z0); door(61, F, Z0, 62, Z0);
  door(X0, F, 25, X0, 28, 3);                                    // loading door to the west alley
  for (const z of [23, 27, 31]) for (let x = 33; x <= 80; x++) {
    if ((x - 33) % 9 >= 7) continue;
    P(x, F, z, B.SHELF);
    P(x, F + 1, z, r() < 0.7 ? pick([B.CRATE_RED, B.CRATE_SUPPLY, B.CRATE, B.CRATE_SMALL, B.BASKET]) : B.SHELF);
    if (r() < 0.55) P(x, F + 2, z, pick([B.CRATE_RED, B.CRATE_SUPPLY, B.CRATE_SMALL]));
  }
  for (const z of [21, 25, 29, 33]) for (let x = 33; x <= 80; x += 2) if (r() < 0.35) putIf(x, F, z, pick([B.CRATE_RED, B.CRATE_SUPPLY, B.CRATE, B.DRUM_RED, B.BASKET, B.FLUFF_PINK]));
  for (let x = 36; x <= 78; x += 8) P(x, F + 5, 27, B.LANTERN_HANG);
  room('Stockroom West', 44, F, 27, 7);
  room('Stockroom East', 70, F, 27, 7);
  // West alley: a delivery van, pallets, bins.
  floor(24, 20, 29, 73, GY, B.ASPHALT);
  floor(83, 20, 88, 73, GY, B.ASPHALT);
  fill(25, F, 22, 27, F + 2, 28, B.CONCRETE_WHITE); fill(25, F + 1, 21, 27, F + 1, 21, B.GLASS); fill(25, F, 21, 27, F, 21, B.CONCRETE_GRAY);
  for (const [x, z] of [[24, 23], [28, 23], [24, 27], [28, 27]]) P(x, F, z, B.FLUFF_BLACK);
  clutter(25, F, 31, 28, 44, [B.SLAB_PLANK, B.CRATE, B.CRATE_RED, B.BIN_GREEN, B.BIN_BLUE, B.TRASH_CAN, B.DRUM_GRAY], 0.35, 0.3);
  clutter(84, F, 36, 87, 70, [B.BIN_GREEN, B.TRASH_CAN, B.CRATE, B.DRUM_GRAY, B.SLAB_PLANK], 0.25, 0.2);
  room('West Alley', 26, F, 40, 4);
  room('East Alley', 85, F, 55, 4);

  k.bounds(24, 19, 88, 89);
  const spawns = k.spawnGrid(40, 75, 72, 78, F, 3);
  return { spawns, lobby: { x: 56.5, y: F, z: 77.5, yaw: 0 }, rooms: k.rooms, ...sr, release: { x: 42.5, y: F, z: 38.5 }, bounds: { x0: 24, z0: 19, x1: 88, z1: 89 }, voidY: -5 };
}

export default { id: 'tinkertop', name: 'Tinkertop Toys', atmo: 'clearDay', build };
