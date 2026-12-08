// RIMEWATER HARBOUR: a fishing harbour locked in sea ice. A snowy shore on
// the west holds the harbour office, a crate warehouse, a fisher's house,
// a smokehouse and the cold store the first zombies break out of. Plank
// piers run out over the frozen bay past two fishing boats with
// wheelhouses. Out on the ice sit an ice-fishing village (cabins with
// stoves, bunks and fishing holes round a campfire square), a red
// icebreaker stuck fast (engine room, cargo hold, crew bunks, a mess and
// galley, cabins, a bridge and a crow's nest), a lighthouse on a rock
// island and a salt shed where the second zombie group waits. Pressure
// ridges, hummocks and open fishing holes break up the ice.
import { B, DIR, FACE, fill, clear, walls, ring, ladder, line, flight, lampPost, clutter, building, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';
import { furnishRoom, bunk, bed } from './rooms.js';
import { tree } from '../../game/worldgen.js';

export default { id: 'rimewater', name: 'Rimewater Harbour', sky: 'day', fog: [55, 180], build };

function build(w, r) {
  const M = w.sx - 1, gy = 6, ly = gy + 1;   // ice surface at gy, the shore one block higher
  const posts = [], spawns = [], zombieRooms = [];
  const used = [];                            // footprints kept clear of ice clutter
  const claim = (x0, z0, x1, z1) => used.push([x0, z0, x1, z1]);
  const freeAt = (x, z, pad = 1) => !used.some(([a, b, c, d]) => x >= a - pad && x <= c + pad && z >= b - pad && z <= d + pad);
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);

  // ------------------------------------------------------------ shore and sea ice
  const shoreX = (z) => 28 + Math.round(2 * Math.sin(z / 9));
  for (let z = 0; z <= M; z++) for (let x = 0; x <= M; x++) {
    if (x <= shoreX(z)) { w.put(x, gy, z, B.STONE); w.put(x, ly, z, (x * 3 + z * 7) % 13 === 0 ? B.GRAVEL : B.SNOW); }
    else { const k = (x * 7 + z * 13 + ((x * z) % 5)) % 10; w.put(x, gy, z, k < 2 ? B.PACKED_ICE : k < 3 ? B.SNOW : B.ICE); }
  }
  // Rocky shore edge: a broken line of cobbles where land meets ice.
  for (let z = 2; z <= M - 2; z++) if ((z * 5) % 7 < 3) w.put(shoreX(z) + 1, gy, z, B.MOSSY_COBBLE);

  // ------------------------------------------------------------ shore buildings
  // Harbour office: desks and files downstairs, the keeper's flat upstairs.
  {
    const b = building(w, r, {
      x0: 4, z0: 6, x1: 16, z1: 18, y: ly, floors: 2, fh: 5, wall: B.RED_BRICK, trim: B.POLISHED_DARK, floor: B.PARQUET, window: B.WINDOW_WOOD,
      roof: 'flat', roofMat: B.STONE_TILES, parapet: B.POLISHED_DARK, rail: B.IRON_FENCE, doors: [[16, 12], [10, 18]], lantern: true,
      furnish: (ww, room) => furnishRoom(ww, room, room.y === ly ? ['desk', 'desk', 'books', 'cupboard', 'plant', 'books', 'table'] : ['sofa', 'kitchen', 'bed', 'lamp', 'shelf'], r, { wood: 'DARK' }),
    });
    posts.push(...b.posts, { x: 7.5, y: ly + 1, z: 9.5 }, { x: 13.5, y: ly + 6, z: 9.5 });
    w.put(17, ly + 3, 11, B.PLAQUE_WOOD + FACE.e);
    claim(4, 6, 16, 18);
  }
  // Cold store (zombie room A): white concrete, frozen crates, two exits.
  {
    const x0 = 4, z0 = 28, x1 = 13, z1 = 36;
    fill(w, x0, ly, z0, x1, ly, z1, B.SMOOTH_STONE);
    walls(w, x0, ly + 1, z0, x1, ly + 4, z1, B.CONCRETE_WHITE);
    clear(w, x0 + 1, ly + 1, z0 + 1, x1 - 1, ly + 3, z1 - 1);
    fill(w, x0, ly + 4, z0, x1, ly + 4, z1, B.CONCRETE_LIGHT_GRAY);
    for (const [x, z] of [[x1, 32], [x1, 33], [8, z1], [9, z1]]) { w.put(x, ly + 1, z, B.AIR); w.put(x, ly + 2, z, B.AIR); }
    for (const [x, z] of [[x0 + 1, z0 + 1], [x0 + 2, z0 + 1], [x0 + 1, z0 + 2], [x1 - 1, z0 + 1]]) { w.put(x, ly + 1, z, B.PACKED_ICE); if ((x + z) % 2) w.put(x, ly + 2, z, B.CRATE_STEEL); }
    w.put(x0 + 1, ly + 1, z1 - 1, B.FRIDGE_STEEL + FACE.e); w.put(x0 + 1, ly + 2, z1 - 1, B.FRIDGE_STEEL + FACE.e);
    w.put(8, ly + 3, 32, B.LAMP_LIGHT_BLUE);
    w.put(x1 + 1, ly + 3, 31, B.PLAQUE_BRASS + FACE.e);
    zombieRooms.push({ x0: x0 + 1, z0: z0 + 1, x1: x1 - 1, z1: z1 - 1, y: ly + 1 });
    claim(x0, z0, x1, z1);
  }
  // Warehouse: corrugated shed, aisles of stacked crates and racks.
  {
    const x0 = 4, z0 = 46, x1 = 22, z1 = 62;
    const b = building(w, r, {
      x0, z0, x1, z1, y: ly, floors: 1, fh: 7, wall: B.CORRUGATED, trim: B.RUSTY_PLATE, floor: B.CONCRETE_GRAY, window: B.WINDOW_MODERN, windowEvery: 4,
      roof: 'flat', roofMat: B.STEEL_PLATE, parapet: B.RUSTY_PLATE, rail: B.IRON_FENCE, doors: [[x1, 52], [x1, 53], [x1, 54], [12, z0], [12, z1]], doorH: 3, lantern: true,
    });
    for (const ax of [7, 11, 15]) for (let z = z0 + 3; z <= z1 - 3; z++) {
      if (z === 54) continue;     // cross aisle
      for (const x of [ax, ax + 1]) {
        if (w.get(x, ly + 1, z) !== B.AIR || b.keep.has(`${x},${z}`)) continue;
        const h = 1 + Math.floor(r() * 3);
        for (let k = 1; k <= h; k++) w.put(x, ly + k, z, k === 1 && (z % 3 === 0) ? B.SHELF : pick(r, [B.CRATE, B.CRATE_SUPPLY, B.CRATE_DARK, B.CRATE_STEEL]));
      }
    }
    for (let x = 6; x <= 20; x += 2) w.put(x, ly + 6, 54, B.LANTERN_HANG);
    posts.push(...b.posts, { x: 10.5, y: ly + 1, z: 54.5 }, { x: 19.5, y: ly + 1, z: 49.5 }, { x: 6.5, y: ly + 1, z: 60.5 });
    claim(x0, z0, x1, z1);
  }
  // Fisher's house: living room and kitchen below, bedrooms and an attic above.
  {
    const b = building(w, r, {
      x0: 4, z0: 82, x1: 15, z1: 93, y: ly, floors: 2, fh: 5, wall: B.PINE_PLANKS, trim: B.PINE_LOG, floor: B.PLANKS_DARK, window: B.WINDOW_WOOD,
      roof: 'gable', roofMat: B.PLANKS_DARK, attic: true, doors: [[15, 87], [9, 82]], webs: 0.2,
      furnish: (ww, room) => furnishRoom(ww, room, room.y === ly ? ['sofa', 'kitchen', 'table', 'stove', 'books'] : ['bed', 'bed', 'cupboard', 'lamp', 'plant'], r, { wood: 'PINE', tv: B.TV_RETRO }),
    });
    posts.push(...b.posts, { x: 7.5, y: ly + 1, z: 90.5 }, { x: 12.5, y: ly + 6, z: 89.5 }, { x: 8.5, y: b.roofY + 1, z: 87.5 });
    claim(4, 82, 15, 93);
  }
  // Smokehouse and net store.
  {
    const b = building(w, r, {
      x0: 6, z0: 104, x1: 14, z1: 112, y: ly, floors: 1, fh: 5, wall: B.LOG_CABIN, trim: B.LOG_DARK, floor: B.PLANKS, window: B.WINDOW_WOOD,
      roof: 'gable', roofMat: B.ROOF, doors: [[14, 108], [10, 104]],
      furnish: (ww, room) => furnishRoom(ww, room, ['stove', 'crates', 'crates', 'bench', 'shelf', 'crates'], r, { wood: 'DARK' }),
    });
    posts.push(...b.posts, { x: 8.5, y: ly + 1, z: 110.5 });
    claim(6, 104, 14, 112);
  }
  // Pines and snowdrifts on the shore, lamps along the waterfront path.
  for (const [x, z] of [[20, 4], [24, 22], [19, 40], [24, 70], [20, 76], [22, 98], [3, 118], [18, 120], [24, 112], [2, 70], [3, 42]]) {
    if (freeAt(x, z, 2)) tree(w, x, ly + 1, z, r, { log: B.PINE_LOG, leaf: B.PINE_LEAF, h: 5 + Math.floor(r() * 3) });
  }
  for (let z = 10; z <= 118; z += 14) lampPost(w, 25, ly + 1, z, 'e');
  for (const [x, z] of [[18, 28], [20, 66], [17, 80], [21, 116]]) { w.put(x, ly + 1, z, B.SNOW); w.put(x + 1, ly + 1, z, B.SNOW); w.put(x, ly + 1, z + 1, B.SNOW); }

  // ------------------------------------------------------------ piers
  // Plank decks level with the shore, bollards with gaps, crates and lamps.
  for (const [zc, len] of [[16, 60], [46, 56], [72, 38], [100, 50]]) {
    const xs = shoreX(zc) - 1;
    for (let x = xs; x <= len; x++) for (let dz = -1; dz <= 1; dz++) {
      w.put(x, ly, zc + dz, (x + dz) % 5 === 0 ? B.PLANKS_DARK : B.WEATHERED_PLANKS);
      w.put(x, ly + 1, zc + dz, B.AIR);
    }
    for (let x = xs + 4; x <= len; x += 4) for (const dz of [-2, 2]) { w.put(x, gy, zc + dz, B.PINE_LOG); w.put(x, ly, zc + dz, B.PINE_LOG); }
    lampPost(w, len, ly + 1, zc - 1, 's', 3);
    clutter(w, r, len - 3, ly + 1, zc + 1, 2);
    w.put(len - 6, ly + 1, zc - 1, B.ROPE_COIL);
    posts.push({ x: len - 1.5, y: ly + 1, z: zc + 0.5 });
    claim(xs, zc - 2, len, zc + 2);
  }
  // Fishing boats frozen beside the piers, each with a wheelhouse.
  boat(w, r, 34, 20, B.CONCRETE_BLUE, posts, claim, gy);
  boat(w, r, 36, 36, B.CONCRETE_GREEN, posts, claim, gy);
  boat(w, r, 38, 104, B.CONCRETE_ORANGE, posts, claim, gy);

  // ------------------------------------------------------------ icebreaker
  icebreaker(w, r, 66, 112, 26, gy, posts, claim);

  // ------------------------------------------------------------ ice-fishing village
  const VX = 70, VZ = 86;
  {
    // Campfire square: packed snow, benches round a fire, a sled and racks.
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) if (dx * dx + dz * dz <= 36) w.put(VX + dx, gy, VZ + dz, (dx + dz) % 3 ? B.SNOW : B.PACKED_ICE);
    w.put(VX, gy, VZ, B.COBBLE); w.put(VX, gy + 1, VZ, B.FURNACE); w.put(VX, gy + 2, VZ, B.LANTERN);
    for (const [dx, dz, f] of [[-3, 0, 'e'], [3, 0, 'w'], [0, -3, 's'], [0, 3, 'n']]) w.put(VX + dx, gy + 1, VZ + dz, B.BENCH_PINE + FACE[f]);
    for (const [dx, dz] of [[-5, -3], [5, 3]]) { w.put(VX + dx, gy + 1, VZ + dz, B.FENCE_PINE); w.put(VX + dx, gy + 2, VZ + dz, B.FENCE_PINE); w.put(VX + dx, gy + 1, VZ + dz + 1, B.FENCE_PINE); w.put(VX + dx, gy + 2, VZ + dz + 1, B.FENCE_PINE); w.put(VX + dx, gy + 3, VZ + dz, B.SLAB_PINE); w.put(VX + dx, gy + 3, VZ + dz + 1, B.SLAB_PINE); }
    w.put(VX + 4, gy + 1, VZ - 4, B.SLAB_PINE); w.put(VX + 5, gy + 1, VZ - 4, B.SLAB_PINE);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spawns.push({ x: VX + Math.cos(a) * 4.6 + 0.5, y: gy + 1, z: VZ + Math.sin(a) * 4.6 + 0.5, yaw: -a - Math.PI / 2 }); }
    claim(VX - 6, VZ - 6, VX + 6, VZ + 6);
    // Cabins round the square, doors facing the fire.
    const cabins = [[-15, -13], [0, -16], [15, -13], [-18, 1], [18, 1], [-15, 15], [0, 17], [15, 15]];
    for (let i = 0; i < cabins.length; i++) {
      const cx = VX + cabins[i][0], cz = VZ + cabins[i][1];
      const x0 = cx - 3, x1 = cx + 2, z0 = cz - 3, z1 = cz + 3;
      const ax = -cabins[i][0], az = -cabins[i][1];
      const door = Math.abs(ax) > Math.abs(az) ? [ax > 0 ? x1 : x0, cz] : [cx, az > 0 ? z1 : z0];
      const back = Math.abs(ax) > Math.abs(az) ? [ax > 0 ? x0 : x1, cz] : [cx, az > 0 ? z0 : z1];
      const b = building(w, r, {
        x0, z0, x1, z1, y: gy, floors: 1, fh: 4, wall: i % 2 ? B.LOG_CABIN : B.PINE_PLANKS, trim: B.PINE_LOG, floor: B.PINE_PLANKS, window: B.WINDOW_WOOD,
        roof: 'gable', roofMat: pick(r, [B.PLANKS_DARK, B.ROOF, B.DARK_BRICKS]), doors: [door, ...(i % 3 === 0 ? [back] : [])], lantern: false,
        furnish: (ww, room) => {
          // Fishing hole in the floor (one block deep), then the fittings.
          const hx = Math.floor((room.x0 + room.x1) / 2), hz = Math.floor((room.z0 + room.z1) / 2);
          furnishRoom(ww, room, ['stove', 'bunk', 'crates', 'chair', 'shelf'], r, { wood: 'PINE' });
          if (ww.get(hx, gy + 1, hz) === B.AIR) { ww.put(hx, gy, hz, B.WATER); ww.put(hx, gy - 1, hz, B.GRAVEL); }
          ww.put(hx, gy + 3, hz, B.LANTERN_HANG);
        },
      });
      void b;
      posts.push({ x: cx + 0.5, y: gy + 1, z: cz + 1.5 });
      claim(x0, z0, x1, z1);
    }
  }

  // ------------------------------------------------------------ lighthouse island
  lighthouse(w, r, 112, 54, gy, posts, claim);

  // Salt shed on the far ice (zombie room B): planks, two exits, sacks.
  {
    const x0 = 108, z0 = 110, x1 = 117, z1 = 118;
    fill(w, x0, gy, z0, x1, gy, z1, B.PLANKS_DARK);
    walls(w, x0, gy + 1, z0, x1, gy + 4, z1, B.WEATHERED_PLANKS);
    for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) for (let k = 1; k <= 4; k++) w.put(cx, gy + k, cz, B.LOG_DARK);
    clear(w, x0 + 1, gy + 1, z0 + 1, x1 - 1, gy + 3, z1 - 1);
    fill(w, x0, gy + 4, z0, x1, gy + 4, z1, B.PLANKS_DARK);
    for (const [x, z] of [[x0, 113], [x0, 114], [112, z0], [113, z0]]) { w.put(x, gy + 1, z, B.AIR); w.put(x, gy + 2, z, B.AIR); }
    for (const [x, z] of [[x1 - 1, z1 - 1], [x1 - 2, z1 - 1], [x1 - 1, z1 - 2]]) { w.put(x, gy + 1, z, B.SANDBAGS); if (x === x1 - 1) w.put(x, gy + 2, z, B.SANDBAGS); }
    w.put(112, gy + 3, 114, B.LANTERN_HANG);
    zombieRooms.push({ x0: x0 + 1, z0: z0 + 1, x1: x1 - 1, z1: z1 - 1, y: gy + 1 });
    claim(x0, z0, x1, z1);
  }

  // ------------------------------------------------------------ ice clutter
  // Pressure ridges (2 high, gaps to slip through), hummocks and fishing holes.
  const open = (x, z) => x > shoreX(z) + 2 && x < M - 2 && z > 2 && z < M - 2 && freeAt(x, z, 2) && w.get(x, gy + 1, z) === B.AIR;
  for (const [x0, z0, x1, z1] of [[34, 58, 54, 62], [86, 46, 100, 60], [40, 118, 70, 120], [84, 72, 84, 100], [96, 96, 106, 86]]) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
    for (let i = 0; i <= n; i++) {
      if (i % 5 === 2) continue;
      const x = Math.round(x0 + (x1 - x0) * i / n), z = Math.round(z0 + (z1 - z0) * i / n);
      if (!open(x, z)) continue;
      w.put(x, gy + 1, z, B.PACKED_ICE); if (i % 3) w.put(x, gy + 2, z, B.ICE);
      posts.push(...(i === 4 ? [{ x: x + 1.5, y: gy + 1, z: z + 1.5 }] : []));
    }
  }
  for (let k = 0; k < 34; k++) {
    const x = 32 + Math.floor(r() * 92), z = 4 + Math.floor(r() * 120);
    if (!open(x, z)) continue;
    const rad = 1 + Math.floor(r() * 2);
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (dx * dx + dz * dz > rad * rad + 1 || !open(x + dx, z + dz)) continue;
      w.put(x + dx, gy + 1, z + dz, r() < 0.3 ? B.SNOW : B.PACKED_ICE);
    }
  }
  for (let k = 0; k < 14; k++) {
    const x = 34 + Math.floor(r() * 88), z = 4 + Math.floor(r() * 118);
    if (!open(x, z) || !open(x + 1, z)) continue;
    w.put(x, gy, z, B.WATER); w.put(x + 1, gy, z, B.WATER);
    w.put(x, gy - 1, z, B.GRAVEL); w.put(x + 1, gy - 1, z, B.GRAVEL);
    if (open(x, z - 1)) w.put(x, gy + 1, z - 1, B.BARREL);
  }

  void DIR; void ring; void line; void bunk; void bed; void flight; void ladder;
  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'snow', pal: { tower: { wall: B.WHITE_BRICKS, trim: B.CONCRETE_RED, roof: B.STAIRS_RED_BRICK, roofTop: B.RED_BRICK, floor: B.PINE_PLANKS, window: B.WINDOW_WOOD, top: 'lamp' } }, landmark: true, bridges: 3, stairs: 2, pieces: { stalls: 1, yard: 3, watch: 2, parking: 1, lookout: 1 } }));
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}

