// HELIX LABS: a research facility on lockdown. Long two-storey corridors
// in a grid, labs, server halls, offices and storage rooms off them, glass
// railings on the upper floor, a sky-lit atrium crossed by catwalks around
// the glowing Helix core, ladder vents between floors, a container yard
// with a helipad outside, and a roof with skylights and machinery.
// Zombies break out of two containment wings in opposite corners.
import { B, fill, clear, walls, ring, pattern, flight, ladder, line, pillar, lampPost, tableSet, clutter, webs, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';

const WALL = B.WHITE_BRICKS, TRIM = B.POLISHED, DARK = B.DARK_STONE, FLOOR = B.STONE_TILES, HALL = B.LAVENDER_BRICKS;

export default {
  id: 'lab',
  name: 'Helix Labs',
  sky: 'sunset',
  fog: [60, 170],
  build,
};

// Axis layout (same on x and z): rooms and corridors.
const SPANS = [
  [15, 28, 'room'], [29, 31, 'hall'], [32, 45, 'room'], [46, 49, 'hall'], [50, 61, 'room'], [62, 65, 'hall'],
  [66, 77, 'room'], [78, 81, 'hall'], [82, 95, 'room'], [96, 98, 'hall'], [99, 112, 'room'],
];
const A0 = 50, A1 = 77;           // atrium
const F0 = 14, F1 = 113;          // facility outer walls

function build(w, r) {
  const N = w.sx, M = N - 1, gy = 6;
  const U = gy + 6, ROOF = gy + 12;  // upper floor block, roof block
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);
  pattern(w, 0, gy, 0, M, M, (x, z) => ((x * 3 + z * 7) % 11 === 0 ? B.GRAVEL : (x + z) % 2 ? B.POLISHED : B.STONE_TILES));
  const posts = [], spawns = [], zombieRooms = [];
  const inAtrium = (x, z) => x >= A0 && x <= A1 && z >= A0 && z <= A1;

  // ---------------------------------------------------------------- yard: perimeter fence, containers, helipad
  for (let i = 1; i < M; i++) for (let y = gy + 1; y <= gy + 4; y++) for (const [x, z] of [[i, 1], [i, M - 1], [1, i], [M - 1, i]]) w.put(x, y, z, y === gy + 4 ? DARK : B.IRON_BARS);
  for (let i = 1; i < M; i += 6) for (const [x, z] of [[i, 1], [i, M - 1], [1, i], [M - 1, i]]) for (let y = gy + 1; y <= gy + 5; y++) w.put(x, y, z, DARK);
  const container = (x0, z0, alongX, col) => {
    const [x1, z1] = alongX ? [x0 + 6, z0 + 2] : [x0 + 2, z0 + 6];
    fill(w, x0, gy + 1, z0, x1, gy + 3, z1, col);
    if (alongX) { for (let z = z0; z <= z1; z++) for (let y = gy + 1; y <= gy + 3; y++) { w.put(x0, y, z, DARK); w.put(x1, y, z, DARK); } }
    else { for (let x = x0; x <= x1; x++) for (let y = gy + 1; y <= gy + 3; y++) { w.put(x, y, z0, DARK); w.put(x, y, z1, DARK); } }
    // Ladder up one end so the top is a vantage point.
    if (alongX) ladder(w, x0 - 1, z0 + 1, gy + 1, gy + 3, 'w'); else ladder(w, x0 + 1, z0 - 1, gy + 1, gy + 3, 'n');
    posts.push({ x: (x0 + x1) / 2 + 0.5, y: gy + 4, z: (z0 + z1) / 2 + 0.5 });
  };
  container(20, 4, true, B.CLAY + 1); container(34, 5, true, B.CLAY + 0); container(48, 4, true, B.CLAY + 3);
  container(85, 4, true, B.CLAY + 2); container(100, 6, true, B.CLAY + 1);
  container(4, 22, false, B.CLAY + 3); container(5, 40, false, B.CLAY + 0); container(4, 86, false, B.CLAY + 1);
  container(117, 30, false, B.CLAY + 2); container(118, 92, false, B.CLAY + 0); container(30, 118, true, B.CLAY + 2); container(80, 118, true, B.CLAY + 3);
  // Helipad in the north-east yard corner... on the roof instead (see below). Yard props.
  for (const [x, z] of [[10, 10], [117, 10], [10, 117], [117, 117], [64, 8], [64, 119], [8, 64], [119, 64]]) lampPost(w, x, gy + 1, z, x < 64 ? 'e' : 'w');
  for (const [x, z] of [[24, 9], [100, 11], [11, 100], [114, 112], [60, 117], [117, 50]]) clutter(w, r, x, gy + 1, z, 4);

  // ---------------------------------------------------------------- the building shell
  fill(w, F0, gy, F0, F1, gy, F1, FLOOR);
  walls(w, F0, gy + 1, F0, F1, ROOF + 1, F1, WALL);
  for (let i = F0; i <= F1; i++) for (const [x, z] of [[i, F0], [i, F1], [F0, i], [F1, i]]) { w.put(x, gy + 1, z, DARK); w.put(x, U, z, TRIM); w.put(x, ROOF + 1, z, TRIM); }
  for (let i = F0; i <= F1; i += 8) for (const [x, z] of [[i, F0], [i, F1], [F0, i], [F1, i]]) for (let y = gy + 1; y <= ROOF; y++) w.put(x, y, z, TRIM);
  fill(w, F0 + 1, U, F0 + 1, F1 - 1, U, F1 - 1, FLOOR);
  fill(w, F0 + 1, ROOF, F0 + 1, F1 - 1, ROOF, F1 - 1, B.POLISHED);
  // Windows on both floors (glass bands).
  for (let i = F0 + 2; i <= F1 - 2; i++) if ((i - F0) % 8 !== 0) for (const [x, z] of [[i, F0], [i, F1], [F0, i], [F1, i]]) { w.put(x, gy + 3, z, B.PANE); w.put(x, U + 3, z, B.PANE); }

  // ---------------------------------------------------------------- interior walls: rooms between corridors
  const rooms = [];
  for (const [xa, xb, xk] of SPANS) for (const [za, zb, zk] of SPANS) {
    if (xk !== 'room' || zk !== 'room') continue;
    if (inAtrium(xa, za)) continue;
    rooms.push({ x0: xa, x1: xb, z0: za, z1: zb });
  }
  // Corridor floors (lavender tiles with dark edges) on both levels.
  for (const [a, b, k] of SPANS) {
    if (k !== 'hall') continue;
    for (let t = F0 + 1; t <= F1 - 1; t++) for (let c = a; c <= b; c++) for (const y of [gy, U]) {
      const edge = c === a || c === b;
      if (!(y === U && inAtrium(c, t))) w.put(c, y, t, edge ? TRIM : HALL);
      if (!(y === U && inAtrium(t, c))) w.put(t, y, c, edge ? TRIM : HALL);
    }
  }
  // Ceiling lamps along the corridors.
  for (const [a, b, k] of SPANS) {
    if (k !== 'hall') continue;
    const c = Math.floor((a + b) / 2);
    for (let t = F0 + 4; t <= F1 - 4; t += 6) for (const y of [U - 1, ROOF - 1]) {
      if (!inAtrium(c, t)) w.put(c, y + 1, t, B.LAMP);
      if (!inAtrium(t, c)) w.put(t, y + 1, c, B.LAMP);
    }
  }
  const themes = ['lab', 'server', 'office', 'storage', 'lab', 'break', 'office', 'server'];
  let ti = 0;
  for (const rm of rooms) {
    const corner = (rm.x0 === 15 && rm.z0 === 15) || (rm.x0 === 99 && rm.z0 === 99);
    const stair = (rm.x0 === 32 && rm.z0 === 32) || (rm.x0 === 82 && rm.z0 === 82) || (rm.x0 === 32 && rm.z0 === 82) || (rm.x0 === 82 && rm.z0 === 32);
    for (const [y0, y1] of [[gy + 1, U - 1], [U + 1, ROOF - 1]]) {
      walls(w, rm.x0, y0, rm.z0, rm.x1, y1, rm.z1, WALL);
      clear(w, rm.x0 + 1, y0, rm.z0 + 1, rm.x1 - 1, y1, rm.z1 - 1);
      for (let x = rm.x0; x <= rm.x1; x++) { w.put(x, y0, rm.z0, DARK); w.put(x, y0, rm.z1, DARK); }
      for (let z = rm.z0; z <= rm.z1; z++) { w.put(rm.x0, y0, z, DARK); w.put(rm.x1, y0, z, DARK); }
      // Interior windows onto the corridor (glass), every few blocks.
      for (let x = rm.x0 + 3; x <= rm.x1 - 3; x += 4) { w.put(x, y0 + 1, rm.z0, B.PANE); w.put(x, y0 + 1, rm.z1, B.PANE); }
    }
    // Doors: one per side facing a corridor on the ground floor, two on the upper floor.
    const mx = Math.floor((rm.x0 + rm.x1) / 2), mz = Math.floor((rm.z0 + rm.z1) / 2);
    const sides = [[mx, rm.z0, 'x'], [mx, rm.z1, 'x'], [rm.x0, mz, 'z'], [rm.x1, mz, 'z']];
    // Only sides that open onto a corridor (not the outer wall).
    const open = [rm.z0 > 15, rm.z1 < 112, rm.x0 > 15, rm.x1 < 112];
    const valid = sides.filter((_, i) => open[i]);
    let pickSides = corner ? valid : valid.filter((_, i) => (i + rm.x0 + rm.z0) % 2 === 0 || r() < 0.35);
    if (!pickSides.length) pickSides = [valid[0]];
    for (const [dx, dz, ax] of pickSides) for (const [y0] of [[gy + 1], [U + 1]]) {
      if (y0 === U + 1 && corner) continue;
      for (let i = 0; i < 2; i++) for (let y = y0; y <= y0 + 2; y++) w.put(ax === 'x' ? dx + i : dx, y, ax === 'x' ? dz : dz + i, B.AIR);
      // Hazard trim over the door.
      for (let i = -1; i <= 2; i++) w.put(ax === 'x' ? dx + i : dx, y0 + 3, ax === 'x' ? dz : dz + i, B.YELLOW_TRIM);
    }
    if (corner) { zombieRooms.push(containment(w, r, rm, gy, U)); continue; }
    if (stair) { stairwell(w, r, rm, gy, U, ROOF, posts); continue; }
    const theme = themes[ti++ % themes.length];
    furnish(w, r, rm, gy, theme);
    furnish(w, r, rm, U, themes[(ti + 3) % themes.length]);
  }

  // ---------------------------------------------------------------- corridor dressing
  // Cable ducts (with vent grilles) along the ceilings, wall lights, and glass security gates
  // across the corridors (chokepoints with a gap in the middle).
  for (const [a, b, k] of SPANS) {
    if (k !== 'hall') continue;
    for (const [y0, top] of [[gy + 1, U - 1], [U + 1, ROOF - 1]]) {
      for (let t = F0 + 1; t <= F1 - 1; t++) {
        if (y0 > gy && (inAtrium(a, t) || inAtrium(t, a))) continue;
        for (const [x, z] of [[a, t], [t, a]]) if (w.get(x, top, z) === B.AIR && !inAtrium(x, z)) w.put(x, top, z, (t - F0) % 6 === 0 ? B.IRON_BARS : B.POLISHED);
        // Wall lights in the room walls beside the corridor.
        if ((t - F0) % 6 === 3) for (const [x, z] of [[a - 1, t], [b + 1, t], [t, a - 1], [t, b + 1]]) if (w.get(x, y0 + 2, z) === WALL && !inAtrium(x, z)) w.put(x, y0 + 2, z, B.LAMP);
      }
      for (const t of [18, 35, 53, 74, 85, 102]) {
        if (SPANS.some(([sa, sb, sk]) => sk === 'hall' && t >= sa - 1 && t <= sb + 1)) continue;
        if (r() < 0.45) continue;
        for (const flip of [false, true]) {
          if ([a, b].some((c) => inAtrium(flip ? t : c, flip ? c : t))) continue;
          const P = (c, y, id) => w.put(flip ? t : c, y, flip ? c : t, id);
          for (let y = y0; y <= y0 + 2; y++) { P(a, y, B.PANE); P(b, y, B.PANE); }
          for (let c = a; c <= b; c++) P(c, y0 + 3, B.YELLOW_TRIM);
        }
      }
    }
  }

  // ---------------------------------------------------------------- atrium, catwalks and the Helix core
  pattern(w, A0, gy, A0, A1, A1, (x, z) => ((x - A0) % 4 === 0 || (z - A0) % 4 === 0 ? TRIM : FLOOR));
  clear(w, A0, gy + 1, A0, A1, ROOF + 1, A1);
  // Upper floor edge around the atrium: glass railing.
  for (let i = A0 - 1; i <= A1 + 1; i++) for (const [x, z] of [[i, A0 - 1], [i, A1 + 1], [A0 - 1, i], [A1 + 1, i]]) { w.put(x, U + 1, z, B.PANE); w.put(x, U, z, TRIM); }
  // Catwalks across the atrium (plus shape) at the upper floor, glass rails.
  for (let t = A0; t <= A1; t++) {
    for (let c = 62; c <= 65; c++) { w.put(c, U, t, c === 62 || c === 65 ? TRIM : B.SLAB_STONE); w.put(t, U, c, c === 62 || c === 65 ? TRIM : B.SLAB_STONE); }
    if (t < 61 || t > 66) { w.put(61, U + 1, t, B.PANE); w.put(66, U + 1, t, B.PANE); w.put(t, U + 1, 61, B.PANE); w.put(t, U + 1, 66, B.PANE); }
  }
  for (const c of [62, 63, 64, 65]) for (const t of [A0 - 1, A1 + 1]) { w.put(c, U + 1, t, B.AIR); w.put(t, U + 1, c, B.AIR); }
  // Core: a glowing column in the middle (lamps in dark stone with glass).
  const cc = 63;
  for (let y = gy + 1; y <= ROOF + 2; y++) for (let dz = 0; dz <= 1; dz++) for (let dx = 0; dx <= 1; dx++) w.put(cc + dx, y, cc + dz, (y % 3 === 0) ? DARK : B.LAMP);
  // Catwalk junction around the core.
  ring(w, cc - 1, U, cc - 1, cc + 2, cc + 2, B.SLAB_STONE);
  // Ground floor around the core: planters, crates, benches as cover.
  for (const [x, z] of [[A0 + 3, A0 + 3], [A1 - 4, A0 + 3], [A0 + 3, A1 - 4], [A1 - 4, A1 - 4]]) { fill(w, x, gy + 1, z, x + 1, gy + 1, z + 1, TRIM); fill(w, x, gy + 2, z, x + 1, gy + 2, z + 1, B.HEDGE); }
  for (const [x, z] of [[A0 + 8, cc], [A1 - 8, cc], [cc, A0 + 8], [cc, A1 - 8]]) clutter(w, r, x, gy + 1, z, 3);
  for (const [x, z] of [[A0 + 2, cc - 4], [A1 - 2, cc + 4]]) { line(w, x, gy + 1, z, x, z + 3, B.SLAB_STONE); }
  // Banner-like hanging lights from the roof edge.
  for (let t = A0 + 2; t <= A1 - 2; t += 6) for (const [x, z] of [[t, A0], [t, A1], [A0, t], [A1, t]]) w.put(x, ROOF - 1, z, B.LANTERN_HANG);
  for (let i = 0; i < 12; i++) spawns.push({ x: cc + 1 + Math.cos(i / 12 * Math.PI * 2) * 7, y: gy + 1, z: cc + 1 + Math.sin(i / 12 * Math.PI * 2) * 7, yaw: -i / 12 * Math.PI * 2 - Math.PI / 2 });
  posts.push({ x: 63.5, y: U + 1, z: 55 }, { x: 55, y: U + 1, z: 64.5 }, { x: 72, y: U + 1, z: 63.5 }, { x: 64.5, y: U + 1, z: 72 });
  for (const [x, z] of [[47.5, 47.5], [80.5, 47.5], [47.5, 80.5], [80.5, 80.5], [30, 63.5], [97, 63.5], [63.5, 30], [63.5, 97]]) posts.push({ x, y: U + 1, z });

  // ---------------------------------------------------------------- entrances, vents, roof access
  // Four main entrances (3 wide, 3 high) at the ends of the central corridors.
  for (const c of [63]) for (let i = 0; i < 3; i++) for (let y = gy + 1; y <= gy + 3; y++) { w.put(c + i - 1 + 1, y, F0, B.AIR); w.put(c + i - 1 + 1, y, F1, B.AIR); w.put(F0, y, c + i - 1 + 1, B.AIR); w.put(F1, y, c + i - 1 + 1, B.AIR); }
  // Side doors at the ends of the other corridors.
  for (const c of [30, 47, 79, 97]) for (let y = gy + 1; y <= gy + 2; y++) { w.put(c, y, F0, B.AIR); w.put(c, y, F1, B.AIR); w.put(F0, y, c, B.AIR); w.put(F1, y, c, B.AIR); }
  // Awnings over the main entrances.
  for (let i = -2; i <= 3; i++) { w.put(63 + i, gy + 4, F0 - 1, B.SLAB_STONE); w.put(63 + i, gy + 4, F1 + 1, B.SLAB_STONE); w.put(F0 - 1, gy + 4, 63 + i, B.SLAB_STONE); w.put(F1 + 1, gy + 4, 63 + i, B.SLAB_STONE); }
  // Vent shafts: ladder columns in dark ducts linking the floors (and the roof).
  const vent = (x, z, face, toRoof) => {
    const top = toRoof ? ROOF : U;
    for (let y = gy + 1; y <= top; y++) w.put(x, y, z, B.LADDER + { e: 0, w: 1, s: 2, n: 3 }[face]);
    if (toRoof) { w.put(x, ROOF + 1, z, B.AIR); }
  };
  // Corridor dead-end ladders against the outer walls up to the roof.
  vent(30, F0 + 1, 's', true); vent(97, F1 - 1, 'n', true); vent(F0 + 1, 97, 'e', true); vent(F1 - 1, 30, 'w', true);
  // Ladder vents inside rooms (floor to floor) against a wall, with iron bar grates around the hatch.
  for (const rm of rooms) {
    const corner = (rm.x0 === 15 && rm.z0 === 15) || (rm.x0 === 99 && rm.z0 === 99);
    if (corner || (rm.x0 + rm.z0) % 3 !== 0) continue;
    const x = rm.x0 + 1, z = rm.z1 - 1;
    for (let y = gy + 1; y <= U; y++) w.put(x, y, z, B.LADDER + 0);
    // Hazard-striped rim around the hatch, room to step on/off at both ends.
    w.put(x + 1, U, z, B.YELLOW_TRIM); w.put(x, U, z - 1, B.YELLOW_TRIM);
    for (const yy of [gy + 1, gy + 2, U + 1, U + 2]) { w.put(x + 1, yy, z, B.AIR); w.put(x, yy, z - 1, B.AIR); }
    w.put(x, ROOF - 1, z, B.IRON_BARS);
  }
  // Outside ladders up to the roof (with guard pillars), on each face.
  for (const c of [40, 88]) {
    for (const [x, z, f, gx, gz] of [[c, F0 - 1, 'n', 1, 0], [c, F1 + 1, 's', 1, 0], [F0 - 1, c, 'w', 0, 1], [F1 + 1, c, 'e', 0, 1]]) {
      for (let y = gy + 1; y <= ROOF + 1; y++) { w.put(x, y, z, B.LADDER + { e: 0, w: 1, s: 2, n: 3 }[f]); w.put(x - gx, y, z - gz, TRIM); w.put(x + gx, y, z + gz, TRIM); }
      w.put(x - (f === 'e' ? 1 : f === 'w' ? -1 : 0), ROOF + 1, z - (f === 's' ? 1 : f === 'n' ? -1 : 0), B.AIR);
    }
  }

  // ---------------------------------------------------------------- roof
  // Parapet railings, AC units, a helipad and a water tank.
  for (let i = F0 + 1; i <= F1 - 1; i += 2) for (const [x, z] of [[i, F0], [i, F1], [F0, i], [F1, i]]) w.put(x, ROOF + 2, z, B.RAIL);
  for (let i = A0 - 1; i <= A1 + 1; i++) for (const [x, z] of [[i, A0 - 1], [i, A1 + 1], [A0 - 1, i], [A1 + 1, i]]) w.put(x, ROOF + 1, z, B.PANE);
  for (const [x, z] of [[24, 24], [24, 100], [100, 24], [36, 64], [92, 64]]) { fill(w, x, ROOF + 1, z, x + 2, ROOF + 2, z + 1, DARK); fill(w, x, ROOF + 3, z, x + 2, ROOF + 3, z + 1, B.IRON_BARS); }
  // Helipad.
  const hx = 96, hz = 96;
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const d = Math.hypot(dx, dz);
    if (d <= 5.4) w.put(hx + dx, ROOF, hz + dz, d > 4.3 ? B.YELLOW_TRIM : DARK);
  }
  for (let k = -2; k <= 2; k++) { w.put(hx - 1, ROOF, hz + k, B.WHITE_BRICKS); w.put(hx + 1, ROOF, hz + k, B.WHITE_BRICKS); }
  w.put(hx, ROOF, hz, B.WHITE_BRICKS);
  // Water tank on legs.
  for (const [x, z] of [[26, 88], [29, 88], [26, 91], [29, 91]]) for (let y = ROOF + 1; y <= ROOF + 4; y++) w.put(x, y, z, B.FENCE);
  fill(w, 25, ROOF + 5, 87, 30, ROOF + 8, 92, B.PLANKS_DARK);
  ring(w, 25, ROOF + 9, 87, 30, 92, B.FENCE);
  ladder(w, 27, 86, ROOF + 1, ROOF + 8, 'n');
  w.put(27, ROOF + 9, 87, B.AIR);
  posts.push({ x: hx + 0.5, y: ROOF + 1, z: hz + 0.5 }, { x: 40, y: ROOF + 1, z: 40 }, { x: 88, y: ROOF + 1, z: 40 }, { x: 40, y: ROOF + 1, z: 88 }, { x: 27.5, y: ROOF + 9, z: 89.5 });

  // Guard rails round every roof hatch, open on one side only, so climbers
  // (and bots) step in and out straight instead of skimming over the hole.
  const FV = { 0: [1, 0], 1: [-1, 0], 2: [0, 1], 3: [0, -1] };
  for (let z = F0 + 1; z < F1; z++) for (let x = F0 + 1; x < F1; x++) {
    const id = w.get(x, ROOF, z);
    if (id < B.LADDER || id > B.LADDER + 3 || w.get(x, ROOF + 1, z) !== B.AIR) continue;
    const [fx, fz] = FV[id - B.LADDER];
    const clearAt = (cx, cz) => w.get(cx, ROOF + 1, cz) === B.AIR && w.get(cx, ROOF + 2, cz) === B.AIR && w.get(cx, ROOF, cz) !== B.AIR;
    const openBack = clearAt(x - fx, z - fz);
    const shut = [[x + fz, z + fx], [x - fz, z - fx], openBack ? [x + fx, z + fz] : [x - fx, z - fz]];
    for (const [cx, cz] of shut) if (w.get(cx, ROOF + 1, cz) === B.AIR) w.put(cx, ROOF + 1, cz, B.RAIL);
  }

  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'scifi', landmark: true, bridges: 2, stairs: 2, pieces: { tank: 1, parking: 1, yard: 2, watch: 1, lookout: 1, plaza: 1 } }));
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}

