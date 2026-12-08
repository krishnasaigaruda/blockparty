// HOLLOW AVENUE: a downtown left to the weeds. Two cracked avenues cross in
// the middle, littered with rusted cars and a stalled bus you can walk
// through. The north-west holds two broken brick apartment blocks (furnished
// flats with sofas, kitchens and beds; a collapsed corner, holes punched in
// the walls, vines down the brick). The north-east is a ruined supermarket
// (shelf aisles, checkouts, fridges, a storeroom, a caved-in roof) over a
// parking lot of wrecks. The south-west has a third block, an overgrown park
// and a diner with booths. In the south-east an overpass has collapsed in
// the middle into two ramps; under it lies a camp, beside it a pharmacy and
// an old hotel. Zombies start in two storm-drain sheds.
import { B, BLOCKS, DIR, FACE, fill, clear, walls, ring, ladder, line, flight, building, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';
import { furnishRoom, partition, car, bed, ceilingLights } from './rooms.js';
import { tree } from '../../game/worldgen.js';

export default { id: 'hollow', name: 'Hollow Avenue', sky: 'day', fog: [50, 170], build };

function build(w, r) {
  const M = w.sx - 1, gy = 6;
  const posts = [], spawns = [], zombieRooms = [];
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);
  // Wild ground: turf, moss, podzol and gravel.
  for (let z = 0; z <= M; z++) for (let x = 0; x <= M; x++) {
    const k = (x * 13 + z * 7 + ((x * z) % 7)) % 17;
    w.put(x, gy, z, k < 2 ? B.MOSS : k < 4 ? B.PODZOL : k < 5 ? B.GRAVEL : B.TURF);
  }
  // ------------------------------------------------------------ cracked avenues
  const R0 = 56;   // both avenues run R0..R0+15
  const isRoad = (v) => v >= R0 && v <= R0 + 15;
  for (let z = 0; z <= M; z++) for (let x = 0; x <= M; x++) {
    const ix = isRoad(x), iz = isRoad(z);
    if (!ix && !iz) continue;
    const k = ix && iz ? 5 : ix ? x - R0 : z - R0;
    const t = ix && !iz ? z : x;
    const crack = ((x * 31 + z * 17) % 23) === 0 || ((x * 7 + z * 11) % 29) === 0;
    let id;
    if (k <= 2 || k >= 13) id = k === 2 || k === 13 ? B.SMOOTH_STONE : crack ? B.MOSSY_COBBLE : B.PAVEMENT;
    else id = crack ? pick(r, [B.GRAVEL, B.COBBLE, B.MOSSY_COBBLE, B.TURF]) : (k === 7 || k === 8) && !(ix && iz) && ((t >> 1) % 3 !== 0) ? B.CONCRETE_YELLOW : B.ASPHALT;
    w.put(x, gy, z, id);
    if (crack && r() < 0.5) w.put(x, gy + 1, z, pick(r, [B.TALL_GRASS, B.FERN, B.TALL_GRASS, B.DEAD_BUSH]));
  }
  // A tree has split the asphalt near the crossing; potholes with rainwater.
  for (const [x, z] of [[60, 40], [66, 92], [36, 68]]) { w.put(x, gy, z, B.TURF); tree(w, x, gy + 1, z, r, { h: 5, leaf: B.OAK_LEAF }); }
  for (const [x, z] of [[62, 24], [69, 104], [30, 66], [110, 59]]) { w.put(x, gy, z, B.WATER); w.put(x + 1, gy, z, B.WATER); w.put(x, gy - 1, z, B.GRAVEL); w.put(x + 1, gy - 1, z, B.GRAVEL); }

  // ------------------------------------------------------------ NW: apartment blocks
  ruinedBlock(w, r, { x0: 6, z0: 8, x1: 30, z1: 26, y: gy, floors: 4, wall: B.BRICKS, trim: B.POLISHED_DARK, doors: [[18, 26], [30, 17], [6, 17]], collapse: 'nw' }, posts);
  ruinedBlock(w, r, { x0: 34, z0: 30, x1: 50, z1: 50, y: gy, floors: 3, wall: B.RED_BRICK, trim: B.DARK_BRICKS, doors: [[42, 50], [50, 40], [34, 36]], collapse: 'sw' }, posts);
  // Courtyard: dead trees, a burnt-out car, rubble piles, a bench.
  tree(w, 12, gy + 1, 40, r, { log: B.LOG_DARK, leaf: B.LEAF_AUTUMN, h: 5 });
  tree(w, 22, gy + 1, 46, r, { h: 4 });
  car(w, 10, gy + 1, 32, 'x', 'GRAY', true);
  for (const [x, z] of [[26, 34], [27, 34], [26, 35], [18, 50], [5, 46]]) w.put(x, gy + 1, z, B.RUBBLE);
  w.put(16, gy + 1, 44, B.METAL_BENCH + FACE.e);
  posts.push({ x: 20.5, y: gy + 1, z: 38.5 });

  // ------------------------------------------------------------ NE: supermarket and parking
  supermarket(w, r, gy, posts);
  for (let z = 40; z <= 53; z++) for (let x = 76; x <= 122; x++) {
    const line = (z === 40 || z === 53 || (x - 76) % 4 === 0) && z !== 46 && z !== 47;
    w.put(x, gy, z, line ? B.ROAD_LINE : ((x * 5 + z * 3) % 19 === 0 ? B.MOSSY_COBBLE : B.ASPHALT));
  }
  for (const [x, z, ax, col, wr] of [[77, 41, 'z', 'BLUE', false], [85, 48, 'z', 'RED', true], [93, 41, 'z', 'WHITE', true], [101, 48, 'z', 'GREEN', false], [109, 41, 'z', 'YELLOW', true], [96, 46, 'x', 'BLACK', true]]) car(w, x, gy + 1, z, ax, col, wr);
  for (const [x, z] of [[80, 46], [104, 52], [90, 52]]) for (let k = 1; k <= 3; k++) w.put(x, gy + k, z, k === 3 ? B.LANTERN : B.IRON_BARS);

  // ------------------------------------------------------------ SW: block, park, diner
  ruinedBlock(w, r, { x0: 6, z0: 78, x1: 26, z1: 96, y: gy, floors: 3, wall: B.CBRICK_YELLOW, trim: B.CBRICK_BROWN, doors: [[16, 78], [26, 87]], collapse: 'sw' }, posts);
  // Overgrown park: paths, trees, tall grass, a dry fountain, benches.
  for (let z = 76; z <= 122; z++) for (let x = 30; x <= 52; x++) {
    const path = x === 41 || x === 42 || z === 99 || z === 100;
    w.put(x, gy, z, path ? ((x + z) % 4 ? B.GRAVEL : B.MOSSY_COBBLE) : B.TURF);
    if (!path && r() < 0.18) w.put(x, gy + 1, z, pick(r, [B.TALL_GRASS, B.TALL_GRASS, B.FERN, B.FLOWER_YELLOW, B.FLOWER_RED]));
  }
  for (const [x, z] of [[33, 80], [49, 82], [34, 92], [50, 94], [48, 106], [33, 106], [50, 120]]) tree(w, x, gy + 1, z, r, { h: 5 + Math.floor(r() * 2), leaf: r() < 0.3 ? B.LEAF_AUTUMN : B.OAK_LEAF });
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const d = Math.max(Math.abs(dx), Math.abs(dz));
    if (d === 2 && dx !== 0 && dz !== 0) w.put(41 + dx, gy + 1, 99 + dz, B.MOSSY_COBBLE);
    else if (d < 2) w.put(41 + dx, gy, 99 + dz, B.MOSS);
  }
  w.put(41, gy + 1, 99, B.BROKEN_PILLAR);
  for (const [x, z, f] of [[39, 88, 'e'], [44, 88, 'w'], [39, 110, 'e'], [44, 110, 'w']]) w.put(x, gy + 1, z, B.METAL_BENCH + FACE[f]);
  posts.push({ x: 46.5, y: gy + 1, z: 100.5 }, { x: 36.5, y: gy + 1, z: 116.5 });
  diner(w, r, gy, posts);

  // ------------------------------------------------------------ SE: overpass, pharmacy, hotel
  overpass(w, r, gy, posts);
  {
    const b = building(w, r, {
      x0: 76, z0: 76, x1: 94, z1: 92, y: gy, floors: 2, fh: 5, wall: B.CBRICK_WHITE, trim: B.CONCRETE_GREEN, floor: B.STONE_TILES, ceil: B.CONCRETE_WHITE,
      window: B.WINDOW_MODERN, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.CONCRETE_GREEN, rail: B.IRON_FENCE, stairBase: B.STAIRS_CONCRETE_GRAY,
      doors: [[85, 76], [86, 76], [94, 84]], lantern: false, webs: 0.3,
      furnish: (ww, room) => {
        if (room.y === gy) {
          // Pharmacy floor: shelf rows and a dispensing counter.
          for (const sx of [80, 84, 88]) for (let z = room.z0 + 2; z <= room.z1 - 4; z++) if (ww.get(sx, gy + 1, z) === B.AIR && !room.keep.has(`${sx},${z}`)) { ww.put(sx, gy + 1, z, r() < 0.15 ? B.RUBBLE : B.SHELF); if (r() < 0.6) ww.put(sx, gy + 2, z, B.SHELF); }
          for (let x = 89; x <= 92; x++) ww.put(x, gy + 1, room.z0 + 1, B.COUNTER + FACE.s);
        } else furnishRoom(ww, room, ['desk', 'sofa', 'bed', 'kitchen', 'books', 'plant'], r, { wood: 'WALNUT' });
        ceilingLights(ww, room.x0 + 2, room.z0 + 2, room.x1 - 2, room.z1 - 2, room.y + 4, 5);
      },
    });
    w.put(85, gy + 4, 75, B.LAMP_GREEN); w.put(86, gy + 4, 75, B.LAMP_GREEN);
    posts.push(...b.posts, { x: 82.5, y: gy + 1, z: 88.5 }, { x: 90.5, y: gy + 6, z: 80.5 });
    damage(w, r, 76, 76, 94, 92, gy, 2, 5);
  }
  hotel(w, r, gy, posts);

  // ------------------------------------------------------------ cars, the bus, crossing
  for (const [x, z, ax, col, wr] of [[58, 10, 'z', 'RED', true], [66, 30, 'z', 'BLUE', false], [59, 48, 'z', 'WHITE', true], [64, 84, 'z', 'GREEN', true], [58, 112, 'z', 'YELLOW', false],
    [12, 58, 'x', 'BLACK', true], [30, 64, 'x', 'ORANGE', false], [44, 59, 'x', 'GRAY', true], [84, 66, 'x', 'RED', true], [112, 58, 'x', 'LIGHT_BLUE', false], [120, 66, 'x', 'BROWN', true]]) car(w, x, gy + 1, z, ax, col, wr);
  bus(w, r, 92, 59, gy, posts);
  // Barricade at the crossing: sandbags, crates and an overturned car (gaps to slip past).
  for (const [x, z] of [[58, 58], [59, 58], [60, 58], [69, 69], [70, 69], [71, 69], [58, 71], [71, 56]]) { w.put(x, gy + 1, z, B.SANDBAGS); if ((x + z) % 3 === 0) w.put(x, gy + 2, z, B.SANDBAGS); }
  for (const [x, z] of [[62, 66], [67, 61]]) { w.put(x, gy + 1, z, B.CRATE_STEEL); w.put(x, gy + 2, z, B.CRATE_STEEL); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spawns.push({ x: 64 + Math.cos(a) * 5 + 0.5, y: gy + 1, z: 64 + Math.sin(a) * 5 + 0.5, yaw: -a - Math.PI / 2 }); }
  posts.push({ x: 64.5, y: gy + 1, z: 64.5 });

  // ------------------------------------------------------------ storm-drain sheds (zombie rooms)
  for (const [x0, z0] of [[113, 42], [30, 113]]) {
    const x1 = x0 + 8, z1 = z0 + 7;
    fill(w, x0, gy, z0, x1, gy, z1, B.CONCRETE_GRAY);
    walls(w, x0, gy + 1, z0, x1, gy + 4, z1, B.CONCRETE_BLOCKS);
    clear(w, x0 + 1, gy + 1, z0 + 1, x1 - 1, gy + 3, z1 - 1);
    fill(w, x0, gy + 4, z0, x1, gy + 4, z1, B.SLAB_CONCRETE_GRAY);
    const mx = x0 + 4, mz = z0 + 3;
    for (const [ex, ez] of [[mx, z0], [mx, z1], [x0, mz], [x1, mz]]) { w.put(ex, gy + 1, ez, B.AIR); w.put(ex, gy + 2, ez, B.AIR); }
    w.put(x0 + 1, gy, z0 + 1, B.GRATE); w.put(x1 - 1, gy, z1 - 1, B.GRATE);
    w.put(x0 + 1, gy + 3, z1 - 1, B.COBWEB); w.put(mx, gy + 3, mz, B.LANTERN_HANG);
    w.put(x0 + 2, gy + 1, z0 + 1, B.PIPE_STEEL); w.put(x1 - 1, gy + 1, z0 + 1, B.DRUM_GREEN);
    zombieRooms.push({ x0: x0 + 1, z0: z0 + 1, x1: x1 - 1, z1: z1 - 1, y: gy + 1 });
  }
  // Rubble and weeds scattered on open ground.
  for (let k = 0; k < 120; k++) {
    const x = 2 + Math.floor(r() * (M - 4)), z = 2 + Math.floor(r() * (M - 4));
    if (w.get(x, gy + 1, z) !== B.AIR || !w.solidAt(x, gy, z)) continue;
    w.put(x, gy + 1, z, pick(r, [B.RUBBLE, B.TALL_GRASS, B.FERN, B.TALL_GRASS, B.DEAD_BUSH]));
  }

  void DIR; void ring; void ladder; void line; void bed;
  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'modern', pal: { tower: { wall: B.BRICKS, trim: B.DARK_BRICKS, roof: B.STAIRS_DARK_BRICK, roofTop: B.DARK_BRICKS, floor: B.PLANKS_DARK, window: B.WINDOW_MODERN, top: 'clock' } }, landmark: true, bridges: 3, stairs: 2, pieces: { watch: 3, lookout: 1, tank: 1, yard: 4, stalls: 2, plaza: 2, parking: 2 } }));
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}