// A small fishing boat on the ice (bow toward +x): 1-high hull you can step
// onto, plank deck, a gunwale with gaps and a wheelhouse with a bench.
function boat(w, r, x0, z0, hull, posts, claim, gy) {
  const L = 13, W = 7, zc = z0 + 3, y = gy + 1;
  const hw = (i) => (i >= L - 3 ? Math.max(0, 3 - (i - (L - 4))) : 3);
  for (let i = 0; i < L; i++) for (let dz = -hw(i); dz <= hw(i); dz++) {
    const x = x0 + i, z = zc + dz, edge = Math.abs(dz) === hw(i) || i === 0;
    w.put(x, y, z, edge ? hull : B.WEATHERED_PLANKS);
    if (edge && (i + dz) % 3 !== 0 && i > 0) w.put(x, y + 1, z, B.FENCE_DARK);
  }
  // Wheelhouse at the stern: 5x5, door toward the bow, windows all round.
  const wx0 = x0 + 1, wx1 = x0 + 5, wz0 = zc - 2, wz1 = zc + 2;
  walls(w, wx0, y + 1, wz0, wx1, y + 3, wz1, B.WHITE_PLANKS);
  clear(w, wx0 + 1, y + 1, wz0 + 1, wx1 - 1, y + 3, wz1 - 1);
  fill(w, wx0, y + 4, wz0, wx1, y + 4, wz1, B.SLAB_DARK);
  for (const z of [wz0 + 1, wz0 + 2, wz0 + 3]) { w.put(wx0, y + 2, z, B.PANE); }
  for (const x of [wx0 + 1, wx0 + 3]) { w.put(x, y + 2, wz0, B.PANE); w.put(x, y + 2, wz1, B.PANE); }
  w.put(wx1, y + 1, zc, B.AIR); w.put(wx1, y + 2, zc, B.AIR);
  w.put(wx0 + 1, y + 1, wz0 + 1, B.BENCH_DARK + FACE.s); w.put(wx0 + 1, y + 1, wz1 - 1, B.CRATE_SMALL);
  w.put(wx1 - 1, y + 1, wz0 + 1, B.TABLE_DARK); w.put(wx0 + 2, y + 3, zc, B.LANTERN_HANG);
  // Deck gear: nets (barrels), crates, a mast with a lantern.
  clutter(w, r, x0 + 7, y + 1, zc - 2, 3);
  for (let k = 1; k <= 4; k++) w.put(x0 + 9, y + k, zc + 1, B.FENCE_DARK);
  w.put(x0 + 9, y + 5, zc + 1, B.LANTERN);
  posts.push({ x: wx0 + 2.5, y: y + 1, z: zc + 0.5 }, { x: x0 + 8.5, y: y + 1, z: zc + 1.5 });
  claim(x0, z0, x0 + L - 1, z0 + W - 1);
}

