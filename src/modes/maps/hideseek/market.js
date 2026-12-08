// Hide & Seek map: Lantern Row. A market street at dusk lined with two-storey
// shops, each with a flat upstairs and a yard out back: a bakery, a grocer, a
// café, a florist and a hardware store on one side; a bookshop, a tailor, the
// post office and a big tavern on the other. Stalls, carts, lamps and benches
// fill the street. The seekers wait in the post office.
import { B, makeKit, F, GY, E, W, S, N } from './hskit.js';

export function build(w, r) {
  const k = makeKit(w, r);
  const { P, G, fill, clear, walls, put, putIf, room, floor, gable, flight, door, clutter, lineProps, tableRow, tableSet, bed, lamp, tree, pick } = k;
  k.ground(B.TURF);
  const Y1 = F + 4, U = Y1 + 1, TOP = U + 4;                      // slab 13, upstairs 14, roof base 18

  // --- the street
  floor(22, 51, 89, 53, GY, B.PAVEMENT);
  floor(22, 59, 89, 61, GY, B.PAVEMENT);
  floor(22, 54, 89, 58, GY, () => (r() < 0.7 ? B.COBBLE : B.STONE_TILES));
  for (let x = 24; x <= 88; x += 7) { P(x, F, 52, B.STREET_LAMP); P(x + 3, F, 60, B.STREET_LAMP); }

  // A terraced shop: x0..x1 wide, front wall on the street side. Returns the
  // inside box and the upstairs floor height.
  const shop = (x0, x1, north, { low, high, trim, roof, slab, axis = 'x', awning = B.AWNING_RED, name }) => {
    const zf = north ? 50 : 62, zb = north ? 37 : 75, zi = north ? -1 : 1;     // front, back, step inward
    const z0 = Math.min(zf, zb), z1 = Math.max(zf, zb);
    floor(x0, z0, x1, z1, GY, B.PLANKS_DARK);
    walls(x0, F, z0, x1, Y1 - 1, z1, low);
    walls(x0, Y1, z0, x1, Y1, z1, trim);
    walls(x0, U, z0, x1, TOP - 1, z1, high);
    for (const x of [x0, x1]) for (const z of [z0, z1]) fill(x, F, z, x, TOP - 1, z, trim);
    fill(x0 + 1, Y1, z0 + 1, x1 - 1, Y1, z1 - 1, B.PLANKS);
    if (axis === 'x') gable(x0, z0, x1, z1, TOP, 'x', roof, high, slab, trim);
    else gable(x0, z0, x1, z1, TOP, 'z', roof, high, slab, trim);
    fill(x0, TOP, z0, x1, TOP, z1, B.PLANKS_DARK);
    // Shopfront: door in the middle, big windows, an awning; upstairs windows with shutters.
    const mx = Math.floor((x0 + x1) / 2);
    door(mx, F, zf, mx + 1, zf);
    fill(x0 + 2, F + 1, zf, mx - 2, F + 2, zf, B.GLASS); fill(mx + 3, F + 1, zf, x1 - 2, F + 2, zf, B.GLASS);
    for (let x = x0 + 1; x <= x1 - 1; x++) put(x, F + 3, zf - zi, awning, north ? S : N);
    for (const wx of [x0 + 2, x1 - 3]) { fill(wx, U + 1, zf, wx + 1, U + 2, zf, B.WINDOW_WOOD); put(wx - 1, U + 1, zf - zi, B.SHUTTER, north ? S : N); put(wx + 2, U + 1, zf - zi, B.SHUTTER, north ? S : N); }
    for (const wx of [x0 + 3, x1 - 4]) fill(wx, U + 1, zb, wx + 1, U + 2, zb, B.WINDOW_WOOD);
    put(mx, F + 2, zf - zi, B.WALL_LANTERN, north ? S : N);
    door(x1 - 2, F, zb, x1 - 2, zb);                                 // back door to the yard
    // Stairs up along the back wall, with a rail round the hole.
    const sz = zb - zi;                                              // row inside the back wall
    flight(x0 + 2, F, sz, E, 5, B.STAIRS_DARK, B.PLANKS_DARK);
    for (let x = x0 + 2; x <= x0 + 6; x++) P(x, U, sz - zi, B.FENCE_DARK);
    lamp(mx, Y1, Math.floor((z0 + z1) / 2)); lamp(mx, TOP, Math.floor((z0 + z1) / 2));
    // Upstairs flat.
    const fz = zf + zi;                                              // row behind the front wall
    bed(x1 - 1, U, fz, north ? N : S, pick([B.FLUFF_BLUE, B.FLUFF_GREEN, B.FLUFF_RED, B.FLUFF_PURPLE]));
    P(x1 - 2, U, fz, B.TABLE_OAK); P(x1 - 2, U + 1, fz, B.TABLE_LAMP);
    put(x0 + 1, U, fz, B.SOFA_BROWN, E); put(x0 + 1, U, fz + zi, B.SOFA_BROWN, E); P(x0 + 1, U, fz + 2 * zi, B.FLOOR_LAMP);
    tableSet(mx, U, fz + 4 * zi, B.TABLE_OAK, B.CHAIR_OAK, r() < 0.5 ? B.POT_TULIP : null);
    for (let x = x0 + 8; x <= x1 - 1; x++) putIf(x, U, sz, pick([B.CUPBOARD_OAK, B.CHEST_SMALL, B.BOOKSHELF, B.POT_FERN, B.BASKET]), north ? S : N);
    putIf(x1 - 1, U, fz + 3 * zi, B.CUPBOARD_OAK, W); putIf(x1 - 1, U, fz + 4 * zi, B.POT_TREE);
    room(`${name} Flat`, mx, U, Math.floor((z0 + z1) / 2), 4);
    room(name, mx, F, Math.floor((z0 + z1) / 2), 4);
    return { x0: x0 + 1, x1: x1 - 1, z0: z0 + 1, z1: z1 - 1, fz, bz: sz, zi };
  };

  // --- north side
  // Bakery.
  let b = shop(24, 35, true, { low: B.TERRA_CREAM, high: B.WHITE_PLANKS, trim: B.LOG_DARK, roof: B.STAIRS_RED_BRICK, slab: B.SLAB_RED_BRICK, name: 'Bakery', awning: B.AWNING_RED });
  for (let x = 25; x <= 34; x++) if (x !== 29 && x !== 30) put(x, F, 46, B.COUNTER, S);
  for (let x = 25; x <= 34; x += 2) if (x !== 29) P(x, F + 1, 46, pick([B.BASKET, B.CRATE_FRUIT, B.PUMPKIN]));
  put(25, F, 43, B.OVEN, E); put(25, F, 42, B.OVEN, E); P(34, F, 43, B.FURNACE); P(34, F, 42, B.FURNACE);
  clutter(27, F, 40, 33, 43, [B.SANDBAGS, B.BASKET, B.BARREL, B.CRATE_SMALL], 0.3, 0.3);
  tableSet(26, F, 48, B.TABLE_OAK, B.STOOL_OAK); tableSet(33, F, 48, B.TABLE_OAK, B.STOOL_OAK, B.BASKET);
  // Grocer.
  b = shop(37, 48, true, { low: B.CBRICK_GREEN, high: B.PLASTER, trim: B.WHITE_PLANKS, roof: B.STAIRS_DARK, slab: B.SLAB_DARK, axis: 'z', name: 'Grocer', awning: B.AWNING_GREEN });
  for (const z of [42, 45]) for (let x = 38; x <= 47; x++) if (x !== 42 && x !== 43) { P(x, F, z, B.CRATE_FRUIT); if (r() < 0.5) P(x, F + 1, z, pick([B.MELON, B.PUMPKIN, B.BASKET])); }
  for (let z = 40; z <= 48; z++) if (z !== 44) put(38, F, z, z % 3 ? B.PANTRY_SHELF : B.FRIDGE, E);
  for (let z = 40; z <= 48; z += 2) P(47, F, z, pick([B.BARREL, B.BASKET, B.MELON, B.CRATE]));
  for (const x of [38, 39, 46, 47]) P(x, F, 52, pick([B.CRATE_FRUIT, B.BASKET, B.MELON]));
  // Café.
  b = shop(50, 61, true, { low: B.CBRICK_BROWN, high: B.TERRA_CREAM, trim: B.WALNUT_PLANKS, roof: B.STAIRS_WALNUT, slab: B.SLAB_WALNUT, name: 'Cafe', awning: B.AWNING_BLUE });
  for (let x = 51; x <= 60; x++) if (x < 54 || x > 57) put(x, F, 41, x % 3 ? B.COUNTER : B.OVEN, S);
  P(52, F + 1, 41, B.MICROWAVE + S); put(51, F, 40, B.FRIDGE, E);
  tableSet(52, F, 44, B.TABLE_WALNUT, B.CHAIR_WALNUT, B.POT_TULIP); tableSet(59, F, 44, B.TABLE_WALNUT, B.CHAIR_WALNUT); tableSet(52, F, 48, B.TABLE_WALNUT, B.CHAIR_WALNUT); tableSet(59, F, 48, B.TABLE_WALNUT, B.CHAIR_WALNUT, B.TABLE_LAMP);
  P(51, F, 46, B.POT_TREE); P(60, F, 46, B.FLOOR_LAMP);
  for (const x of [51, 53, 58, 60]) { P(x, F, 52, B.TABLE_WALNUT); put(x, F, 53, B.CHAIR_WALNUT, N); }
  // Florist.
  b = shop(63, 74, true, { low: B.CBRICK_PINK, high: B.WHITE_PLANKS, trim: B.LOG_DARK, roof: B.STAIRS_CHERRY, slab: B.SLAB_CHERRY, axis: 'z', name: 'Florist', awning: B.AWNING_GREEN });
  const POTS = [B.POT_RED, B.POT_YELLOW, B.POT_FERN, B.POT_TULIP, B.POT_TREE, B.POT_CACTUS];
  for (const z of [41, 44, 47]) for (let x = 64; x <= 73; x++) if (x !== 68 && x !== 69) { if (z === 44) P(x, F, z, B.TABLE_OAK), P(x, F + 1, z, pick(POTS)); else if (r() < 0.75) P(x, F, z, pick([...POTS, B.PLANTER, B.HEDGE])); }
  lineProps(64, 40, 73, 40, F, [...POTS, B.BASKET, B.PLANTER], S, 0.7);
  for (let x = 63; x <= 74; x++) if (r() < 0.6 && (x < 67 || x > 70)) putIf(x, F, 52, pick(POTS));
  // Hardware store.
  b = shop(76, 87, true, { low: B.BRICKS, high: B.WEATHERED_PLANKS, trim: B.LOG_DARK, roof: B.STAIRS_SLATE_BRICK, slab: B.SLAB_SLATE_BRICK, name: 'Hardware', awning: B.AWNING_RED });
  for (let z = 40; z <= 48; z++) if (z !== 44) put(86, F + 1, z, B.TOOL_RACK, W);
  for (const z of [42, 46]) for (let x = 77; x <= 84; x++) if (x !== 81 && x !== 82) { P(x, F, z, B.SHELF); P(x, F + 1, z, pick([B.CRATE_SMALL, B.DRUM_GRAY, B.SHELF, B.CRATE_STEEL])); }
  clutter(77, F, 47, 85, 49, [B.DRUM_RED, B.DRUM_GRAY, B.DRUM_YELLOW, B.SANDBAGS, B.ANVIL_BLOCK, B.CRATE_STEEL, B.BARREL], 0.35, 0.3);
  for (const x of [76, 77, 86, 87]) P(x, F, 52, pick([B.DRUM_GRAY, B.CRATE_STEEL, B.SANDBAGS]));

  // --- south side
  // Bookshop.
  b = shop(24, 35, false, { low: B.CBRICK_BLUE, high: B.PLASTER, trim: B.WALNUT_PLANKS, roof: B.STAIRS_DARK, slab: B.SLAB_DARK, axis: 'z', name: 'Bookshop', awning: B.AWNING_BLUE });
  for (const z of [66, 69, 72]) for (let x = 25; x <= 34; x++) if (x !== 29 && x !== 30) fill(x, F, z, x, F + 1, z, B.BOOKSHELF);
  put(25, F, 64, B.SOFA_RED, E); put(34, F, 64, B.SOFA_RED, W); P(26, F, 63, B.FLOOR_LAMP); P(33, F, 63, B.TABLE_LAMP);
  // Tailor.
  b = shop(37, 48, false, { low: B.TERRA_CREAM, high: B.CBRICK_PURPLE, trim: B.LOG_DARK, roof: B.STAIRS_RED_BRICK, slab: B.SLAB_RED_BRICK, name: 'Tailor', awning: B.AWNING_RED });
  const CLOTH = [B.FLUFF_RED, B.FLUFF_BLUE, B.FLUFF_YELLOW, B.FLUFF_PURPLE, B.FLUFF_WHITE, B.FLUFF_GREEN, B.FLUFF_PINK];
  for (let x = 38; x <= 47; x++) { if (x === 42 || x === 43) continue; P(x, F, 74 - 1, pick(CLOTH)); if (r() < 0.6) P(x, F + 1, 74 - 1, pick(CLOTH)); }
  for (const x of [39, 46]) for (const z of [65, 68]) { P(x, F, z, B.FENCE); P(x, F + 1, z, pick(CLOTH)); }
  for (let x = 40; x <= 45; x++) P(x, F, 67, B.TABLE_OAK);
  P(41, F + 1, 67, B.BASKET); P(44, F + 1, 67, pick(CLOTH)); put(38, F, 70, B.CUPBOARD_DARK, E); put(38, F, 71, B.CUPBOARD_DARK, E); put(47, F, 70, B.CUPBOARD_DARK, W);
  // Tavern (double width, an inn upstairs).
  b = shop(63, 87, false, { low: B.BRICKS, high: B.WHITE_PLANKS, trim: B.LOG_DARK, roof: B.STAIRS_DARK, slab: B.SLAB_DARK, name: 'Tavern', awning: B.AWNING_GREEN });
  for (let x = 66; x <= 84; x++) if (x !== 75 && x !== 76) put(x, F, 70, B.COUNTER, N);
  for (let x = 66; x <= 84; x++) if (x !== 75 && x !== 76) { P(x, F, 73, B.BARREL_DARK); if (x % 2) P(x, F + 1, 73, B.BARREL_DARK); }
  for (const [tx, tz] of [[66, 64], [71, 64], [80, 64], [85, 64], [68, 67], [83, 67]]) tableSet(tx, F, tz, B.TABLE_DARK, B.CHAIR_DARK, r() < 0.5 ? B.LANTERN : null);
  fill(86, F, 66, 86, F + 3, 68, B.RED_BRICK); P(86, F, 67, B.FURNACE); clear(86, F + 1, 67, 86, F + 1, 67);
  for (let x = 66; x <= 84; x += 3) { bed(x, U, 70, E, B.FLUFF_RED); P(x, U, 71, B.CHEST_SMALL); }
  for (let x = 68; x <= 84; x += 4) { P(x, U, 63, B.BARREL); P(x + 1, U, 63, B.CRATE_SMALL); }
  room('Tavern Hall', 75, F, 67, 7);

  // --- post office: the seekers' room (door onto the street)
  const pDoor = [[55, F, 62], [55, F + 1, 62], [56, F, 62], [56, F + 1, 62]];
  const sr = k.seekerRoom(50, 62, 61, 75, F, B.CBRICK_RED, pDoor, { ceil: B.PLANKS_DARK, floorId: B.STONE_TILES, doorId: B.DOOR_DARK + N, h: 4, yaw: 0 });
  gable(50, 62, 61, 75, Y1, 'z', B.STAIRS_SLATE_BRICK, B.CBRICK_RED, B.SLAB_SLATE_BRICK, B.WHITE_PLANKS);
  for (let x = 51; x <= 60; x++) put(x, F, 66, B.COUNTER, S);
  for (let x = 51; x <= 60; x += 3) P(x, F, 74, B.CRATE_SMALL);
  put(53, F + 3, 61, B.PLAQUE_BRASS, N); put(58, F + 3, 61, B.PLAQUE_BRASS, N);
  P(52, F, 60, B.MAILBOX_RED); P(59, F, 60, B.MAILBOX_RED);

  // --- street dressing: stalls, carts, benches, bins
  const stall = (x0, z0, cloth, goods) => {
    for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) fill(x0 + dx, F, z0 + dz, x0 + dx, F + 1, z0 + dz, B.FENCE_DARK);
    for (let dx = 0; dx <= 2; dx++) for (let dz = 0; dz <= 2; dz++) P(x0 + dx, F + 2, z0 + dz, (dx + dz) % 2 ? B.FLUFF_WHITE : cloth);
    P(x0 + 1, F, z0, B.TABLE_OAK); P(x0 + 1, F + 1, z0, pick(goods)); P(x0 + 1, F, z0 + 2, B.TABLE_OAK); P(x0 + 1, F + 1, z0 + 2, pick(goods));
    putIf(x0 - 1, F, z0 + 1, pick(goods)); putIf(x0 + 3, F, z0 + 1, pick(goods));
  };
  stall(30, 55, B.FLUFF_RED, [B.CRATE_FRUIT, B.MELON, B.PUMPKIN, B.BASKET]);
  stall(44, 55, B.FLUFF_YELLOW, [B.BASKET, B.SANDBAGS, B.CRATE_SMALL]);
  stall(68, 55, B.FLUFF_BLUE, [B.POT_TULIP, B.POT_RED, B.POT_FERN, B.BASKET]);
  stall(80, 55, B.FLUFF_GREEN, [B.BARREL, B.CRATE, B.CRATE_FRUIT]);
  const cart = (x, z, cargo) => { for (let i = 0; i < 3; i++) P(x + i, F, z, B.SLAB_PLANK); P(x - 1, F, z, B.FENCE_DARK); for (let i = 0; i < 2; i++) P(x + i, F + 1, z, pick(cargo)); };
  cart(38, 57, [B.CRATE_FRUIT, B.BARREL, B.HAY]); cart(60, 55, [B.CRATE, B.BASKET, B.MELON]); cart(75, 57, [B.HAY, B.BARREL, B.CRATE]);
  for (const x of [27, 41, 64, 84]) { put(x, F, 53, B.METAL_BENCH, S); put(x + 1, F, 53, B.METAL_BENCH, S); }
  for (const x of [33, 47, 71, 86]) { put(x, F, 59, B.METAL_BENCH, N); put(x + 1, F, 59, B.METAL_BENCH, N); }
  for (const x of [26, 45, 66, 80]) { P(x, F, 61, B.TRASH_CAN); P(x + 1, F, 61, B.PLANTER); }
  for (const x of [36, 62]) { P(x, F, 51, B.HYDRANT); P(x, F, 61, B.BIN_GREEN); }
  room('Street West', 34, F, 56, 8); room('Street Middle', 56, F, 56, 8); room('Street East', 78, F, 56, 8);

  // --- yards behind both rows, with sheds, bins and woodpiles; alleys between shops
  for (const [z0, z1] of [[23, 36], [76, 88]]) {
    floor(22, z0, 89, z1, GY, () => (r() < 0.75 ? B.TURF : B.PATH));
    for (const x of [36, 49, 62, 75]) for (let z = z0; z <= z1; z++) P(x, F, z, B.PICKET_FENCE);
    for (let x = 22; x <= 89; x++) P(x, F, z0 === 23 ? z0 : z1, B.PICKET_FENCE);
    for (const x of [36, 49, 62, 75]) P(x, F, z0 === 23 ? 36 : 76, B.AIR);     // gates from the alleys
  }
  for (const x of [36, 49, 62, 75]) floor(x, 37, x, 50, GY, B.GRAVEL), floor(x, 62, x, 75, GY, B.GRAVEL);
  // Sheds and clutter in each yard.
  for (const [x0, z0, north] of [[25, 26, true], [51, 26, true], [77, 27, true], [27, 80, false], [40, 81, false], [66, 80, false], [80, 80, false]]) {
    const x1 = x0 + 5, z1 = z0 + 4;
    floor(x0, z0, x1, z1, GY, B.PLANKS_DARK);
    walls(x0, F, z0, x1, F + 2, z1, B.WEATHERED_PLANKS);
    gable(x0, z0, x1, z1, F + 3, 'x', B.STAIRS_DARK, B.WEATHERED_PLANKS, B.SLAB_DARK);
    door(x0 + 2, F, north ? z1 : z0, x0 + 2, north ? z1 : z0);
    clutter(x0 + 1, F, z0 + 1, x1 - 1, z1 - 1, [B.BARREL, B.CRATE, B.CRATE_SMALL, B.BASKET, B.DRUM_GRAY, B.SANDBAGS], 0.45, 0.3);
    P(x0 + 2, F + 2, z0 + 2, B.LANTERN_HANG);
  }
  clutter(23, F, 24, 88, 35, [B.BARREL, B.CRATE, B.BIN_GREEN, B.BIN_BLUE, B.TRASH_CAN, B.OAK_LOG, B.HAY, B.BASKET], 0.05, 0.3);
  clutter(23, F, 77, 88, 87, [B.BARREL, B.CRATE, B.BIN_GREEN, B.BIN_BLUE, B.TRASH_CAN, B.OAK_LOG, B.HAY, B.BASKET], 0.05, 0.3);
  for (const [x, z] of [[33, 30], [70, 31], [58, 84], [86, 85]]) tree(x, F, z, { h: 5 });
  room('North Yards West', 32, F, 30, 7); room('North Yards East', 72, F, 30, 9);
  room('South Yards West', 34, F, 82, 7); room('South Yards East', 74, F, 82, 9);
  // Street ends: a fountain to the west, a gate arch to the east.
  for (let z = 53; z <= 59; z++) for (let x = 22; x <= 23; x++) P(x, F, z, B.HEDGE);
  for (const z of [51, 61]) { fill(89, F, z, 89, F + 4, z, B.BRICKS); }
  fill(89, F + 5, 51, 89, F + 5, 61, B.BRICKS); for (let z = 52; z <= 60; z++) P(89, F, z, B.IRON_FENCE);
  k.bounds(22, 23, 89, 88);

  const spawns = [];
  for (let x = 26; x <= 86; x += 6) spawns.push({ x: x + 0.5, y: F, z: 56.5 + (x % 12 ? 1 : -1), yaw: 0 });
  return { spawns: spawns.filter((s) => G(Math.floor(s.x), F, Math.floor(s.z)) === B.AIR), lobby: { x: 40.5, y: F, z: 56.5, yaw: 0 }, rooms: k.rooms, ...sr, release: { x: 55.5, y: F, z: 60.5 }, bounds: { x0: 22, z0: 23, x1: 89, z1: 88 }, voidY: -5 };
}

export default { id: 'lanternrow', name: 'Lantern Row', atmo: 'cityDusk', build };
