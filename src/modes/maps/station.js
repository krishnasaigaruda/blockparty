// LINDEN STREET STATION: an underground metro stop under a small street.
// Platform hall (deep level): a north side platform, an island platform and
// a south side platform between two tracks. A three-car train stands at the
// north track and a two-car train half inside the east tunnel; both have
// doors on each side, bench seats, gangways and lights, and you can walk
// the whole train. The tracks run into dark tunnels at both ends, where the
// zombies wait in two maintenance depots. Maintenance corridors behind the
// side platforms join the tunnels, the platforms, two utility rooms and
// manhole ladders up to the street.
// Concourse (middle level): turnstile lines split a paid area at each end
// (platform stairs, benches, a staff room, a police post) from the ticket
// hall in the middle (ticket office with counters, a kiosk shop, ticket
// machines, two stairways to the street).
// Street (top): a road between a cafe, a corner shop and an office on the
// north side and flats and a small park on the south, with glass entrance
// canopies over the station stairs.
import { B, FACE, fill, clear, walls, ring, ladder, line, flight, building, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';
import { furnishRoom, partition, car, ceilingLights } from './rooms.js';
import { street } from './city.js';
import { tree } from '../../game/worldgen.js';

export default { id: 'station', name: 'Linden Street Station', sky: 'night', fog: [45, 160], build };

const TY = 7, PY = 8, HC = 15, CY = 16, CC = 22;   // track floor, platform floor, hall ceiling, concourse floor and ceiling

function build(w, r) {
  const M = w.sx - 1, gy = 23;
  const posts = [], spawns = [], zombieRooms = [];
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy, M, B.STONE);
  // Street surface first (shafts and stairways are cut through it later).
  for (let z = 0; z <= M; z++) for (let x = 0; x <= M; x++) w.put(x, gy, z, (x + z) % 2 ? B.PAVEMENT : B.STONE_TILES);
  street(w, gy, 'x', 56, 0, M);

  // ------------------------------------------------------------ platform hall
  const HX0 = 12, HX1 = 115, HZ0 = 40, HZ1 = 88;
  for (let y = PY; y <= HC; y++) for (let z = HZ0; z <= HZ1; z++) for (let x = HX0; x <= HX1; x++) {
    const wall = x === HX0 || x === HX1 || z === HZ0 || z === HZ1;
    if (y === HC) w.put(x, y, z, B.CONCRETE_WHITE);
    else if (wall) w.put(x, y, z, y === 10 || y === 11 ? B.BLUE_TILES : y === PY ? B.POLISHED_DARK : B.CBRICK_WHITE);
    else w.put(x, y, z, y === PY ? ((x + z) % 2 ? B.STONE_TILES : B.POLISHED) : B.AIR);
  }
  // Track troughs (one block down) with rails and sleepers; tunnels at both ends.
  const TRACKS = [[50, 56], [72, 78]];
  for (const [z0, z1] of TRACKS) {
    for (let x = 3; x <= M - 3; x++) for (let z = z0; z <= z1; z++) {
      w.put(x, TY, z, z === z0 + 1 || z === z1 - 1 ? B.STEEL_PLATE : (x % 2 === 0 && z > z0 + 1 && z < z1 - 1) ? B.PLANKS_DARK : B.GRAVEL);
      for (let y = PY; y <= 12; y++) w.put(x, y, z, B.AIR);
      if (x < HX0 || x > HX1) { w.put(x, 13, z, B.CONCRETE_GRAY); w.put(x, PY - 1, z0 - 1, B.CONCRETE_GRAY); }
    }
    // Tunnel walls and lamps.
    for (const [a, b] of [[3, HX0], [HX1, M - 3]]) for (let x = a; x <= b; x++) for (let y = PY; y <= 12; y++) {
      for (const z of [z0 - 1, z1 + 1]) if (x !== HX0 && x !== HX1) w.put(x, y, z, x % 8 === 0 && y === 10 ? B.LAMP_YELLOW : B.CONCRETE_GRAY);
    }
    for (const x of [2, M - 2]) for (let y = TY; y <= 13; y++) for (let z = z0 - 1; z <= z1 + 1; z++) w.put(x, y, z, B.CONCRETE_GRAY);
    // Platform edges: yellow safety strip.
    for (let x = HX0 + 1; x < HX1; x++) { w.put(x, PY, z0 - 1, B.CONCRETE_YELLOW); w.put(x, PY, z1 + 1, B.CONCRETE_YELLOW); }
  }
  ceilingLights(w, HX0 + 3, HZ0 + 3, HX1 - 3, HZ1 - 3, HC - 1, 6);
  // Station name boards and clocks on the long walls.
  for (let x = HX0 + 6; x < HX1 - 4; x += 14) for (const [z, f] of [[HZ0 + 1, 's'], [HZ1 - 1, 'n']]) {
    for (let k = 0; k < 4; k++) w.put(x + k, 12, z === HZ0 + 1 ? HZ0 : HZ1, B.LAMP_BLUE);
    w.put(x + 6, 12, z, B.WALL_CLOCK + FACE[f]);
  }
  // Island platform: pillars, benches facing the tracks, bins, vending machines.
  for (let x = HX0 + 5; x < HX1 - 2; x += 8) {
    for (const z of [60, 68]) for (let y = PY + 1; y < HC; y++) w.put(x, y, z, y === PY + 1 ? B.POLISHED_DARK : B.CONCRETE_WHITE);
    w.put(x, PY + 3, 60, B.CONCRETE_BLUE); w.put(x, PY + 3, 68, B.CONCRETE_BLUE);
    if (x < 30 || x > 100 || (x > 48 && x < 80)) {
      w.put(x + 3, PY + 1, 59, B.METAL_BENCH + FACE.n); w.put(x + 4, PY + 1, 59, B.METAL_BENCH + FACE.n);
      w.put(x + 3, PY + 1, 69, B.METAL_BENCH + FACE.s); w.put(x + 4, PY + 1, 69, B.METAL_BENCH + FACE.s);
    }
    w.put(x + 1, PY + 1, 64, B.TRASH_CAN);
  }
  for (const [x, z, f] of [[60, 62, 'n'], [61, 62, 'n'], [66, 66, 's'], [67, 66, 's']]) w.put(x, PY + 1, z, (x % 2 ? B.FRIDGE_STEEL : B.GAME_CABINET) + FACE[f]);
  // Side platforms: benches and bins against the back wall.
  for (let x = HX0 + 4; x < HX1 - 3; x += 9) {
    w.put(x, PY + 1, HZ0 + 1, B.METAL_BENCH + FACE.s); w.put(x + 1, PY + 1, HZ0 + 1, B.METAL_BENCH + FACE.s);
    w.put(x, PY + 1, HZ1 - 1, B.METAL_BENCH + FACE.n); w.put(x + 1, PY + 1, HZ1 - 1, B.METAL_BENCH + FACE.n);
    w.put(x + 3, PY + 1, HZ0 + 1, B.TRASH_CAN); w.put(x + 3, PY + 1, HZ1 - 1, B.TRASH_CAN);
  }
  posts.push({ x: 20.5, y: PY + 1, z: 64.5 }, { x: 108.5, y: PY + 1, z: 64.5 }, { x: 46.5, y: PY + 1, z: 44.5 }, { x: 82.5, y: PY + 1, z: 84.5 }, { x: 16.5, y: PY + 1, z: 85.5 }, { x: 111.5, y: PY + 1, z: 43.5 });

  // ------------------------------------------------------------ trains
  train(w, 20, 53, 3, false, posts);
  train(w, 84, 75, 2, true, posts);

  // ------------------------------------------------------------ maintenance depots (zombie rooms)
  // Behind each end of the island platform, between the two tunnels.
  for (const [x0, x1, hall] of [[2, HX0, HX0], [HX1, M - 2, HX1]]) {
    for (let y = TY; y <= 12; y++) for (let z = 57; z <= 71; z++) for (let x = x0; x <= x1; x++) {
      const wall = x === x0 || x === x1 || z === 57 || z === 71 || y === 12;
      w.put(x, y, z, y === TY ? B.TREAD_PLATE : wall ? B.CONCRETE_GRAY : B.AIR);
    }
    const mx = x0 === 2 ? 6 : M - 7;
    // Doors into both tunnels and onto the island platform.
    for (const z of [57, 71]) for (const x of [mx, mx + 1]) for (let y = PY; y <= PY + 1; y++) w.put(x, y, z, B.AIR);
    for (let z = 63; z <= 65; z++) { w.put(hall, PY, z, B.POLISHED_DARK); w.put(hall, PY + 1, z, B.AIR); w.put(hall, PY + 2, z, B.AIR); }
    for (const [x, z] of [[x0 + 1, 58], [x0 + 2, 58], [x1 - 1, 70], [x1 - 1, 69]]) { w.put(x, PY, z, pick(r, [B.DRUM_YELLOW, B.CRATE_STEEL, B.DRUM_GRAY])); }
    w.put(mx, 11, 64, B.LAMP_RED); w.put(x0 + 1, 11, 70, B.COBWEB); w.put(x1 - 1, 11, 58, B.COBWEB);
    zombieRooms.push({ x0: x0 + 1, z0: 58, x1: x1 - 1, z1: 70, y: PY });
  }

  // ------------------------------------------------------------ maintenance corridors
  // North (z 36..38) and south (z 90..92), floor at platform level.
  for (const [c0, c1, plat, tz, tw] of [[36, 38, HZ0, 49, -1], [90, 92, HZ1, 79, 1]]) {
    for (let y = PY; y <= 12; y++) for (let z = c0 - 1; z <= c1 + 1; z++) for (let x = 4; x <= M - 4; x++) {
      const wall = z === c0 - 1 || z === c1 + 1 || x === 4 || x === M - 4 || y === 12;
      w.put(x, y, z, y === PY ? B.CONCRETE_GRAY : wall ? B.CONCRETE_BLOCKS : B.AIR);
    }
    for (let x = 8; x < M - 6; x += 7) { w.put(x, 11, c0, B.LAMP_YELLOW); w.put(x + 3, PY + 1, c1, pick(r, [B.PIPE_STEEL, B.DRUM_GRAY, B.CRATE_STEEL])); w.put(x + 2, 11, c1, B.PIPE_STEEL_H + FACE.e); }
    // Doors onto the side platform.
    const [da, db] = tw < 0 ? [c1 + 1, plat] : [plat, c0 - 1];
    for (const x of [24, 25, 103, 104]) for (let z = da; z <= db; z++) { w.put(x, PY, z, B.CONCRETE_GRAY); w.put(x, PY + 1, z, B.AIR); w.put(x, PY + 2, z, B.AIR); }
    // Connectors down to the tunnel at each end (the tunnel floor is a step lower).
    for (const cx of [5, M - 7]) for (let x = cx; x <= cx + 2; x++) {
      const za = tw < 0 ? c1 + 1 : tz, zb = tw < 0 ? tz : c0 - 1;
      for (let z = za; z <= zb; z++) { w.put(x, PY, z, B.CONCRETE_GRAY); w.put(x, PY + 1, z, B.AIR); w.put(x, PY + 2, z, B.AIR); w.put(x, PY + 3, z, B.CONCRETE_BLOCKS); }
    }
    posts.push({ x: 40.5, y: PY + 1, z: c0 + 1.5 }, { x: 96.5, y: PY + 1, z: c0 + 1.5 });
  }
  // Utility rooms off each corridor, with manhole ladders up to the street.
  for (const [z0, z1, door, shaft] of [[29, 34, 35, 29], [94, 98, 93, 98]]) {
    for (let y = PY; y <= 12; y++) for (let z = z0 - 1; z <= z1 + 1; z++) for (let x = 58; x <= 70; x++) {
      const wall = x === 58 || x === 70 || z === z0 - 1 || z === z1 + 1 || y === 12;
      w.put(x, y, z, y === PY ? B.TREAD_PLATE : wall ? B.CONCRETE_BLOCKS : B.AIR);
    }
    w.put(64, PY + 1, door, B.AIR); w.put(64, PY + 2, door, B.AIR); w.put(65, PY + 1, door, B.AIR); w.put(65, PY + 2, door, B.AIR);
    // Generator, pipes, tool racks, a workbench and lockers.
    fill(w, 66, PY + 1, z0, 69, PY + 2, z0 + 1, B.HULL_PLATE);
    w.put(67, PY + 3, z0, B.PIPE_VALVE); w.put(68, PY + 3, z0 + 1, B.PIPE_STEEL);
    w.put(69, PY + 1, z1, B.CUPBOARD_DARK + FACE.w); w.put(69, PY + 2, z1, B.CUPBOARD_DARK + FACE.w);
    w.put(62, PY + 1, z1 === 34 ? z0 : z1, B.TABLE_DARK); w.put(63, PY + 1, z1 === 34 ? z0 : z1, B.TOOL_RACK + FACE.w);
    w.put(64, 11, (z0 + z1) >> 1, B.LANTERN_HANG);
    // Shaft through the rock: ladder from the room floor to just above the street.
    for (let y = 12; y <= gy; y++) w.put(59, y, shaft, B.AIR);
    ladder(w, 59, shaft, PY + 1, gy + 1, 'e');
    for (let y = PY + 1; y <= gy + 1; y++) if (!w.solidAt(58, y, shaft)) w.put(58, y, shaft, B.CONCRETE_BLOCKS);
    posts.push({ x: 61.5, y: PY + 1, z: (z0 + z1) / 2 + 0.5 });
  }

  // ------------------------------------------------------------ concourse
  const CX0 = 27, CX1 = 101;
  for (let y = CY; y <= CC; y++) for (let z = HZ0; z <= HZ1; z++) for (let x = CX0; x <= CX1; x++) {
    const wall = x === CX0 || x === CX1 || z === HZ0 || z === HZ1;
    if (y === CC) w.put(x, y, z, B.CONCRETE_WHITE);
    else if (y === CY) w.put(x, y, z, wall ? B.POLISHED_DARK : (x % 6 === 0 || z % 6 === 0) ? B.POLISHED : B.MARBLE_TILES);
    else w.put(x, y, z, wall ? (y === CY + 3 ? B.CBRICK_GREEN : B.CBRICK_WHITE) : B.AIR);
  }
  ceilingLights(w, CX0 + 3, HZ0 + 3, CX1 - 3, HZ1 - 3, CC - 1, 5);
  // Platform stairs: concourse <-> island (both ends) and each side platform.
  const downStair = (x, z, dir) => {
    flight(w, x, PY + 1, z, dir, 8, B.STAIRS_STONE_TILE, null, PY + 1, 3, 's');
    const s = dir === 'e' ? 1 : -1;
    // Railings round the opening in the concourse floor (not across the top step).
    for (let k = 3; k <= 6; k++) { w.put(x + s * k, CY + 1, z - 1, B.GLASS_RAILING); w.put(x + s * k, CY + 1, z + 3, B.GLASS_RAILING); }
    for (let dz = 0; dz < 3; dz++) w.put(x + s * 3, CY + 1, z + dz, B.GLASS_RAILING);
  };
  downStair(34, 63, 'e'); downStair(94, 63, 'w'); downStair(34, 43, 'e'); downStair(94, 83, 'w');
  // Staff ladder from the staff room down to the south platform.
  ladder(w, 29, 87, PY + 1, CY, 'n');
  // Turnstile lines: gate cabinets with one-wide gaps.
  for (const tx of [50, 78]) for (let z = HZ0 + 1; z < HZ1; z++) {
    if (z % 3 === 0) continue;
    w.put(tx, CY + 1, z, z % 3 === 1 ? B.COUNTER + FACE.e : B.GLASS_RAILING);
  }
  // Ticket office (north side of the hall): counters with glass, desks, a safe.
  {
    const x0 = 56, x1 = 72, z1 = 49;
    for (let x = x0; x <= x1; x++) for (let y = CY + 1; y < CC; y++) w.put(x, y, z1, y === CY + 1 ? (x === x0 || x === x1 ? B.CBRICK_WHITE : B.COUNTER + FACE.s) : y <= CY + 3 && x > x0 && x < x1 ? B.GLASS : B.CBRICK_WHITE);
    for (const x of [x0, x1]) for (let z = HZ0 + 1; z < z1; z++) for (let y = CY + 1; y < CC; y++) w.put(x, y, z, B.CBRICK_WHITE);
    w.put(x1, CY + 1, 45, B.AIR); w.put(x1, CY + 2, 45, B.AIR);
    const room = { x0: x0 + 1, z0: HZ0 + 1, x1: x1 - 1, z1: z1 - 2, y: CY };
    furnishRoom(w, room, ['desk', 'desk', 'locker', 'locker', 'sofa', 'fridge', 'plant'], r, { wood: 'DARK' });
    for (let x = x0 + 2; x < x1; x += 3) w.put(x, CY + 1, z1 - 1, B.CHAIR_DARK + FACE.s);
    w.put(x0 + 1, CY + 1, HZ0 + 1, B.CRATE_STEEL);
    posts.push({ x: 64.5, y: CY + 1, z: 44.5 });
  }
  // Kiosk shop (south side of the hall): counter, shelves, cold cabinets.
  {
    const x0 = 56, x1 = 72, z0 = 79;
    for (let x = x0; x <= x1; x++) for (let y = CY + 1; y < CC; y++) w.put(x, y, z0, y === CY + 1 ? (x === x0 || x === x1 ? B.CBRICK_WHITE : B.COUNTER + FACE.n) : y <= CY + 3 && x > x0 && x < x1 ? B.GLASS : B.CBRICK_WHITE);
    for (const x of [x0, x1]) for (let z = z0 + 1; z < HZ1; z++) for (let y = CY + 1; y < CC; y++) w.put(x, y, z, B.CBRICK_WHITE);
    w.put(x0, CY + 1, 83, B.AIR); w.put(x0, CY + 2, 83, B.AIR);
    for (let x = x0 + 2; x < x1 - 1; x++) { w.put(x, CY + 1, HZ1 - 1, x % 3 ? B.SHELF : B.FRIDGE_STEEL + FACE.n); w.put(x, CY + 2, HZ1 - 1, B.SHELF); }
    for (let x = x0 + 3; x < x1 - 2; x += 4) w.put(x, CY + 1, z0 + 1, B.STOOL_OAK);
    w.put(x1 - 1, CY + 1, z0 + 3, B.CRATE_FRUIT); w.put(x1 - 1, CY + 1, z0 + 4, B.CRATE_FRUIT);
    posts.push({ x: 64.5, y: CY + 1, z: 84.5 });
  }
  // Ticket machines by the turnstiles, benches and bins in the hall.
  for (const z of [56, 58, 70, 72]) { w.put(52, CY + 1, z, B.GAME_CABINET + FACE.e); w.put(76, CY + 1, z, B.GAME_CABINET + FACE.w); }
  // Staff room (west paid area, south corner): lockers, sofa, table, kitchen.
  {
    const room = { x0: CX0 + 1, z0: 77, x1: 39, z1: HZ1 - 1, y: CY };
    for (let y = CY + 1; y < CC; y++) { for (let x = CX0 + 1; x <= 40; x++) w.put(x, y, 76, B.CBRICK_WHITE); for (let z = 77; z < HZ1; z++) w.put(40, y, z, B.CBRICK_WHITE); }
    w.put(40, CY + 1, 81, B.AIR); w.put(40, CY + 2, 81, B.AIR);
    furnishRoom(w, room, ['sofa', 'locker', 'locker', 'kitchen', 'table', 'plant'], r, { wood: 'OAK' });
    posts.push({ x: 35.5, y: CY + 1, z: 81.5 });
  }
  // Police post (east paid area, north corner): desk, lockers, a bench.
  {
    const room = { x0: 90, z0: HZ0 + 1, x1: CX1 - 1, z1: 50, y: CY };
    for (let y = CY + 1; y < CC; y++) { for (let x = 89; x < CX1; x++) w.put(x, y, 51, B.CBRICK_WHITE); for (let z = HZ0 + 1; z <= 51; z++) w.put(89, y, z, B.CBRICK_WHITE); }
    w.put(89, CY + 1, 46, B.AIR); w.put(89, CY + 2, 46, B.AIR);
    furnishRoom(w, room, ['desk', 'locker', 'locker', 'bench', 'books', 'fridge'], r, { wood: 'DARK' });
    posts.push({ x: 95.5, y: CY + 1, z: 46.5 });
  }
  for (const [x, z, f] of [[30, 50, 'e'], [30, 56, 'e'], [98, 70, 'w'], [98, 76, 'w'], [44, 72, 'n'], [84, 56, 's']]) { w.put(x, CY + 1, z, B.METAL_BENCH + FACE[f]); w.put(x + (f === 'n' || f === 's' ? 1 : 0), CY + 1, z + (f === 'e' || f === 'w' ? 1 : 0), B.METAL_BENCH + FACE[f]); }
  for (const [x, z] of [[46, 58], [82, 70], [53, 64], [75, 64]]) w.put(x, CY + 1, z, B.TRASH_CAN);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spawns.push({ x: 64 + Math.cos(a) * 5 + 0.5, y: CY + 1, z: 64 + Math.sin(a) * 5 + 0.5, yaw: -a - Math.PI / 2 }); }
  posts.push({ x: 44.5, y: CY + 1, z: 52.5 }, { x: 86.5, y: CY + 1, z: 76.5 }, { x: 31.5, y: CY + 1, z: 70.5 }, { x: 97.5, y: CY + 1, z: 58.5 });

  // ------------------------------------------------------------ street level
  // Stairways down to the concourse, with glass canopies at the top.
  for (const [x, z, dir] of [[56, 52, 'e'], [72, 74, 'w']]) {
    flight(w, x, CY + 1, z, dir, 7, B.STAIRS_STONE_TILE, B.CONCRETE_WHITE, CY + 1, 3, 's');
    const s = dir === 'e' ? 1 : -1, top = x + s * 6;
    for (let k = 2; k <= 5; k++) { w.put(x + s * k, gy + 1, z - 1, B.GLASS_RAILING); w.put(x + s * k, gy + 1, z + 3, B.GLASS_RAILING); }
    for (let dz = 0; dz < 3; dz++) w.put(x + s * 2, gy + 1, z + dz, B.GLASS_RAILING);
    for (const px of [x + s, top + s]) for (const pz of [z - 1, z + 3]) for (let y = gy + 1; y <= gy + 3; y++) w.put(px, y, pz, B.IRON_BARS);
    for (let k = 1; k <= 7; k++) for (let dz = -1; dz <= 3; dz++) w.put(x + s * k, gy + 4, z + dz, dz === -1 || dz === 3 ? B.LAMP_BLUE : B.GLASS_LIGHT_BLUE);
    posts.push({ x: top + s * 2 + 0.5, y: gy + 1, z: z + 1.5 });
  }
  // Manhole rails (the ladder rises one block above the street).
  for (const z of [29, 98]) { w.put(59, gy + 1, z - 1, B.IRON_FENCE); w.put(59, gy + 1, z + 1, B.IRON_FENCE); w.put(58, gy + 1, z, B.IRON_FENCE); }
  // Facades closing off the street: tall brick fronts with windows (not enterable).
  for (const fz of [24, 103]) for (let x = 0; x <= M; x++) for (let y = gy + 1; y <= gy + 12; y++) {
    w.put(x, y, fz, (y - gy) % 4 === 2 && x % 3 === 1 ? B.WINDOW_MODERN : (x >> 4) % 2 ? B.RED_BRICK : B.DARK_BRICKS);
  }
  // North side: cafe, corner shop, office.
  {
    const b = building(w, r, {
      x0: 8, z0: 34, x1: 28, z1: 50, y: gy, floors: 2, fh: 5, wall: B.CBRICK_BROWN, trim: B.DARK_BRICKS, floor: B.PARQUET, ceil: B.PLASTER,
      window: B.WINDOW_MODERN, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.DARK_BRICKS, rail: B.IRON_FENCE, doors: [[18, 50], [28, 42]], lantern: false,
      furnish: (ww, room) => {
        if (room.y === gy) {
          furnishRoom(ww, room, ['kitchen', 'fridge', 'plant', 'plant', 'sofa'], r, { wood: 'WALNUT', sofa: B.SOFA_BROWN });
          for (const [x, z] of [[12, 38], [16, 38], [21, 38], [12, 44], [21, 45]]) if (ww.get(x, gy + 1, z) === B.AIR) { ww.put(x, gy + 1, z, B.TABLE_WALNUT); ww.put(x + 1, gy + 1, z, B.CHAIR_WALNUT + FACE.w); ww.put(x - 1, gy + 1, z, B.CHAIR_WALNUT + FACE.e); }
        } else furnishRoom(ww, room, ['bed', 'sofa', 'kitchen', 'books', 'table', 'lamp'], r, { wood: 'OAK' });
        ceilingLights(ww, room.x0 + 2, room.z0 + 2, room.x1 - 2, room.z1 - 2, room.y + 4, 5);
      },
    });
    for (let x = 8; x <= 28; x++) w.put(x, gy + 4, 51, B.AWNING_GREEN + FACE.s);
    posts.push(...b.posts, { x: 11.5, y: gy + 1, z: 47.5 }, { x: 24.5, y: gy + 6, z: 37.5 });
  }
  {
    const b = building(w, r, {
      x0: 34, z0: 36, x1: 50, z1: 50, y: gy, floors: 1, fh: 5, wall: B.CBRICK_WHITE, trim: B.CONCRETE_RED, floor: B.STONE_TILES, ceil: B.CONCRETE_WHITE,
      window: B.GLASS, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.CONCRETE_RED, rail: B.IRON_FENCE, doors: [[42, 50], [43, 50], [34, 42]], lantern: false,
    });
    for (const sx of [37, 41, 45]) for (let z = 39; z <= 46; z++) { w.put(sx, gy + 1, z, B.SHELF); w.put(sx, gy + 2, z, z % 2 ? B.SHELF : B.AIR); }
    for (let z = 38; z <= 44; z++) w.put(49, gy + 1, z, B.FRIDGE_STEEL + FACE.w);
    w.put(36, gy + 1, 48, B.COUNTER + FACE.e); w.put(36, gy + 1, 47, B.COUNTER + FACE.e);
    ceilingLights(w, 36, 38, 48, 48, gy + 4, 4);
    for (let x = 34; x <= 50; x++) w.put(x, gy + 4, 51, B.AWNING_RED + FACE.s);
    posts.push(...b.posts, { x: 39.5, y: gy + 1, z: 43.5 });
  }
  {
    const xm = 97;
    const b = building(w, r, {
      x0: 76, z0: 32, x1: 118, z1: 50, y: gy, floors: 2, fh: 5, wall: B.CONCRETE_LIGHT_GRAY, trim: B.CONCRETE_GRAY, floor: B.STONE_TILES, ceil: B.CONCRETE_WHITE,
      window: B.WINDOW_MODERN, windowEvery: 2, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: B.CONCRETE_GRAY, rail: B.IRON_FENCE, stairBase: B.STAIRS_CONCRETE_GRAY,
      doors: [[96, 50], [97, 50], [118, 40], [76, 40]], lantern: false,
      furnish: (ww, room) => {
        partition(ww, room, 'z', xm, 41, 4, B.GLASS);
        furnishRoom(ww, { ...room, x1: xm - 1 }, ['desk', 'desk', 'desk', 'books', 'plant', 'table'], r, { wood: 'ASHWOOD' });
        furnishRoom(ww, { ...room, x0: xm + 1 }, room.y === gy ? ['sofa', 'sofa', 'plant', 'fridge', 'desk'] : ['desk', 'desk', 'kitchen', 'sofa', 'table'], r, { wood: 'ASHWOOD', sofa: B.SOFA_GRAY });
        ceilingLights(ww, room.x0 + 2, room.z0 + 2, room.x1 - 2, room.z1 - 2, room.y + 4, 5);
      },
    });
    posts.push(...b.posts, { x: 80.5, y: gy + 1, z: 35.5 }, { x: 114.5, y: gy + 6, z: 35.5 });
  }
  // South side: flats (two per floor) and a small park with a newsstand.
  {
    const xm = 24;
    const b = building(w, r, {
      x0: 8, z0: 78, x1: 40, z1: 96, y: gy, floors: 2, fh: 5, wall: B.RED_BRICK, trim: B.CBRICK_WHITE, floor: B.PARQUET, ceil: B.PLASTER,
      window: B.WINDOW_WOOD, roof: 'flat', roofMat: B.STONE_TILES, parapet: B.CBRICK_WHITE, rail: B.IRON_FENCE, doors: [[16, 78], [32, 78], [40, 88]], lantern: false,
      furnish: (ww, room) => {
        partition(ww, room, 'z', xm, 85, 4, B.PLASTER);
        furnishRoom(ww, { ...room, x1: xm - 1 }, room.y === gy ? ['sofa', 'kitchen', 'table', 'plant'] : ['bed', 'bed', 'cupboard', 'lamp'], r, { wood: 'CHERRY' });
        furnishRoom(ww, { ...room, x0: xm + 1 }, room.y === gy ? ['sofa', 'kitchen', 'table', 'books'] : ['bed', 'bunk', 'desk', 'plant'], r, { wood: 'WALNUT' });
      },
    });
    posts.push(...b.posts, { x: 12.5, y: gy + 1, z: 92.5 }, { x: 36.5, y: gy + 6, z: 92.5 });
  }
  for (let z = 78; z <= 96; z++) for (let x = 78; x <= 118; x++) w.put(x, gy, z, (x === 98 || z === 87) ? B.GRAVEL : B.TURF);
  for (const [x, z] of [[82, 81], [114, 81], [82, 93], [114, 93], [90, 90], [106, 84]]) tree(w, x, gy + 1, z, r, { h: 5 });
  for (const [x, z, f] of [[96, 82, 'e'], [100, 82, 'w'], [96, 92, 'e'], [100, 92, 'w']]) w.put(x, gy + 1, z, B.METAL_BENCH + FACE[f]);
  {
    // Newsstand: a tiny booth with a counter window.
    walls(w, 86, gy + 1, 79, 90, gy + 3, 83, B.CONCRETE_GREEN);
    clear(w, 87, gy + 1, 80, 89, gy + 3, 82);
    fill(w, 85, gy + 4, 78, 91, gy + 4, 84, B.CONCRETE_GREEN);
    for (let x = 87; x <= 89; x++) { w.put(x, gy + 1, 83, B.COUNTER + FACE.s); w.put(x, gy + 2, 83, B.AIR); }
    w.put(86, gy + 1, 81, B.AIR); w.put(86, gy + 2, 81, B.AIR);
    w.put(89, gy + 1, 80, B.SHELF); w.put(88, gy + 1, 80, B.STOOL_PINE);
    posts.push({ x: 87.5, y: gy + 1, z: 81.5 });
  }
  // Street furniture, parked cars, alley bins.
  for (let x = 6; x <= M - 6; x += 12) for (const [z, f] of [[57, 's'], [70, 'n']]) {
    if (w.get(x, gy + 1, z) !== B.AIR) continue;
    w.put(x, gy + 1, z, B.STREET_LAMP);
    if (w.get(x + 4, gy + 1, z) === B.AIR) w.put(x + 4, gy + 1, z, pick(r, [B.METAL_BENCH + FACE[f], B.TRASH_CAN, B.HYDRANT, B.MAILBOX_RED + FACE[f]]));
  }
  for (const [x, ax, z, col] of [[10, 'x', 60, 'RED'], [34, 'x', 66, 'BLUE'], [92, 'x', 60, 'WHITE'], [112, 'x', 66, 'YELLOW'], [80, 'x', 66, 'BLACK']]) car(w, x, gy + 1, z, ax, col, false);
  for (const [x, z] of [[14, 28], [40, 29], [90, 28], [110, 29], [20, 99], [100, 100], [70, 100]]) { w.put(x, gy + 1, z, pick(r, [B.BIN_GREEN, B.BIN_BLUE, B.TRASH_CAN])); w.put(x + 1, gy + 1, z, B.CRATE); }
  posts.push({ x: 64.5, y: gy + 1, z: 28.5 }, { x: 46.5, y: gy + 1, z: 99.5 });

  void ring; void line;
  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'modern', landmark: true, bridges: 2, stairs: 2, pieces: { parking: 2, plaza: 1, stalls: 1, yard: 2, watch: 1 } }));
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}