// Containment wing: dark cells behind glass, double-height, two exits.
function containment(w, r, rm, gy, U) {
  const { x0, z0, x1, z1 } = rm;
  clear(w, x0 + 1, gy + 1, z0 + 1, x1 - 1, U + 4, z1 - 1);
  pattern(w, x0 + 1, gy, z0 + 1, x1 - 1, z1 - 1, (x, z) => ((x + z) % 2 ? DARK : B.STONE_TILES));
  for (let y = gy + 1; y <= U + 5; y++) for (let x = x0; x <= x1; x++) for (const z of [z0, z1]) if (w.get(x, y, z) !== B.AIR || y > U) w.put(x, y, z, y === gy + 1 ? DARK : w.get(x, y, z) === B.AIR ? B.AIR : DARK);
  // Cells along the back walls (glass fronts) with cobwebs.
  for (let x = x0 + 2; x <= x1 - 4; x += 4) {
    const cz = z0 + 1;
    walls(w, x, gy + 1, cz, x + 3, gy + 3, cz + 2, DARK);
    clear(w, x + 1, gy + 1, cz, x + 2, gy + 2, cz + 1);
    w.put(x + 1, gy + 1, cz + 2, B.IRON_BARS); w.put(x + 2, gy + 1, cz + 2, B.IRON_BARS); w.put(x + 1, gy + 2, cz + 2, B.IRON_BARS); w.put(x + 2, gy + 2, cz + 2, B.IRON_BARS);
    w.put(x + 1, gy + 2, cz, B.COBWEB);
  }
  for (let x = x0 + 2; x <= x1 - 2; x += 4) w.put(x, U + 4, Math.floor((z0 + z1) / 2), B.LANTERN_HANG);
  for (const [x, z] of [[x0 + 1, z1 - 1], [x1 - 1, z1 - 1]]) { w.put(x, gy + 1, z, B.BARREL); w.put(x, U + 4, z, B.COBWEB); }
  return { x0: x0 + 1, z0: z0 + 4, x1: x1 - 1, z1: z1 - 1, y: gy + 1 };
}