// Ruin a box: punch holes in the upper walls, smash some windows, hang
// vines down the outside. Floor heights matter: holes stay above `y + fh`.
function damage(w, r, x0, z0, x1, z1, y, floors, fh) {
  const top = y + floors * fh;
  const cells = [];
  for (let x = x0 + 1; x < x1; x++) cells.push([x, z0, 0, -1], [x, z1, 0, 1]);
  for (let z = z0 + 1; z < z1; z++) cells.push([x0, z, -1, 0], [x1, z, 1, 0]);
  for (const [x, z, ox, oz] of cells) {
    for (let yy = y + fh + 1; yy < top; yy++) {
      const id = w.get(x, yy, z);
      if ((id === B.WINDOW_MODERN || id === B.PANE || id === B.WINDOW_WOOD) && r() < 0.35) w.put(x, yy, z, B.AIR);
    }
    if (r() < 0.035) {
      // A ragged hole two blocks across.
      const hy = y + fh + 2 + Math.floor(r() * Math.max(1, top - y - fh - 4));
      // (Never next to a ladder: climbing needs the wall behind it.)
      const nearLadder = (cx, cy, cz) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, c]) => BLOCKS[w.get(cx + a, cy, cz + c)].climbable);
      for (let k = 0; k < 2; k++) for (let h = 0; h < 2; h++) { const cx = x + (ox ? 0 : k), cz = z + (oz ? 0 : k); if (hy + h < top && !nearLadder(cx, hy + h, cz) && !nearLadder(cx, hy + h - 1, cz)) w.put(cx, hy + h, cz, B.AIR); }
    }
    if (r() < 0.05) {
      // Vines down the outside, ending above head height.
      const vx = x + ox, vz = z + oz;
      for (let yy = top; yy >= y + 4 + Math.floor(r() * 4); yy--) if (w.get(vx, yy, vz) === B.AIR) w.put(vx, yy, vz, B.VINE);
    }
  }
}