// A metro train on a track centred on z = zc, cars 16 long from x0 toward +x.
// Every car has two doors per side, bench seats along both walls (a 1-wide
// aisle, 3 wide at the doors), ceiling lights, and a gangway to the next car.
function train(w, x0, zc, cars, tunnelEnd, posts) {
  const L = 16;
  for (let c = 0; c < cars; c++) {
    const a = x0 + c * (L + 2), b = a + L - 1;
    for (let x = a; x <= b; x++) for (let z = zc - 2; z <= zc + 2; z++) {
      w.put(x, PY, z, B.CONCRETE_GRAY);
      const edge = x === a || x === b || z === zc - 2 || z === zc + 2;
      for (let y = PY + 1; y <= PY + 3; y++) {
        if (!edge) { w.put(x, y, z, B.AIR); continue; }
        const lx = x - a;
        w.put(x, y, z, y === PY + 1 ? B.CONCRETE_LIGHT_GRAY : y === PY + 2 ? (lx % 4 === 0 ? B.CONCRETE_WHITE : B.GLASS_BLACK) : B.CONCRETE_WHITE);
      }
      w.put(x, PY + 4, z, B.CONCRETE_LIGHT_GRAY);
    }
    // Red stripe along the roof line.
    for (let x = a; x <= b; x++) { w.put(x, PY + 3, zc - 2, B.CONCRETE_RED); w.put(x, PY + 3, zc + 2, B.CONCRETE_RED); }
    // Doors (both sides) with bridge plates over the gap to the platform.
    for (const lx of [3, 4, 11, 12]) for (const s of [-1, 1]) {
      w.put(a + lx, PY + 1, zc + 2 * s, B.AIR); w.put(a + lx, PY + 2, zc + 2 * s, B.AIR);
      w.put(a + lx, PY, zc + 3 * s, B.TREAD_PLATE);
    }
    // Seats and lights.
    for (let lx = 1; lx <= L - 2; lx++) {
      if (lx === 3 || lx === 4 || lx === 11 || lx === 12) continue;
      w.put(a + lx, PY + 1, zc - 1, B.SOFA_BLUE + FACE.s);
      w.put(a + lx, PY + 1, zc + 1, B.SOFA_BLUE + FACE.n);
    }
    for (let lx = 2; lx < L - 1; lx += 4) w.put(a + lx, PY + 3, zc, B.CEILING_LIGHT);
    // End doors into the gangway (driver's windscreen at the train ends).
    const first = c === 0, last = c === cars - 1;
    if (!first) { w.put(a, PY + 1, zc, B.AIR); w.put(a, PY + 2, zc, B.AIR); }
    else w.put(a, PY + 2, zc, B.GLASS);
    if (!last) { w.put(b, PY + 1, zc, B.AIR); w.put(b, PY + 2, zc, B.AIR); }
    else { w.put(b, PY + 2, zc, B.GLASS); if (tunnelEnd) { w.put(b, PY + 1, zc, B.AIR); w.put(b, PY + 2, zc, B.AIR); } }
    if (!last) for (let x = b + 1; x <= b + 2; x++) {
      w.put(x, PY, zc, B.TREAD_PLATE);
      for (let y = PY + 1; y <= PY + 3; y++) { w.put(x, y, zc - 1, B.CONCRETE_BLACK); w.put(x, y, zc + 1, B.CONCRETE_BLACK); w.put(x, y, zc, y === PY + 3 ? B.CONCRETE_BLACK : B.AIR); }
      w.put(x, PY + 4, zc, B.CONCRETE_BLACK);
    }
    posts.push({ x: a + 7.5, y: PY + 1, z: zc + 0.5 });
  }
}