// Stairwell room: a flight up to the upper floor, ladder up to the roof.
function stairwell(w, r, rm, gy, U, ROOF, posts) {
  const { x0, z0, x1, z1 } = rm;
  flight(w, x0 + 2, gy + 1, z0 + 2, 'e', 6, B.STAIRS_STONE, B.POLISHED, gy + 1, 2, 's');
  for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) w.put(x0 + 2 + k, U, z0 + 2 + i, B.AIR);
  for (let k = 0; k < 5; k++) w.put(x0 + 2 + k, U + 1, z0 + 4, B.PANE);
  for (let i = 0; i < 2; i++) w.put(x0 + 1, U + 1, z0 + 2 + i, B.PANE);
  // Ladder to the roof in the far corner.
  ladder(w, x1 - 1, z1 - 1, U + 1, ROOF, 'w');
  w.put(x1 - 1, ROOF + 1, z1 - 1, B.AIR);
  clutter(w, r, x1 - 2, gy + 1, z0 + 1, 2);
  w.put(Math.floor((x0 + x1) / 2), U - 1, Math.floor((z0 + z1) / 2) + 2, B.LAMP);
  posts.push({ x: x1 - 3, y: U + 1, z: z1 - 3 });
}

function furnish(w, r, rm, y, theme) {
  const { x0, z0, x1, z1 } = rm;
  const ax0 = x0 + 2, az0 = z0 + 2, ax1 = x1 - 2, az1 = z1 - 2;
  const free = (x, z) => w.get(x, y + 1, z) === 0 && w.get(x, y + 2, z) === 0;
  // Keep the cells inside each door free.
  const doorAdj = (x, z) => [[x, z0], [x, z1], [x0, z], [x1, z]].some(([dx, dz]) => w.get(dx, y + 1, dz) === 0 && Math.abs(dx - x) + Math.abs(dz - z) <= 2);
  const put = (x, z, id, h = 1) => { if (free(x, z) && !doorAdj(x, z)) for (let k = 0; k < h; k++) w.put(x, y + 1 + k, z, id); };
  w.put(Math.floor((x0 + x1) / 2), y + 5, Math.floor((z0 + z1) / 2), B.LAMP);
  if (theme === 'server') {
    for (let x = ax0; x <= ax1; x += 3) for (let z = az0; z <= az1; z++) if ((z - az0) % 6 < 4) put(x, z, B.SHELF, 3);
    for (let x = ax0 + 1; x <= ax1; x += 6) w.put(x, y + 5, Math.floor((z0 + z1) / 2) + 2, B.LANTERN_HANG);
  } else if (theme === 'lab') {
    for (let x = ax0; x <= ax1 - 1; x += 4) { put(x, az0 + 2, B.TABLE); put(x + 1, az0 + 2, B.TABLE); put(x, az1 - 2, B.TABLE); put(x + 1, az1 - 2, B.TABLE); }
    for (let z = az0; z <= az1; z += 3) put(ax1, z, B.BARREL);
    // Glass partition.
    for (let z = az0 + 1; z <= az1 - 1; z++) if (z % 4) put(Math.floor((x0 + x1) / 2), z, B.PANE, 2);
    if (r() < 0.5) put(ax0, az1, B.CRAFTING);
  } else if (theme === 'office') {
    for (let x = ax0 + 1; x <= ax1 - 1; x += 4) for (let z = az0 + 1; z <= az1 - 1; z += 4) if (free(x, z) && !doorAdj(x, z)) tableSet(w, x, y + 1, z, ['n', 's']);
    for (let x = ax0; x <= ax1; x++) if (x % 3) put(x, z0 + 1, B.SHELF, 2);
  } else if (theme === 'storage') {
    for (let k = 0; k < 6; k++) { const x = ax0 + Math.floor(r() * (ax1 - ax0)), z = az0 + Math.floor(r() * (az1 - az0)); if (free(x, z) && !doorAdj(x, z)) clutter(w, r, x, y + 1, z, 4); }
    webs(w, r, x0 + 1, z0 + 1, x1 - 1, z1 - 1, y + 6, 0.8);
  } else if (theme === 'break') {
    tableSet(w, ax0 + 2, y + 1, az0 + 2, ['e', 'w', 'n', 's']);
    tableSet(w, ax1 - 2, y + 1, az1 - 2, ['e', 'w', 'n', 's']);
    put(ax1, az0, B.FURNACE); put(ax1 - 1, az0, B.CRAFTING);
    put(ax0, az1, B.HEDGE);
  }
  void pillar; void pick;
}