// Broken apartment block: kit.building with two flats per floor (living room
// and kitchen on one side, bedrooms on the other), then a collapsed corner
// (top floor and roof gone, rubble below), holes, broken glass and vines.
function ruinedBlock(w, r, o, posts) {
  const fh = 5;
  const { x0, z0, x1, z1, y, floors } = o;
  const xm = Math.floor((x0 + x1) / 2);
  const b = building(w, r, {
    x0, z0, x1, z1, y, floors, fh, wall: o.wall, trim: o.trim, floor: B.PARQUET, ceil: B.PLASTER,
    window: B.WINDOW_MODERN, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: o.trim, rail: B.IRON_FENCE, stairBase: B.STAIRS_STONE_TILE,
    doors: o.doors, webs: 0.35, lantern: false,
    furnish: (ww, room) => {
      partition(ww, room, 'z', xm, Math.floor((room.z0 + room.z1) / 2), fh - 1, B.PLASTER);
      const west = { ...room, x1: xm - 1 }, east = { ...room, x0: xm + 1 };
      furnishRoom(ww, west, ['sofa', 'kitchen', 'table', 'plant', 'books'], r, { wood: pick(r, ['OAK', 'WALNUT', 'DARK']) });
      furnishRoom(ww, east, ['bed', 'bed', 'cupboard', 'lamp', 'desk', 'sofa'], r, { wood: pick(r, ['OAK', 'CHERRY', 'ASHWOOD']) });
      // Moss and weeds creeping over the floor.
      for (let z = room.z0; z <= room.z1; z++) for (let x = room.x0; x <= room.x1; x++) {
        if (ww.get(x, room.y + 1, z) !== B.AIR || room.keep.has(`${x},${z}`)) continue;
        if (r() < 0.04) ww.put(x, room.y, z, B.MOSS);
        else if (r() < 0.02) ww.put(x, room.y + 1, z, B.RUBBLE);
      }
      ww.put(xm - 3, room.y + fh - 1, Math.floor((room.z0 + room.z1) / 2), B.CEILING_LIGHT);
    },
  });
  posts.push(...b.posts);
  for (const fl of b.floors) posts.push({ x: x0 + 3.5, y: fl.y + 1, z: z0 + 3.5 }, { x: x1 - 3.5, y: fl.y + 1, z: z0 + 3.5 });
  // Collapsed corner: the top floor and roof fall in, rubble below.
  const cw = 6;
  const cx0 = o.collapse.includes('w') ? x0 : x1 - cw, cz0 = o.collapse.includes('n') ? z0 : z1 - cw;
  const ty = y + (floors - 1) * fh;
  for (let x = cx0; x <= cx0 + cw; x++) for (let z = cz0; z <= cz0 + cw; z++) {
    const dd = Math.max(Math.abs(x - (o.collapse.includes('w') ? x0 : x1)), Math.abs(z - (o.collapse.includes('n') ? z0 : z1)));
    const cut = ty + 1 + Math.max(0, dd - 3);
    for (let yy = cut; yy <= b.roofY + 1; yy++) w.put(x, yy, z, B.AIR);
    if (w.get(x, ty + 1, z) === B.AIR && r() < 0.5) w.put(x, ty + 1, z, r() < 0.5 ? B.RUBBLE : B.CRACKED_BRICKS);
  }
  damage(w, r, x0, z0, x1, z1, y, floors, fh);
  return b;
}

