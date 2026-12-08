// SUNREEF BOARDWALK: a seaside strip. From north to south: a row of pastel
// beach houses in fenced yards (furnished living rooms, kitchens and
// bedrooms; palms, a pool, a barbecue), a backstreet with parked cars, then
// the boardwalk shops whose fronts open onto a raised plank boardwalk: an
// arcade full of game cabinets, a snack bar with a serving hatch, an ice
// cream parlour, a surf shop, a diner with booths and a roof terrace, and a
// two-storey motel. Pier Plaza opens onto a long pier with ladders down to
// the water and a bait shack at the end. Below the boardwalk is the beach
// (you can crawl underneath the deck), with lifeguard towers, umbrellas and
// towels, sloping gently into the sea. Zombies start in a lifeguard
// station and a boathouse at the two ends of the beach.
import { B, FACE, fill, clear, walls, ring, ladder, line, flight, building, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';
import { furnishRoom, partition, car, palm, ceilingLights } from './rooms.js';

export default { id: 'sunreef', name: 'Sunreef Boardwalk', sky: 'day', fog: [75, 230], build };

function build(w, r) {
  const M = w.sx - 1, gy = 9, bl = 6;          // street / boardwalk level, beach sand level
  const BW0 = 58, BW1 = 69, SEA = 96;          // boardwalk z range, first sea row
  const posts = [], spawns = [], zombieRooms = [];
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  // ------------------------------------------------------------ ground, beach and sea
  for (let z = 0; z <= M; z++) for (let x = 0; x <= M; x++) {
    if (z < BW0) { fill(w, x, 1, z, x, gy - 1, z, B.STONE); w.put(x, gy, z, B.TURF); continue; }
    if (z < SEA) { fill(w, x, 1, z, x, bl - 1, z, B.SANDSTONE); w.put(x, bl, z, B.SAND); continue; }
    // Sea floor drops one block per band, so a swimmer can always walk back out.
    const floor = z < 100 ? bl - 1 : z < 106 ? bl - 2 : bl - 3;
    fill(w, x, 1, z, x, floor - 1, z, B.SANDSTONE);
    w.put(x, floor, z, B.SAND);
    for (let y = floor + 1; y <= bl; y++) w.put(x, y, z, B.WATER);
  }
  // Retaining wall under the boardwalk's landward edge.
  for (let x = 0; x <= M; x++) for (let y = bl + 1; y <= gy; y++) w.put(x, y, BW0 - 1, y === gy ? B.SMOOTH_SANDSTONE : B.SANDSTONE);

  // ------------------------------------------------------------ boardwalk
  for (let x = 1; x < M; x++) for (let z = BW0; z <= BW1; z++) w.put(x, gy, z, (z - BW0) % 4 === 0 ? B.PLANKS : B.WEATHERED_PLANKS);
  for (let x = 2; x < M; x += 6) for (const z of [BW0, BW0 + 6, BW1]) for (let y = bl + 1; y < gy; y++) w.put(x, y, z, B.OAK_LOG);
  // Seaward railing with gaps (drop down to the sand anywhere there's a gap).
  const STAIRS = [14, 40, 88, 114];
  for (let x = 1; x < M; x++) {
    if (STAIRS.some((s) => x >= s - 1 && x <= s + 3) || (x >= 57 && x <= 66) || x % 9 === 4) continue;
    w.put(x, gy + 1, BW1, B.FENCE);
  }
  // Wide stairs down to the beach.
  for (const sx of STAIRS) flight(w, sx, bl + 1, BW1 + 3, 'n', 3, B.STAIRS_PLANK, B.PLANKS, bl + 1, 3, 'e');
  // Lamps and benches along the boardwalk.
  for (let x = 6; x < M - 4; x += 12) {
    if (x >= 52 && x <= 70) continue;
    w.put(x, gy + 1, BW1 - 1, B.STREET_LAMP);
    w.put(x + 3, gy + 1, BW1 - 1, B.BENCH_OAK + FACE.n); w.put(x + 4, gy + 1, BW1 - 1, B.BENCH_OAK + FACE.n);
    w.put(x + 6, gy + 1, BW0 + 1, B.TRASH_CAN);
  }
  for (const x of [10, 34, 92, 120]) palm(w, x, gy + 1, BW0 + 6, r, 6);
  posts.push({ x: 20.5, y: bl + 1, z: 62.5 }, { x: 50.5, y: bl + 1, z: 64.5 }, { x: 80.5, y: bl + 1, z: 61.5 }, { x: 105.5, y: bl + 1, z: 65.5 });   // under the deck

  // ------------------------------------------------------------ boardwalk shops
  const front = BW0 - 2;   // z 56: shop fronts face the boardwalk
  // Arcade: rows of game cabinets back to back, a prize counter, neon lights.
  {
    const x0 = 4, x1 = 22, z0 = 42;
    const b = building(w, r, {
      x0, z0, x1, z1: front, y: gy, floors: 1, fh: 6, wall: B.CONCRETE_PURPLE, trim: B.CONCRETE_MAGENTA, floor: B.MOSAIC_PURPLE, ceil: B.CONCRETE_BLACK,
      window: B.GLASS_PINK, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.CONCRETE_MAGENTA, rail: B.IRON_FENCE,
      doors: [[12, front], [13, front], [14, front], [13, z0]], doorH: 3, lantern: false,
    });
    for (let x = 7; x <= 19; x++) {
      if (x === 13) continue;
      w.put(x, gy + 1, 47, B.GAME_CABINET + FACE.n); w.put(x, gy + 1, 48, B.GAME_CABINET + FACE.s);
      if (x % 2) { w.put(x, gy + 1, z0 + 1, B.GAME_CABINET + FACE.s); }
    }
    for (let z = 50; z <= 54; z += 2) { w.put(x0 + 1, gy + 1, z, B.GAME_CABINET + FACE.e); w.put(x1 - 1, gy + 1, z, B.GAME_CABINET + FACE.w); }
    for (let x = 15; x <= 19; x++) w.put(x, gy + 1, 53, B.COUNTER + FACE.s);
    for (let x = 15; x <= 19; x++) w.put(x, gy + 1, 55, B.AIR);
    for (const [x, z] of [[8, 45], [17, 45], [8, 51], [17, 51]]) w.put(x, gy + 5, z, (x + z) % 2 ? B.LAMP_PINK : B.LAMP_CYAN);
    for (let x = x0; x <= x1; x++) w.put(x, gy + 7, front + 1, x % 2 ? B.LAMP_MAGENTA : B.LAMP_CYAN);
    posts.push(...b.posts, { x: 10.5, y: gy + 1, z: 45.5 }, { x: 17.5, y: gy + 1, z: 50.5 });
  }
  // Snack bar: a serving hatch onto the boardwalk with stools, kitchen inside, flat upstairs.
  {
    const x0 = 26, x1 = 38, z0 = 44;
    const b = building(w, r, {
      x0, z0, x1, z1: front, y: gy, floors: 2, fh: 5, wall: B.CONCRETE_YELLOW, trim: B.WHITE_PLANKS, floor: B.MOSAIC_WHITE, ceil: B.CONCRETE_WHITE,
      window: B.WINDOW_WOOD, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.WHITE_PLANKS, rail: B.IRON_FENCE, doors: [[x1, 50], [32, z0]], lantern: false,
      furnish: (ww, room) => { if (room.y > gy) furnishRoom(ww, room, ['bed', 'sofa', 'kitchen', 'plant', 'lamp'], r, { wood: 'ASHWOOD', sofa: B.SOFA_LIGHT_BLUE }); },
    });
    for (let x = 28; x <= 36; x++) { w.put(x, gy + 1, front, B.COUNTER + FACE.s); w.put(x, gy + 2, front, B.AIR); w.put(x, gy + 3, front, B.AIR); w.put(x, gy + 4, front + 1, B.AWNING_RED + FACE.s); }
    for (let x = 28; x <= 36; x += 2) w.put(x, gy + 1, front + 1, B.STOOL_CHERRY);
    for (let x = 28; x <= 36; x++) w.put(x, gy + 1, z0 + 1, [B.OVEN, B.COUNTER, B.FRIDGE, B.COUNTER_SINK][x % 4] + FACE.s);
    w.put(30, gy + 1, z0 + 1, B.AIR);   // keep the back door clear
    w.put(32, gy + 1, z0 + 1, B.AIR);
    posts.push(...b.posts, { x: 32.5, y: gy + 1, z: 50.5 }, { x: 29.5, y: gy + 6, z: 52.5 });
  }
  // Ice cream parlour: counter with cold cabinets, little tables and chairs.
  {
    const x0 = 42, x1 = 54, z0 = 44;
    const b = building(w, r, {
      x0, z0, x1, z1: front, y: gy, floors: 1, fh: 5, wall: B.CONCRETE_PINK, trim: B.WHITE_PLANKS, floor: B.MOSAIC_PINK, ceil: B.CONCRETE_WHITE,
      window: B.GLASS, windowEvery: 2, roof: 'gable', roofMat: B.TERRACOTTA_BRICKS, doors: [[47, front], [48, front], [49, front], [48, z0]], lantern: false,
    });
    for (let x = 44; x <= 52; x++) if (x !== 48) { w.put(x, gy + 1, 47, B.COUNTER + FACE.s); w.put(x, gy + 1, z0 + 1, (x % 2 ? B.FRIDGE : B.FRIDGE_STEEL) + FACE.s); }
    for (const [x, z] of [[44, 50], [44, 53], [52, 50], [52, 53]]) { w.put(x, gy + 1, z, B.TABLE_CHERRY); w.put(x - 1, gy + 1, z, B.CHAIR_CHERRY + FACE.e); w.put(x + 1, gy + 1, z, B.CHAIR_CHERRY + FACE.w); }
    for (let x = x0; x <= x1; x++) w.put(x, gy + 4, front + 1, x % 2 ? B.AWNING_RED + FACE.s : B.AWNING_BLUE + FACE.s);
    ceilingLights(w, 44, 46, 52, 54, gy + 4, 4);
    posts.push(...b.posts, { x: 50.5, y: gy + 1, z: 45.5 });
  }
  // Pier Plaza: paving, palms, benches and an arch over the pier entrance.
  for (let z = 42; z <= front + 1; z++) for (let x = 56; x <= 67; x++) w.put(x, gy, z, (x + z) % 2 ? B.MOSAIC_WHITE : B.MOSAIC_LIGHT_BLUE);
  for (const [x, z] of [[57, 44], [66, 44], [57, 53], [66, 53]]) palm(w, x, gy + 1, z, r, 6);
  for (const [x, z, f] of [[59, 48, 'e'], [64, 48, 'w'], [59, 50, 'e'], [64, 50, 'w']]) w.put(x, gy + 1, z, B.BENCH_OAK + FACE[f]);
  for (const x of [57, 66]) for (let y = gy + 1; y <= gy + 5; y++) w.put(x, y, BW1, B.SMOOTH_SANDSTONE);
  for (let x = 57; x <= 66; x++) w.put(x, gy + 6, BW1, x % 2 ? B.LAMP_LIGHT_BLUE : B.CONCRETE_WHITE);
  // Surf shop: board racks and shelves below, a flat above.
  {
    const x0 = 70, x1 = 84, z0 = 44;
    const b = building(w, r, {
      x0, z0, x1, z1: front, y: gy, floors: 2, fh: 5, wall: B.CONCRETE_LIGHT_BLUE, trim: B.WHITE_PLANKS, floor: B.ASHWOOD_PLANKS, ceil: B.WHITE_PLANKS,
      window: B.WINDOW_WOOD, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.WHITE_PLANKS, rail: B.IRON_FENCE, doors: [[76, front], [77, front], [x0, 50]], lantern: false,
      furnish: (ww, room) => {
        if (room.y === gy) {
          for (const sx of [73, 80]) for (let z = 47; z <= 52; z++) { ww.put(sx, gy + 1, z, z % 2 ? B.SHELF : B.CRATE_SMALL); if (z % 2) ww.put(sx, gy + 2, z, B.SHELF); }
          for (let x = 72; x <= 82; x += 2) if (ww.get(x, gy + 2, z0 + 1) === B.AIR && !room.keep.has(`${x},${z0 + 1}`)) ww.put(x, gy + 2, z0 + 1, B.TOOL_RACK + FACE.s);
          ww.put(82, gy + 1, 54, B.COUNTER + FACE.w); ww.put(82, gy + 1, 53, B.COUNTER + FACE.w);
        } else furnishRoom(ww, room, ['sofa', 'bed', 'kitchen', 'books', 'plant', 'table'], r, { wood: 'BAMBOO', sofa: B.SOFA_CYAN });
      },
    });
    for (let x = x0; x <= x1; x++) w.put(x, gy + 4, front + 1, B.AWNING_BLUE + FACE.s);
    posts.push(...b.posts, { x: 77.5, y: gy + 1, z: 49.5 }, { x: 74.5, y: gy + 6, z: 52.5 });
  }
  // Diner: booths along the front, counter and stools, kitchen, roof terrace.
  {
    const x0 = 88, x1 = 104, z0 = 42;
    const b = building(w, r, {
      x0, z0, x1, z1: front, y: gy, floors: 1, fh: 5, wall: B.CONCRETE_WHITE, trim: B.CONCRETE_CYAN, floor: B.MOSAIC_CYAN, ceil: B.CONCRETE_WHITE,
      window: B.GLASS, windowEvery: 2, roof: 'flat', roofMat: B.ASHWOOD_PLANKS, parapet: B.CONCRETE_CYAN, rail: B.GLASS_RAILING, doors: [[95, front], [96, front], [97, front], [x1, 48]], lantern: false,
    });
    for (const bx of [89, 91, 93, 99, 101, 103]) { w.put(bx, gy + 1, 55, B.SOFA_RED + FACE.n); w.put(bx, gy + 1, 54, B.TABLE_WALNUT); w.put(bx, gy + 1, 53, B.SOFA_RED + FACE.s); }
    for (let x = 90; x <= 102; x++) { w.put(x, gy + 1, 46, B.COUNTER + FACE.s); if (x % 2 === 0) w.put(x, gy + 1, 47, B.STOOL_WALNUT); }
    w.put(102, gy + 1, 46, B.AIR);
    for (let x = 89; x <= 101; x += 2) w.put(x, gy + 1, z0 + 1, [B.OVEN, B.FRIDGE, B.COUNTER_SINK, B.OVEN][(x >> 1) % 4] + FACE.s);
    ceilingLights(w, 90, 44, 102, 54, gy + 4, 4);
    // Roof terrace: tables under umbrellas.
    for (const [x, z] of [[92, 47], [100, 47], [96, 52]]) {
      w.put(x, b.roofY + 1, z, B.TABLE_ACACIA); w.put(x + 1, b.roofY + 1, z, B.CHAIR_ACACIA + FACE.w); w.put(x - 1, b.roofY + 1, z, B.CHAIR_ACACIA + FACE.e);
      w.put(x, b.roofY + 2, z, B.FENCE); w.put(x, b.roofY + 3, z, B.FENCE);
      for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) w.put(x + dx, b.roofY + 4, z + dz, B.FLUFF_ORANGE);
    }
    for (let x = x0; x <= x1; x++) w.put(x, gy + 6, front + 1, x % 3 ? B.CONCRETE_CYAN : B.LAMP_YELLOW);
    posts.push(...b.posts, { x: 96.5, y: gy + 1, z: 50.5 }, { x: 102.5, y: gy + 1, z: 44.5 });
  }
  // Motel: a reception downstairs and guest rooms on both floors.
  {
    const x0 = 108, x1 = 124, z0 = 42, fh = 5;
    const b = building(w, r, {
      x0, z0, x1, z1: front, y: gy, floors: 2, fh, wall: B.CONCRETE_ORANGE, trim: B.WHITE_PLANKS, floor: B.PARQUET, ceil: B.PLASTER,
      window: B.WINDOW_WOOD, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.WHITE_PLANKS, rail: B.IRON_FENCE, doors: [[120, front], [116, z0], [x0, 49]], lantern: false,
      furnish: (ww, room) => {
        partition(ww, room, 'z', 116, 52, fh - 1, B.PLASTER);
        if (room.y === gy) {
          for (let z = 47; z <= 50; z++) ww.put(113, gy + 1, z, B.COUNTER + FACE.w);
          furnishRoom(ww, { ...room, x1: 115 }, ['sofa', 'plant', 'plant', 'books'], r, { wood: 'WALNUT', sofa: B.SOFA_ORANGE });
          furnishRoom(ww, { ...room, x0: 117 }, ['bed', 'bed', 'tv', 'cupboard', 'lamp'], r, { wood: 'WALNUT' });
        } else {
          partition(ww, { ...room, x0: 117 }, 'x', 49, 120, fh - 1, B.PLASTER);
          furnishRoom(ww, { ...room, x1: 115 }, ['bed', 'tv', 'cupboard', 'lamp'], r, { wood: 'WALNUT' });
          furnishRoom(ww, { ...room, x0: 117, z1: 48 }, ['bed', 'tv', 'plant'], r, { wood: 'WALNUT' });
          furnishRoom(ww, { ...room, x0: 117, z0: 50 }, ['bed', 'cupboard', 'lamp'], r, { wood: 'WALNUT' });
        }
      },
    });
    for (let x = x0; x <= x1; x++) w.put(x, gy + 6, front + 1, x % 2 ? B.LAMP_RED : B.CONCRETE_WHITE);
    posts.push(...b.posts);
    for (const fl of b.floors) posts.push({ x: 120.5, y: fl.y + 1, z: 45.5 }, { x: 110.5, y: fl.y + 1, z: 53.5 });
  }

  // ------------------------------------------------------------ backstreet
  for (let z = 32; z <= 41; z++) for (let x = 0; x <= M; x++) {
    const k = z - 32;
    w.put(x, gy, z, k === 0 || k === 9 ? B.PAVEMENT : k === 1 || k === 8 ? B.SMOOTH_STONE : (k === 4 || k === 5) && (x >> 1) % 3 ? B.CONCRETE_WHITE : B.ASPHALT);
  }
  for (const [x, z, col] of [[8, 34, 'RED'], [30, 38, 'LIGHT_BLUE'], [78, 34, 'WHITE'], [104, 38, 'YELLOW'], [118, 34, 'GREEN']]) car(w, x, gy + 1, z, 'x', col, false);
  for (let x = 4; x < M - 3; x += 14) { w.put(x, gy + 1, 33, B.STREET_LAMP); w.put(x + 7, gy + 1, 40, B.STREET_LAMP); w.put(x + 2, gy + 1, 40, pick(r, [B.BIN_GREEN, B.BIN_BLUE, B.TRASH_CAN])); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spawns.push({ x: 64 + Math.cos(a) * 3.5 + 0.5, y: gy + 1, z: 36.5 + Math.sin(a) * 2.5, yaw: -a - Math.PI / 2 }); }

  // ------------------------------------------------------------ beach houses
  const HOUSES = [[4, 20, B.CONCRETE_LIGHT_BLUE], [27, 44, B.CONCRETE_PINK], [51, 66, B.CONCRETE_YELLOW], [76, 93, B.CONCRETE_WHITE], [101, 120, B.CONCRETE_LIME]];
  for (let i = 0; i < HOUSES.length; i++) {
    const [x0, x1, wall] = HOUSES[i];
    const z0 = 8, z1 = 21, mx = Math.floor((x0 + x1) / 2);
    const b = building(w, r, {
      x0, z0, x1, z1, y: gy, floors: 2, fh: 5, wall, trim: B.WHITE_PLANKS, floor: B.ASHWOOD_PLANKS, ceil: B.WHITE_PLANKS, window: B.WINDOW_WOOD,
      roof: i % 2 ? 'flat' : 'gable', roofMat: i % 2 ? B.STONE_TILES : pick(r, [B.TERRACOTTA_BRICKS, B.ROOF]), parapet: B.WHITE_PLANKS, rail: B.PICKET_FENCE,
      doors: [[mx, z1], [x0, 14]], attic: i % 2 === 0, webs: 0,
      furnish: (ww, room) => furnishRoom(ww, room, room.y === gy ? ['sofa', 'kitchen', 'table', 'plant', 'tv', 'books'] : ['bed', 'bed', 'cupboard', 'lamp', 'plant', 'desk'], r, { wood: pick(r, ['ASHWOOD', 'OAK', 'BAMBOO', 'CHERRY']) }),
    });
    posts.push(...b.posts, { x: x0 + 2.5, y: gy + 1, z: z0 + 2.5 }, { x: x1 - 2.5, y: gy + 6, z: z0 + 2.5 });
    // Yard: picket fence with a gate, a path, a palm, deck chairs.
    const yx0 = x0 - 2, yx1 = x1 + 2, yz0 = 4, yz1 = 30;
    for (let x = yx0; x <= yx1; x++) { if (Math.abs(x - mx) > 1) w.put(x, gy + 1, yz1, B.PICKET_FENCE); w.put(x, gy + 1, yz0, B.PICKET_FENCE); }
    for (let z = yz0; z <= yz1; z++) for (const x of [yx0, yx1]) if (z !== 14 && z !== 26) w.put(x, gy + 1, z, B.PICKET_FENCE);
    for (let z = z1 + 1; z < yz1; z++) w.put(mx, gy, z, B.PATH);
    palm(w, x1 - 1, gy + 1, 26, r);
    w.put(x0 + 1, gy + 1, 25, B.BENCH_BAMBOO + FACE.s); w.put(x0 + 2, gy + 1, 25, B.BENCH_BAMBOO + FACE.s);
    if (i === 2) {
      // Pool (one block deep, steps not needed) with tiles round it.
      for (let z = 23; z <= 28; z++) for (let x = x0; x <= x0 + 5; x++) w.put(x, gy, z, z === 23 || z === 28 || x === x0 || x === x0 + 5 ? B.MOSAIC_WHITE : B.WATER);
      for (let z = 24; z <= 27; z++) for (let x = x0 + 1; x <= x0 + 4; x++) w.put(x, gy - 1, z, B.BLUE_TILES);
      for (const x of [x0 + 1, x0 + 2]) w.put(x, gy + 1, 25, B.AIR);
    }
    if (i === 3) { w.put(x0 + 4, gy + 1, 26, B.FURNACE); w.put(x0 + 4, gy + 2, 26, B.PIPE_STEEL); w.put(x0 + 6, gy + 1, 26, B.TABLE_OAK); }
    posts.push({ x: x0 + 0.5, y: gy + 1, z: 28.5 });
  }

  // ------------------------------------------------------------ pier
  const PX0 = 58, PX1 = 65, PZ1 = 104;
  for (let z = BW1 + 1; z <= PZ1; z++) for (let x = PX0; x <= PX1; x++) {
    w.put(x, gy, z, (x === PX0 || x === PX1) ? B.PLANKS_DARK : B.WEATHERED_PLANKS);
    for (let y = bl + 1; y < gy; y++) if (w.get(x, y, z) !== B.WATER) w.put(x, y, z, B.AIR);
  }
  for (let z = BW1 + 3; z <= PZ1; z += 5) for (const x of [PX0, PX1]) for (let y = bl - 3; y < gy; y++) w.put(x, y, z, B.OAK_LOG);
  for (let z = BW1 + 1; z <= PZ1; z++) for (const x of [PX0, PX1]) if (z % 6 !== 0) w.put(x, gy + 1, z, B.FENCE);
  // Pier head: a wider deck with a bait shack and benches.
  const HZ0 = PZ1 + 1, HZ1 = 120, HX0 = 52, HX1 = 71;
  for (let z = HZ0; z <= HZ1; z++) for (let x = HX0; x <= HX1; x++) w.put(x, gy, z, (x + z) % 5 ? B.WEATHERED_PLANKS : B.PLANKS_DARK);
  for (let z = HZ0; z <= HZ1; z += 5) for (const x of [HX0, HX1]) for (let y = bl - 3; y < gy; y++) w.put(x, y, z, B.OAK_LOG);
  for (let x = HX0; x <= HX1; x++) { if (x < PX0 || x > PX1) w.put(x, gy + 1, HZ0, x % 4 ? B.FENCE : B.AIR); w.put(x, gy + 1, HZ1, x % 4 ? B.FENCE : B.AIR); }
  for (let z = HZ0; z <= HZ1; z++) for (const x of [HX0, HX1]) w.put(x, gy + 1, z, z % 4 ? B.FENCE : B.AIR);
  {
    const b = building(w, r, {
      x0: 56, z0: 110, x1: 67, z1: 117, y: gy, floors: 1, fh: 5, wall: B.WEATHERED_PLANKS, trim: B.LOG_DARK, floor: B.PLANKS_DARK, window: B.WINDOW_WOOD,
      roof: 'gable', roofMat: B.ROOF, doors: [[61, 110], [62, 110], [67, 114]], lantern: true,
      furnish: (ww, room) => furnishRoom(ww, room, ['fridge', 'crates', 'bench', 'shelf', 'crates', 'chair'], r, { wood: 'DARK' }),
    });
    for (let x = 58; x <= 65; x++) if (x !== 61 && x !== 62) w.put(x, gy + 1, 112, B.COUNTER + FACE.n);
    posts.push(...b.posts, { x: 60.5, y: gy + 1, z: 115.5 }, { x: 54.5, y: gy + 1, z: 118.5 }, { x: 69.5, y: gy + 1, z: 107.5 });
  }
  for (const [x, z, f] of [[54, 108, 's'], [69, 119, 'n']]) w.put(x, gy + 1, z, B.BENCH_DARK + FACE[f]);
  w.put(70, gy + 1, 110, B.ROPE_COIL); w.put(53, gy + 1, 113, B.BARREL);
  // Ladders down to the water, each against a post so it can be climbed.
  for (const [lx, lz, f, px] of [[PX0 - 1, 100, 'w', PX0], [PX1 + 1, 103, 'e', PX1], [HX0 - 1, 116, 'w', HX0], [HX1 + 1, 112, 'e', HX1]]) {
    for (let y = bl - 3; y < gy; y++) w.put(px, y, lz, B.OAK_LOG);
    ladder(w, lx, lz, bl - 1, gy, f);
    w.put(px, gy + 1, lz, B.AIR);
  }
  posts.push({ x: 61.5, y: gy + 1, z: 84.5 });

  // ------------------------------------------------------------ beach
  // Lifeguard towers: a raised platform with a railing, roof and ladder.
  for (const tx of [24, 82, 104]) {
    const tz = 84;
    for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) for (let y = bl + 1; y <= gy + 3; y++) w.put(tx + dx, y, tz + dz, y <= gy ? B.FENCE : B.FENCE_DARK);
    fill(w, tx, gy + 1, tz, tx + 2, gy + 1, tz + 2, B.WHITE_PLANKS);
    for (let y = bl + 1; y <= gy; y++) w.put(tx + 1, y, tz + 2, B.WHITE_PLANKS);
    for (const [dx, dz] of [[1, 0], [0, 1], [2, 1]]) w.put(tx + dx, gy + 2, tz + dz, B.FENCE);
    for (let dz = -1; dz <= 3; dz++) for (let dx = -1; dx <= 3; dx++) w.put(tx + dx, gy + 4, tz + dz, (dx + 1) % 2 ? B.CONCRETE_WHITE : B.CONCRETE_RED);
    ladder(w, tx + 1, tz + 3, bl + 1, gy + 1, 's');
    w.put(tx + 1, gy + 2, tz + 2, B.AIR);
    posts.push({ x: tx + 1.5, y: gy + 2, z: tz + 1.5 });
  }
  // Umbrellas, towels, a sandcastle, palms and a rowing boat.
  const COLS = ['RED', 'YELLOW', 'LIGHT_BLUE', 'LIME', 'ORANGE', 'PINK'];
  for (let k = 0; k < 14; k++) {
    const x = 6 + Math.floor(r() * 116), z = 74 + Math.floor(r() * 18);
    if (w.get(x, bl + 1, z) !== B.AIR || (x >= 52 && x <= 71) || STAIRS.some((s) => Math.abs(x - s - 1) < 4)) continue;
    const col = pick(r, COLS);
    w.put(x, bl + 1, z, B.FENCE); w.put(x, bl + 2, z, B.FENCE);
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.get(x + dx, bl + 3, z + dz) === B.AIR) w.put(x + dx, bl + 3, z + dz, B[`FLUFF_${col}`]);
    if (w.get(x + 1, bl + 1, z + 1) === B.AIR && w.get(x + 1, bl + 1, z + 2) === B.AIR) { w.put(x + 1, bl + 1, z + 1, B[`CARPET_${pick(r, COLS)}`]); w.put(x + 1, bl + 1, z + 2, B[`CARPET_${pick(r, COLS)}`]); }
  }
  for (const [x, z] of [[18, 92], [46, 78], [74, 90], [98, 76], [124, 90], [6, 90]]) if (w.get(x, bl + 1, z) === B.AIR) palm(w, x, bl + 1, z, r);
  for (const [x, z, h] of [[36, 90, 2], [37, 90, 1], [36, 91, 1], [35, 90, 1]]) for (let k = 1; k <= h; k++) w.put(x, bl + k, z, k === h ? B.SLAB_SANDSTONE : B.SANDSTONE);
  for (let x = 90; x <= 94; x++) { w.put(x, bl + 1, 93, x === 90 || x === 94 ? B.SLAB_PLANK : B.PLANKS); if (x > 90 && x < 94) { w.put(x, bl + 1, 92, B.SLAB_PLANK); w.put(x, bl + 1, 94, B.SLAB_PLANK); } }
  posts.push({ x: 92.5, y: bl + 2, z: 93.5 }, { x: 30.5, y: bl + 1, z: 80.5 }, { x: 112.5, y: bl + 1, z: 88.5 });

  // ------------------------------------------------------------ zombie rooms: lifeguard station and boathouse
  for (const [x0, ex] of [[2, 'e'], [116, 'w']]) {
    const x1 = x0 + 9, z0 = 74, z1 = 83;
    fill(w, x0, bl, z0, x1, bl, z1, B.PLANKS_DARK);
    walls(w, x0, bl + 1, z0, x1, bl + 4, z1, ex === 'e' ? B.CONCRETE_WHITE : B.WEATHERED_PLANKS);
    clear(w, x0 + 1, bl + 1, z0 + 1, x1 - 1, bl + 3, z1 - 1);
    fill(w, x0, bl + 4, z0, x1, bl + 4, z1, ex === 'e' ? B.CONCRETE_RED : B.PLANKS_DARK);
    const mz = 78, mx = x0 + 4;
    const dx = ex === 'e' ? x1 : x0;
    for (const [px, pz] of [[dx, mz], [dx, mz + 1], [mx, z0], [mx + 1, z0], [mx, z1], [mx + 1, z1]]) { w.put(px, bl + 1, pz, B.AIR); w.put(px, bl + 2, pz, B.AIR); }
    w.put(x0 + 1, bl + 1, z0 + 1, ex === 'e' ? B.CUPBOARD_PINE + FACE.e : B.BARREL); w.put(x1 - 1, bl + 1, z1 - 1, B.CRATE);
    w.put(mx, bl + 3, mz, B.LANTERN_HANG);
    if (ex === 'w') for (let z = z0 + 2; z <= z1 - 2; z++) w.put(x1 - 2, bl + 1, z, z === z0 + 2 || z === z1 - 2 ? B.SLAB_PLANK : B.PLANKS);
    zombieRooms.push({ x0: x0 + 1, z0: z0 + 1, x1: x1 - 1, z1: z1 - 1, y: bl + 1 });
  }

  void ring; void line;
  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'tropical', pal: { vehicle: 'car', cars: ['CYAN', 'PINK', 'YELLOW', 'WHITE', 'LIME'], tower: { wall: B.WHITE_BRICKS, trim: B.CONCRETE_CYAN, roof: B.STAIRS_BAMBOO, roofTop: B.THATCH, floor: B.BAMBOO_PLANKS, window: B.WINDOW_WOOD, top: 'lamp' } }, landmark: { at: { x0: 100, z0: 72, y: bl + 1, rot: 0 }, clear: true }, bridges: 3, stairs: 2, pieces: { stalls: 2, plaza: 1, watch: 2, yard: 1, parking: 1, lookout: 1 } }));
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}