// The stuck icebreaker: red hull (stern at x0, bow at x1), steel deck,
// hold below (engine room, cargo hold, crew bunks), a 3-storey superstructure
// (mess and galley, cabins, bridge) with a funnel, and a crow's nest mast.
// Ways on: gangway stairs (south), a rope ladder (north), a crushed hull
// breach (north) and the stern door.
function icebreaker(w, r, x0, x1, zc, gy, posts, claim) {
  const hw = (x) => (x > x1 - 12 ? Math.max(1, Math.round(8 * (x1 - x) / 12)) : x < x0 + 2 ? 7 : 8);
  const inside = (x, z) => x >= x0 && x <= x1 && Math.abs(z - zc) <= hw(x);
  const dy = gy + 5;                       // deck block level
  for (let x = x0; x <= x1; x++) for (let z = zc - 8; z <= zc + 8; z++) {
    if (!inside(x, z)) continue;
    const edge = !inside(x + 1, z) || !inside(x - 1, z) || !inside(x, z + 1) || !inside(x, z - 1);
    w.put(x, gy, z, B.TREAD_PLATE);
    if (edge) {
      for (let y = gy + 1; y <= dy; y++) w.put(x, y, z, y <= gy + 2 ? B.CONCRETE_BLACK : y === dy - 1 ? B.CONCRETE_WHITE : B.CONCRETE_RED);
      w.put(x, dy + 1, z, B.IRON_FENCE);
    } else {
      for (let y = gy + 1; y < dy; y++) w.put(x, y, z, B.AIR);
      w.put(x, dy, z, B.STEEL_PLATE);
    }
  }
  // Hold bulkheads with doorways: engine room | cargo hold | crew quarters.
  for (const bx of [x0 + 16, x0 + 32]) for (let z = zc - 7; z <= zc + 7; z++) {
    if (!inside(bx, z) || Math.abs(z - zc) >= hw(bx)) continue;
    for (let y = gy + 1; y < dy; y++) w.put(bx, y, z, Math.abs(z - zc) <= 1 && y <= gy + 2 ? B.AIR : B.HULL_PLATE);
  }
  for (let x = x0 + 2; x < x1 - 2; x += 4) w.put(x, dy - 1, zc, B.CEILING_LIGHT);
  // Engine room: a big engine block with pipes, drums and tool racks.
  fill(w, x0 + 5, gy + 1, zc - 2, x0 + 10, gy + 2, zc + 2, B.HULL_PLATE);
  for (let x = x0 + 5; x <= x0 + 10; x += 2) w.put(x, gy + 3, zc, B.PIPE_VALVE);
  for (const z of [zc - 6, zc + 6]) for (let x = x0 + 3; x <= x0 + 13; x += 3) { w.put(x, gy + 1, z, pick(r, [B.DRUM_RED, B.DRUM_GRAY, B.DRUM_YELLOW])); w.put(x, gy + 3, z, B.PIPE_STEEL_H + FACE.e); }
  w.put(x0 + 14, gy + 2, zc - 7, B.TOOL_RACK + FACE.s);
  posts.push({ x: x0 + 12.5, y: gy + 1, z: zc + 3.5 }, { x: x0 + 3.5, y: gy + 1, z: zc + 0.5 });
  // Cargo hold: crate stacks to hide behind (the deck stairs come down here).
  const keepHold = (x, z) => (z >= zc + 4 && z <= zc + 6 && x >= x0 + 18 && x <= x0 + 25) || Math.abs(z - zc) <= 1 || (x >= x0 + 22 && x <= x0 + 27 && z <= zc - 5);
  for (let x = x0 + 18; x <= x0 + 30; x += 3) for (const z of [zc - 6, zc - 3, zc + 3, zc + 6]) {
    if (keepHold(x, z) || !inside(x, z)) continue;
    const h = 1 + Math.floor(r() * 3);
    for (let k = 1; k <= h; k++) { w.put(x, gy + k, z, pick(r, [B.CRATE, B.CRATE_STEEL, B.CRATE_SUPPLY])); if (r() < 0.5) w.put(x + 1, gy + k, z, B.CRATE_DARK); }
  }
  posts.push({ x: x0 + 20.5, y: gy + 1, z: zc - 1.5 }, { x: x0 + 29.5, y: gy + 1, z: zc + 4.5 });
  // Crew quarters in the bow: bunks along both hull walls, lockers.
  for (let x = x0 + 34; x <= x1 - 14; x += 3) {
    bunk(w, x, gy + 1, zc - hw(x) + 1, 'e', 'GRAY');
    bunk(w, x, gy + 1, zc + hw(x) - 1, 'e', 'BLUE');
  }
  w.put(x1 - 12, gy + 1, zc - 2, B.CUPBOARD_DARK + FACE.w); w.put(x1 - 12, gy + 1, zc + 2, B.CUPBOARD_DARK + FACE.w);
  w.put(x1 - 13, gy + 3, zc, B.LANTERN_HANG);
  posts.push({ x: x0 + 38.5, y: gy + 1, z: zc + 0.5 });
  // Crushed breach in the north hull: packed ice shoved in, rubble inside.
  for (let x = x0 + 23; x <= x0 + 25; x++) { w.put(x, gy + 1, zc - 8, B.AIR); w.put(x, gy + 2, zc - 8, B.AIR); if (x === x0 + 24) w.put(x, gy + 3, zc - 8, B.AIR); }
  for (const [x, z] of [[x0 + 22, zc - 9], [x0 + 26, zc - 9], [x0 + 22, zc - 10], [x0 + 26, zc - 10]]) { w.put(x, gy + 1, z, B.PACKED_ICE); if ((x + z) % 2) w.put(x, gy + 2, z, B.ICE); }
  w.put(x0 + 23, gy + 1, zc - 6, B.RUBBLE); w.put(x0 + 25, gy + 1, zc - 7, B.RUBBLE);
  // Stern door.
  for (let z = zc; z <= zc + 1; z++) { w.put(x0, gy + 1, z, B.AIR); w.put(x0, gy + 2, z, B.AIR); }
  // Deck hatch: stairs from the cargo hold up through the deck.
  flight(w, x0 + 19, gy + 1, zc + 5, 'e', 5, B.STAIRS_CONCRETE_GRAY, null);
  for (let x = x0 + 20; x <= x0 + 22; x++) { w.put(x, dy + 1, zc + 4, B.IRON_FENCE); w.put(x, dy + 1, zc + 6, B.IRON_FENCE); }
  // Gangway stairs up the south side, with the rail opened at the top.
  flight(w, x0 + 26, gy + 1, zc + 9, 'w', 5, B.STAIRS_CONCRETE_GRAY, B.CONCRETE_GRAY, gy + 1);
  for (const x of [x0 + 21, x0 + 22]) w.put(x, dy + 1, zc + 8, B.AIR);
  w.put(x0 + 21, dy + 1, zc + 9, B.AIR);
  w.put(x0 + 21, dy, zc + 9, B.CONCRETE_GRAY);
  // Rope ladder up the north side near the bow.
  ladder(w, x1 - 16, zc - 9, gy + 1, dy + 1, 'n');
  w.put(x1 - 16, dy + 1, zc - 8, B.AIR);
  // Superstructure: mess and galley, cabins, bridge; funnel on the roof.
  const sx0 = x0 + 2, sx1 = x0 + 14, sz0 = zc - 5, sz1 = zc + 5;
  const b = building(w, r, {
    x0: sx0, z0: sz0, x1: sx1, z1: sz1, y: dy, floors: 3, fh: 4, wall: B.CONCRETE_WHITE, trim: B.CONCRETE_RED, floor: B.STEEL_PLATE, ceil: B.CONCRETE_WHITE,
    window: B.WINDOW_MODERN, windowEvery: 2, roof: 'flat', roofMat: B.TREAD_PLATE, parapet: B.CONCRETE_RED, rail: B.IRON_FENCE, stairBase: B.STAIRS_CONCRETE_GRAY,
    doors: [[sx1, zc], [sx1, zc - 2], [sx0, zc - 1]], lantern: false,
    furnish: (ww, room) => {
      const f = Math.round((room.y - dy) / 4);
      const kinds = [['kitchen', 'table', 'bench', 'bench', 'fridge', 'shelf', 'cupboard'], ['bunk', 'bed', 'bunk', 'locker', 'lamp', 'locker'], ['desk', 'desk', 'desk', 'books', 'plant', 'tv', 'chair']][f];
      furnishRoom(ww, room, kinds, r, { wood: 'DARK' });
      ww.put(Math.floor((sx0 + sx1) / 2), room.y + 3, zc, B.CEILING_LIGHT);
    },
  });
  posts.push(...b.posts);
  for (const fl of b.floors) posts.push({ x: sx0 + 3.5, y: fl.y + 1, z: zc - 2.5 });
  for (let k = 1; k <= 4; k++) for (let x = sx0 + 3; x <= sx0 + 5; x++) for (let z = zc - 1; z <= zc + 1; z++) w.put(x, b.roofY + k, z, k === 4 ? B.CONCRETE_BLACK : B.CONCRETE_YELLOW);
  // Foredeck: steel crate stacks and coiled lines for cover.
  for (const [x, z, h] of [[x0 + 26, zc - 4, 2], [x0 + 27, zc - 4, 1], [x0 + 30, zc + 3, 2], [x0 + 34, zc - 2, 1], [x0 + 18, zc - 3, 1]]) for (let k = 1; k <= h; k++) w.put(x, dy + k, z, B.CRATE_STEEL);
  w.put(x0 + 31, dy + 1, zc - 5, B.ROPE_COIL); w.put(x0 + 17, dy + 1, zc + 6, B.ROPE_COIL);
  posts.push({ x: x0 + 28.5, y: dy + 1, z: zc + 0.5 }, { x: x0 + 36.5, y: dy + 1, z: zc + 4.5 });
  // Crow's nest mast near the bow.
  const mx = x1 - 8;
  for (let y = dy + 1; y <= dy + 12; y++) w.put(mx, y, zc, B.CONCRETE_GRAY);
  w.put(mx, dy + 13, zc, B.LAMP_RED);
  fill(w, mx - 2, dy + 9, zc - 2, mx + 2, dy + 9, zc + 2, B.TREAD_PLATE);
  w.put(mx, dy + 9, zc, B.CONCRETE_GRAY);
  ring(w, mx - 2, dy + 10, zc - 2, mx + 2, zc + 2, B.IRON_FENCE);
  ladder(w, mx - 1, zc, dy + 1, dy + 10, 'w');
  w.put(mx - 1, dy + 9, zc, B.LADDER + FACE.w);
  posts.push({ x: mx + 1.5, y: dy + 10, z: zc + 1.5 });
  claim(x0 - 1, zc - 10, x1 + 1, zc + 10);
}