// Ruined supermarket: glass front (partly smashed), checkouts, shelf aisles,
// cold cabinets along the back, a storeroom with the roof ladder and a
// caved-in hole in the roof with vines hanging through.
function supermarket(w, r, gy, posts) {
  const x0 = 78, z0 = 8, x1 = 118, z1 = 36;
  const b = building(w, r, {
    x0, z0, x1, z1, y: gy, floors: 1, fh: 6, wall: B.CBRICK_LIGHT_GRAY, trim: B.CONCRETE_RED, floor: B.MARBLE_TILES, ceil: B.CONCRETE_WHITE,
    window: B.WINDOW_MODERN, windowEvery: 4, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.CONCRETE_RED, rail: B.IRON_FENCE,
    doors: [[96, z1], [97, z1], [98, z1], [99, z1], [x1, 20], [98, z0], [x0, 24]], doorH: 3, lantern: false, webs: 0.2,
  });
  // Glass shopfront, a third of it smashed.
  for (let x = x0 + 2; x <= x1 - 2; x++) {
    if (x >= 95 && x <= 100) continue;
    for (let k = 1; k <= 3; k++) w.put(x, gy + k, z1, (x * 3 + k) % 7 < 2 && k < 3 ? B.AIR : B.GLASS);
  }
  for (let x = x0; x <= x1; x++) { w.put(x, gy + 5, z1 + 1, B.CONCRETE_RED); w.put(x, gy + 4, z1 + 1, B.AWNING_RED + FACE.s); }
  for (let x = 95; x <= 100; x++) w.put(x, gy + 4, z1 + 1, B.AIR);
  // Checkouts by the front.
  for (const cx of [84, 88, 92, 103, 107, 111]) {
    for (let z = 29; z <= 31; z++) w.put(cx, gy + 1, z, B.COUNTER + FACE.e);
    w.put(cx + 1, gy + 1, 30, B.STOOL_OAK);
  }
  // Aisles of shelving (2 high), some toppled; fruit crates at the ends.
  for (const sx of [82, 86, 90, 94, 102, 106, 110]) for (let z = 12; z <= 25; z++) {
    if (z === 18 || z === 19) continue;
    const knocked = r() < 0.08;
    w.put(sx, gy + 1, z, knocked ? B.RUBBLE : B.SHELF);
    if (!knocked) w.put(sx, gy + 2, z, r() < 0.15 ? B.AIR : B.SHELF);
    if (z === 12 || z === 25) w.put(sx, gy + 1, z, B.CRATE_FRUIT);
  }
  // Cold cabinets along the back wall.
  for (let x = x0 + 2; x <= 109; x++) if (x % 5 !== 0 && w.get(x, gy + 1, z0 + 1) === B.AIR) { w.put(x, gy + 1, z0 + 1, B.FRIDGE_STEEL + FACE.s); if (x % 2) w.put(x, gy + 2, z0 + 1, B.FRIDGE_STEEL + FACE.s); }
  // Storeroom (north-east corner) with the roof ladder.
  for (let k = 1; k <= 5; k++) { for (let z = z0 + 1; z <= z0 + 8; z++) if (z !== z0 + 2 || k > 2) w.put(111, gy + k, z, B.CBRICK_LIGHT_GRAY); for (let x = 111; x <= x1 - 1; x++) if (x !== 113 || k > 2) w.put(x, gy + k, z0 + 9, B.CBRICK_LIGHT_GRAY); }
  for (const [x, z] of [[112, z0 + 1], [113, z0 + 1], [112, z0 + 2], [115, z0 + 7], [116, z0 + 7], [112, z0 + 7]]) { w.put(x, gy + 1, z, pick(r, [B.CRATE_SUPPLY, B.CRATE, B.CRATE_STEEL])); if (r() < 0.5) w.put(x, gy + 2, z, B.CRATE_SMALL); }
  // Caved-in roof: a hole, rubble heaps under it, vines hanging through.
  for (let x = 95; x <= 100; x++) for (let z = 17; z <= 22; z++) {
    if ((x === 95 || x === 100) && (z === 17 || z === 22)) continue;
    w.put(x, gy + 6, z, B.AIR); w.put(x, gy + 7, z, B.AIR);
    if (w.get(x, gy + 1, z) === B.AIR && r() < 0.5) w.put(x, gy + 1, z, B.RUBBLE);
    if ((x === 95 || x === 100 || z === 17 || z === 22) && r() < 0.5) for (let k = 5; k >= 3; k--) if (w.get(x, gy + k, z) === B.AIR) w.put(x, gy + k, z, B.VINE);
  }
  ceilingLights(w, x0 + 3, z0 + 3, x1 - 3, z1 - 3, gy + 5, 6);
  posts.push(...b.posts, { x: 84.5, y: gy + 1, z: 15.5 }, { x: 108.5, y: gy + 1, z: 22.5 }, { x: 114.5, y: gy + 1, z: 12.5 }, { x: 88.5, y: gy + 1, z: 33.5 }, { x: 98.5, y: gy + 1, z: 10.5 });
}

// Roadside diner: a counter with stools, booths (sofa, table, sofa) along
// the windows, a kitchen behind the counter.
function diner(w, r, gy, posts) {
  const x0 = 6, z0 = 104, x1 = 24, z1 = 122;
  const b = building(w, r, {
    x0, z0, x1, z1, y: gy, floors: 1, fh: 5, wall: B.CONCRETE_WHITE, trim: B.CONCRETE_RED, floor: B.MOSAIC_WHITE, ceil: B.CONCRETE_WHITE,
    window: B.GLASS, windowEvery: 2, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.CONCRETE_RED, rail: B.IRON_FENCE, doors: [[x1, 112], [15, z0]], lantern: false,
  });
  for (let z = z0 + 2; z <= z1 - 3; z++) { w.put(x0 + 4, gy + 1, z, B.COUNTER + FACE.e); if (z % 2) w.put(x0 + 5, gy + 1, z, B.STOOL_CHERRY); }
  for (let z = z0 + 2; z <= z1 - 3; z += 3) { w.put(x0 + 1, gy + 1, z, B.OVEN + FACE.e); w.put(x0 + 1, gy + 1, z + 1, B.FRIDGE + FACE.e); w.put(x0 + 1, gy + 1, z + 2, B.COUNTER_SINK + FACE.e); }
  for (let z = z0 + 2; z <= z1 - 4; z += 4) {
    if (z >= 110 && z <= 113) continue;
    w.put(x1 - 1, gy + 1, z, B.SOFA_RED + FACE.s); w.put(x1 - 1, gy + 1, z + 1, B.TABLE_CHERRY); w.put(x1 - 1, gy + 1, z + 2, B.SOFA_RED + FACE.n);
    w.put(x1 - 2, gy + 1, z + 1, B.TABLE_CHERRY);
  }
  for (const [x, z] of [[14, 110], [14, 116], [18, 108]]) { w.put(x, gy + 1, z, B.TABLE_CHERRY); w.put(x + 1, gy + 1, z, B.CHAIR_CHERRY + FACE.w); w.put(x - 1, gy + 1, z, B.CHAIR_CHERRY + FACE.e); }
  w.put(x0 + 4, gy + 1, z1 - 2, B.AIR);   // gap behind the counter
  ceilingLights(w, x0 + 2, z0 + 2, x1 - 2, z1 - 2, gy + 4, 4);
  for (let x = x0; x <= x1; x++) w.put(x, gy + 6, z0, B.LAMP_RED);
  posts.push(...b.posts, { x: x0 + 2.5, y: gy + 1, z: z1 - 1.5 }, { x: 18.5, y: gy + 1, z: 118.5 });
  damage(w, r, x0, z0, x1, z1, gy, 1, 5);
}