// Lighthouse on a stepped rock island: white tower with red bands, three
// keeper's floors joined by a wall ladder, a lamp room and an outer gallery.
function lighthouse(w, r, cx, cz, gy, posts, claim) {
  for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
    const d = Math.hypot(dx, dz) + (((dx * 7 + dz * 3) & 3) * 0.3);
    if (d > 10) continue;
    const h = d < 6 ? 2 : 1;
    for (let k = 1; k <= h; k++) w.put(cx + dx, gy + k, cz + dz, k === h && (dx + dz) % 4 === 0 ? B.SNOW : (dx * dz) % 3 ? B.STONE : B.COBBLE);
  }
  const by = gy + 2, top = by + 20;
  const inT = (dx, dz) => dx * dx + dz * dz <= 12;
  for (let y = by; y <= top; y++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (!inT(dx, dz)) continue;
    const edge = !inT(dx + 1, dz) || !inT(dx - 1, dz) || !inT(dx, dz + 1) || !inT(dx, dz - 1);
    const floor = y === by || ((y - by) % 6 === 0 && y < top - 2);
    w.put(cx + dx, y, cz + dz, edge ? ((Math.floor((y - by) / 4) % 2) ? B.CONCRETE_RED : B.WHITE_BRICKS) : floor ? B.PLANKS_DARK : B.AIR);
  }
  // Ladder up the east inner wall through hatches in every floor.
  ladder(w, cx + 2, cz, by + 1, top, 'w');
  // Door (west), small windows, keeper's rooms.
  w.put(cx - 3, by + 1, cz, B.AIR); w.put(cx - 3, by + 2, cz, B.AIR);
  for (let y = by + 3; y < top; y += 6) { w.put(cx, y, cz - 3, B.PANE); w.put(cx, y, cz + 3, B.PANE); w.put(cx - 3, y + 1, cz, B.PANE); }
  w.put(cx - 2, by + 1, cz - 1, B.FURNACE); w.put(cx, by + 1, cz + 2, B.TABLE_DARK); w.put(cx - 1, by + 1, cz + 2, B.CHAIR_DARK + FACE.e);
  bed(w, cx - 2, by + 7, cz - 1, 's', 'RED'); w.put(cx, by + 7, cz - 2, B.BOOKSHELF); w.put(cx + 1, by + 7, cz + 2, B.CUPBOARD_DARK + FACE.n);
  w.put(cx - 2, by + 13, cz + 1, B.BARREL); w.put(cx - 1, by + 13, cz + 2, B.CRATE); w.put(cx, by + 13, cz - 2, B.ROPE_COIL);
  for (let y = by + 5; y < top; y += 6) w.put(cx - 1, y, cz, B.LANTERN_HANG);
  // Gallery: a wider deck with a railing, the glass lamp room on top.
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > 26) continue;
    w.put(cx + dx, top, cz + dz, B.POLISHED_DARK);
    if (d2 > 17) w.put(cx + dx, top + 1, cz + dz, B.IRON_FENCE);
  }
  w.put(cx + 2, top, cz, B.LADDER + FACE.w);
  for (let y = top + 1; y <= top + 3; y++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const ring2 = Math.max(Math.abs(dx), Math.abs(dz)) === 2;
    if (ring2 && !(Math.abs(dx) === 2 && Math.abs(dz) === 2)) w.put(cx + dx, y, cz + dz, B.GLASS);
  }
  for (let y = top + 1; y <= top + 2; y++) w.put(cx - 2, y, cz, B.AIR);
  w.put(cx + 2, top + 1, cz, B.AIR); w.put(cx + 2, top + 2, cz, B.AIR);
  w.put(cx, top + 1, cz, B.POLISHED_DARK); w.put(cx, top + 2, cz, B.SEA_LAMP);
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dz) <= 3) w.put(cx + dx, top + 4, cz + dz, B.SLAB_DARK);
  w.put(cx, top + 5, cz, B.LAMP_RED);
  posts.push({ x: cx - 3.5, y: top + 1, z: cz + 2.5 }, { x: cx - 1.5, y: by + 7, z: cz + 1.5 }, { x: cx - 0.5, y: by + 1, z: cz - 1.5 }, { x: cx + 0.5, y: by + 13, z: cz - 0.5 });
  posts.push({ x: cx - 8.5, y: gy + 2, z: cz + 3.5 });
  claim(cx - 10, cz - 10, cx + 10, cz + 10);
}