// Overpass along z 99..106 from the avenue to the east edge. Its middle has
// collapsed into two ramps that meet on the ground; a ladder climbs the
// broken west end. A camp shelters underneath.
function overpass(w, r, gy, posts) {
  const zA = 99, zB = 106, dy = gy + 7, xw = 74;
  for (let x = xw; x <= 126; x++) for (let z = zA; z <= zB; z++) {
    if (x >= 89 && x <= 100) continue;
    w.put(x, dy, z, z === zA || z === zB ? B.CONCRETE_LIGHT_GRAY : (z === 102 || z === 103) && x % 4 < 2 ? B.CONCRETE_WHITE : B.ASPHALT);
    if ((z === zA || z === zB) && x % 5 !== 2) w.put(x, dy + 1, z, B.CONCRETE_LIGHT_GRAY);
  }
  // Pillars.
  for (let x = xw + 2; x <= 124; x += 10) for (const z of [zA + 1, zB - 1]) if (x < 87 || x > 102) for (let y = gy + 1; y < dy; y++) w.put(x, y, z, B.CONCRETE_GRAY);
  // The collapsed span: two stair ramps down to the ground, broken edges.
  flight(w, 94, gy + 1, zA + 1, 'w', 7, B.STAIRS_CONCRETE_GRAY, B.CONCRETE_GRAY, gy + 1, 5, 's');
  flight(w, 95, gy + 1, zA + 1, 'e', 7, B.STAIRS_CONCRETE_GRAY, B.CONCRETE_GRAY, gy + 1, 5, 's');
  for (let x = 88; x <= 101; x++) { w.put(x, gy + 1, zA, B.RUBBLE); w.put(x, gy + 1, zB, x % 3 ? B.RUBBLE : B.CONCRETE_BLOCKS); }
  for (const x of [88, 101]) for (const z of [zA, zB]) w.put(x, dy, z, B.CONCRETE_LIGHT_GRAY);
  // Broken west end: a ladder up the end pillar.
  for (let y = gy + 1; y < dy; y++) w.put(xw, y, 102, B.CONCRETE_GRAY);
  ladder(w, xw - 1, 102, gy + 1, dy, 'w');
  ladder(w, xw - 1, 103, gy + 1, dy, 'w');
  for (let y = gy + 1; y < dy; y++) w.put(xw, y, 103, B.CONCRETE_GRAY);
  // Deck wrecks.
  car(w, 80, dy + 1, 100, 'x', 'BLUE', true); car(w, 108, dy + 1, 103, 'x', 'WHITE', false); car(w, 117, dy + 1, 100, 'x', 'RED', true);
  posts.push({ x: 84.5, y: dy + 1, z: 104.5 }, { x: 113.5, y: dy + 1, z: 101.5 }, { x: 122.5, y: dy + 1, z: 104.5 });
  // Camp under the deck: tents, a fire drum, crates.
  for (const [tx, tz, col] of [[106, 100, B.FLUFF_GREEN], [114, 103, B.FLUFF_ORANGE]]) {
    for (let k = 0; k < 3; k++) { w.put(tx + k, gy + 1, tz, col); w.put(tx + k, gy + 1, tz + 2, col); w.put(tx + k, gy + 2, tz + 1, col); }
  }
  w.put(111, gy + 1, 104, B.DRUM_RED); w.put(111, gy + 2, 104, B.LANTERN);
  w.put(120, gy + 1, 100, B.CRATE); w.put(121, gy + 1, 100, B.BARREL); w.put(80, gy + 1, 104, B.SOFA_BROWN + FACE.n);
  posts.push({ x: 108.5, y: gy + 1, z: 104.5 }, { x: 82.5, y: gy + 1, z: 101.5 });
}

// Old hotel: a lobby (reception counter, sofas, plants) and two floors of
// guest rooms split by walls, each with a bed, a cupboard and a screen.
function hotel(w, r, gy, posts) {
  const x0 = 76, z0 = 110, x1 = 102, z1 = 124, fh = 5;
  const b = building(w, r, {
    x0, z0, x1, z1, y: gy, floors: 3, fh: 5, wall: B.SANDSTONE, trim: B.SMOOTH_SANDSTONE, floor: B.PARQUET, ceil: B.PLASTER,
    window: B.WINDOW_WOOD, roof: 'flat', roofMat: B.STONE_TILES, parapet: B.SMOOTH_SANDSTONE, rail: B.IRON_FENCE, stairBase: B.STAIRS_SANDSTONE,
    doors: [[89, z0], [90, z0], [x1, 116], [x0, 116]], lantern: false, webs: 0.4,
    furnish: (ww, room) => {
      if (room.y === gy) {
        for (let x = 86; x <= 93; x++) ww.put(x, gy + 1, z0 + 6, B.COUNTER + FACE.n);
        ww.put(85, gy + 1, z0 + 6, B.AIR); ww.put(94, gy + 1, z0 + 6, B.AIR);
        furnishRoom(ww, room, ['sofa', 'sofa', 'plant', 'plant', 'lamp', 'books'], r, { wood: 'WALNUT', sofa: B.SOFA_PURPLE });
        return;
      }
      for (const px of [84, 93]) partition(ww, room, 'z', px, room.z0 + 1, fh - 1, B.PLASTER);
      for (const [a, c] of [[room.x0, 83], [85, 92], [94, room.x1]]) furnishRoom(ww, { ...room, x0: a, x1: c }, ['bed', 'cupboard', 'tv', 'lamp', 'plant'], r, { wood: 'WALNUT' });
    },
  });
  posts.push(...b.posts);
  for (const fl of b.floors) posts.push({ x: 80.5, y: fl.y + 1, z: 113.5 }, { x: 98.5, y: fl.y + 1, z: 113.5 });
  damage(w, r, x0, z0, x1, z1, gy, 3, 5);
}

// A stalled city bus you can walk through: doors on the kerb side, rows of
// seats, smashed windows.
function bus(w, r, x0, z0, gy, posts) {
  const L = 10, x1 = x0 + L - 1, z1 = z0 + 3;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1;
    w.put(x, gy + 1, z, edge ? B.CONCRETE_YELLOW : B.AIR);
    w.put(x, gy + 2, z, edge ? ((x + z) % 4 === 0 ? B.AIR : B.GLASS_BLACK) : B.AIR);
    w.put(x, gy + 3, z, B.CONCRETE_YELLOW);
  }
  for (const x of [x0 + 2, x0 + 7]) { w.put(x, gy + 1, z0, B.AIR); w.put(x, gy + 2, z0, B.AIR); w.put(x, gy + 1, z1, B.AIR); w.put(x, gy + 2, z1, B.AIR); }
  for (const x of [x0 + 1, x0 + 4, x0 + 5, x1 - 1]) w.put(x, gy + 1, z0 + 1, B.BENCH_DARK + FACE.s);
  posts.push({ x: x0 + 4.5, y: gy + 1, z: z0 + 2.5 });
}
