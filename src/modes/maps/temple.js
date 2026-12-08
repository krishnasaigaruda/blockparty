// SUNSTONE SANCTUM: a sunlit temple complex. A lavender-tiled courtyard with
// a raised shrine sits inside a two-storey cloister (arcade below, open
// balcony walk above). Around it: the Great Hall with a gallery, the
// Archive with shelf rows, stepped garden terraces with an undercroft,
// the Gatehouse and banner gardens, corner towers and a rampart walk on
// the outer wall. Zombies rise from two ossuaries in opposite corners.
import { B, DIR, fill, clear, walls, ring, pattern, flight, ladder, line, pillar, banner, lampPost, tableSet, clutter, webs, building, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';
import { tree } from '../../game/worldgen.js';

const RED = B.FLUFF;            // red cloth (team 0 fluff)
const WB = B.WHITE_BRICKS, PO = B.POLISHED, TR = B.YELLOW_TRIM, PIL = B.PILLAR, TILE = B.STONE_TILES, LAV = B.LAVENDER_BRICKS;

export default {
  id: 'temple',
  name: 'Sunstone Sanctum',
  sky: 'day',
  fog: [70, 190],
  build,
};

function build(w, r) {
  const N = w.sx, gy = 6, M = N - 1;
  const m = (v) => M - v;                       // mirror a coordinate
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);
  fill(w, 0, gy, 0, M, gy, M, B.TURF);
  const posts = [], spawns = [];

  // ---------------------------------------------------------------- outer wall + rampart
  const WT = gy + 12;  // wall top block; rampart walk stands at WT + 1
  for (let i = 4; i <= m(4); i++) for (let t = 4; t <= 7; t++) {
    for (const [x, z] of [[i, t], [i, m(t)], [t, i], [m(t), i]]) {
      for (let y = gy + 1; y <= WT; y++) w.put(x, y, z, y === gy + 1 ? PO : y === gy + 9 && (t === 7) ? TR : WB);
    }
  }
  for (let i = 4; i <= m(4); i++) {
    for (const [x, z, outer] of [[i, 4, 1], [i, m(4), 1], [4, i, 1], [m(4), i, 1], [i, 7, 0], [i, m(7), 0], [7, i, 0], [m(7), i, 0]]) {
      if (outer) { if (i % 2 === 0) w.put(x, WT + 1, z, WB); }
      else w.put(x, WT + 1, z, B.RAIL);
    }
  }
  // Grass, hedges and trees outside the wall (seen from the ramparts).
  for (let k = 0; k < 40; k++) {
    const side = k % 4, t = 4 + Math.floor(r() * (N - 8));
    const [x, z] = side === 0 ? [t, 1] : side === 1 ? [t, M - 1] : side === 2 ? [1, t] : [M - 1, t];
    if (r() < 0.5) tree(w, x, gy + 1, z, r, { h: 5 + Math.floor(r() * 3) });
    else fill(w, x, gy + 1, z, x, gy + 2, z, B.HEDGE);
  }

  // ---------------------------------------------------------------- ground paving
  pattern(w, 8, gy, 8, m(8), m(8), (x, z) => ((x + z) % 7 === 0 ? PO : TILE));

  // ---------------------------------------------------------------- courtyard + cloister
  const C0 = 36, C1 = m(36);        // cloister back wall ring
  const A0 = 37, A1 = 41;           // arcade band (and mirrored)
  const Q0 = 42, Q1 = m(42);        // open courtyard
  const UP = gy + 6;                // upper walk floor block
  // Courtyard tiles: lavender checker with white seams.
  pattern(w, Q0, gy, Q0, Q1, Q1, (x, z) => ((x - Q0) % 4 === 0 || (z - Q0) % 4 === 0 ? TILE : LAV));
  // Back wall up to a parapet behind the upper walk.
  walls(w, C0, gy + 1, C0, C1, UP + 2, C1, WB);
  ring(w, C0, gy + 1, C0, C1, C1, PO);
  ring(w, C0, UP + 3, C0, C1, C1, TR);
  // Upper walk floor ring and arcade ceiling.
  for (let z = C0 + 1; z <= C1 - 1; z++) for (let x = C0 + 1; x <= C1 - 1; x++) {
    const inBand = x <= A1 || x >= m(A1) || z <= A1 || z >= m(A1);
    if (inBand) { w.put(x, UP, z, TILE); w.put(x, gy, z, TILE); }
  }
  // Courtyard-side pillars + railing on the walk.
  for (let i = A0; i <= m(A0); i++) {
    for (const [x, z] of [[i, A1], [i, m(A1)], [A1, i], [m(A1), i]]) {
      const onPillar = (i - A1) % 4 === 0 || i === A0 || i === m(A0);
      if (onPillar) pillar(w, x, gy + 1, UP - 1, z, PIL, TR);
      w.put(x, UP + 1, z, B.RAIL);
    }
  }
  // Arcade lanterns and corner cobwebs.
  for (let i = A0 + 4; i <= m(A0) - 4; i += 8) for (const [x, z] of [[i, 39], [i, m(39)], [39, i], [m(39), i]]) w.put(x, UP - 1, z, B.LANTERN_HANG);
  for (const [x, z] of [[A0, A0], [m(A0), A0], [A0, m(A0)], [m(A0), m(A0)]]) { w.put(x, UP - 1, z, B.COBWEB); }
  // Corner stairs from the arcade up to the walk (4 corners, along the back wall).
  const stairs = [
    { x: A0 + 7, z: A0, dir: 'w', side: 's' }, { x: m(A0 + 7), z: m(A0), dir: 'e', side: 'n' },
    { x: m(A0), z: A0 + 7, dir: 'n', side: 'w' }, { x: A0, z: m(A0 + 7), dir: 's', side: 'e' },
  ];
  for (const s of stairs) {
    flight(w, s.x, gy + 1, s.z, s.dir, 6, B.STAIRS_STONE, WB, gy + 1, 2, s.side);
    const [dx, dz] = DIR[s.dir], [sx, sz] = DIR[s.side];
    for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) w.put(s.x + dx * k + sx * i, UP, s.z + dz * k + sz * i, B.AIR);
    for (let k = 0; k < 5; k++) w.put(s.x + dx * k + sx * 2, UP + 1, s.z + dz * k + sz * 2, B.RAIL);
  }
  // Doors through the back wall: ground (3 wide) and upper (to the bridges).
  const mid = Math.floor(N / 2);
  for (const c of [mid - 1, 48, m(48)]) {
    for (const [x, z] of [[c, C0], [c, C1], [C0, c], [C1, c]]) {
      const wide = c === mid - 1 ? 3 : 2;
      for (let i = 0; i < wide; i++) {
        const xx = z === C0 || z === C1 ? x + i : x, zz = z === C0 || z === C1 ? z : z + i;
        for (let y = gy + 1; y <= gy + 3; y++) w.put(xx, y, zz, B.AIR);
      }
    }
  }
  for (const c of [52, m(53)]) for (const [x, z] of [[c, C0], [c, C1], [C0, c], [C1, c]]) for (let i = 0; i < 2; i++) {
    const xx = z === C0 || z === C1 ? x + i : x, zz = z === C0 || z === C1 ? z : z + i;
    for (let y = UP + 1; y <= UP + 2; y++) w.put(xx, y, zz, B.AIR);
  }
  // Red banners on the courtyard face of the upper parapet... hung from the arcade beams.
  for (const c of [50, mid, m(50)]) for (const [x, z] of [[c, A1 + 0], [c, m(A1)], [A1, c], [m(A1), c]]) if (w.get(x, gy + 3, z) === B.AIR) banner(w, x, UP - 1, z, 3, RED, TR);

  // ---------------------------------------------------------------- the shrine (centre)
  const S0 = 57, S1 = m(57);
  fill(w, S0, gy + 1, S0, S1, gy + 2, S1, PO);
  ring(w, S0, gy + 2, S0, S1, S1, TR);
  pattern(w, S0 + 1, gy + 2, S0 + 1, S1 - 1, S1 - 1, (x, z) => ((x + z) % 2 ? LAV : TILE));
  for (const d of ['n', 's', 'e', 'w']) {
    // Two steps up on each side, 4 wide.
    for (let i = -2; i <= 1; i++) {
      const [x1, z1] = d === 'n' ? [mid + i, S0 - 1] : d === 's' ? [mid + i, S1 + 1] : d === 'w' ? [S0 - 1, mid + i] : [S1 + 1, mid + i];
      const [x2, z2] = d === 'n' ? [mid + i, S0] : d === 's' ? [mid + i, S1] : d === 'w' ? [S0, mid + i] : [S1, mid + i];
      const up = { n: 's', s: 'n', w: 'e', e: 'w' }[d];
      w.put(x1, gy + 1, z1, B.STAIRS_STONE + { e: 0, w: 1, s: 2, n: 3 }[up]);
      w.put(x2, gy + 2, z2, B.STAIRS_STONE + { e: 0, w: 1, s: 2, n: 3 }[up]);
    }
  }
  for (const [x, z] of [[S0 + 1, S0 + 1], [S1 - 1, S0 + 1], [S0 + 1, S1 - 1], [S1 - 1, S1 - 1]]) pillar(w, x, gy + 3, gy + 8, z, PIL, TR);
  fill(w, S0, gy + 9, S0, S1, gy + 9, S1, B.SLAB_STONE);
  ring(w, S0, gy + 9, S0, S1, S1, WB);
  ring(w, S0, gy + 10, S0, S1, S1, TR);
  fill(w, S0 + 3, gy + 10, S0 + 3, S1 - 3, gy + 10, S1 - 3, WB);
  w.put(mid, gy + 8, mid, B.LANTERN_HANG); w.put(mid - 1, gy + 8, mid - 1, B.LANTERN_HANG);
  // Basin in the middle: low quartz rim with water.
  ring(w, mid - 2, gy + 3, mid - 2, mid + 1, mid + 1, B.QUARTZ);
  fill(w, mid - 1, gy + 2, mid - 1, mid, gy + 2, mid, B.WATER);
  // Courtyard cover: hedge planters, low walls, trees.
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const X = (v) => (sx > 0 ? v : m(v)), Z = (v) => (sz > 0 ? v : m(v));
    // L-shaped hedge planter.
    line(w, X(46), gy + 1, Z(46), X(52), Z(46), PO);
    line(w, X(46), gy + 1, Z(46), X(46), Z(52), PO);
    line(w, X(46), gy + 2, Z(46), X(52), Z(46), B.HEDGE, 2);
    line(w, X(46), gy + 2, Z(46), X(46), Z(52), B.HEDGE, 2);
    // Low slab wall for crouch cover.
    line(w, X(54), gy + 1, Z(48), X(54), Z(51), B.SLAB_STONE);
    // Tree planter.
    ring(w, X(49), gy + 1, Z(49), X(51), Z(51), TR);
    tree(w, X(50), gy + 1, Z(50), r, { h: 5 });
    // A pillar with a banner near each corner of the courtyard.
    pillar(w, X(44), gy + 1, gy + 6, Z(57), PIL, TR);
    banner(w, X(44) + (sx > 0 ? 1 : -1), gy + 6, Z(57), 3, RED, TR);
  }
  for (let i = 0; i < 12; i++) spawns.push({ x: mid + Math.cos(i / 12 * Math.PI * 2) * 13, y: gy + 1, z: mid + Math.sin(i / 12 * Math.PI * 2) * 13, yaw: -i / 12 * Math.PI * 2 - Math.PI / 2 });
  posts.push({ x: mid, y: gy + 3, z: mid - 4 }, { x: mid + 4, y: gy + 3, z: mid });
  for (const [x, z] of [[39, 39], [m(39), 39], [39, m(39)], [m(39), m(39)], [mid, 39], [mid, m(39)], [39, mid], [m(39), mid]]) posts.push({ x: x + 0.5, y: UP + 1, z: z + 0.5 });

  // ---------------------------------------------------------------- corner towers
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const X = (v) => (sx > 0 ? v : m(v)), Z = (v) => (sz > 0 ? v : m(v));
    const x0 = Math.min(X(4), X(15)), x1 = Math.max(X(4), X(15)), z0 = Math.min(Z(4), Z(15)), z1 = Math.max(Z(4), Z(15));
    const t = building(w, r, { x0, z0, x1, z1, y: gy, floors: 3, fh: 6, wall: WB, trim: PO, floor: TILE, window: B.IRON_BARS, windowEvery: 4, roof: 'flat', parapet: WB, roofMat: TILE, doors: [[X(15), Z(11)], [X(11), Z(15)]], lantern: true, webs: 0.5 });
    // Rampart exits on the wall-walk level.
    for (let y = WT + 1; y <= WT + 2; y++) { w.put(X(15), y, Z(6), B.AIR); w.put(X(6), y, Z(15), B.AIR); }
    // Banner on the inner faces.
    banner(w, X(16), WT - 1, Z(9), 4, RED, TR);
    banner(w, X(9), WT - 1, Z(16), 4, RED, TR);
    posts.push(...t.posts);
    posts.push({ x: X(10) + 0.5, y: WT + 1, z: Z(5.5) });
  }
  posts.push({ x: mid, y: WT + 1, z: 5.5 }, { x: mid, y: WT + 1, z: m(5) + 0.5 }, { x: 5.5, y: WT + 1, z: mid }, { x: m(5) + 0.5, y: WT + 1, z: mid });
  // Ladders from the ground up onto the rampart (inner face, mid wall and quarter points).
  for (const c of [30, m(30)]) {
    for (const k of [-1, 1]) for (let y = gy + 1; y <= WT; y++) { w.put(c + k, y, 8, PIL); w.put(c + k, y, m(8), PIL); w.put(8, y, c + k, PIL); w.put(m(8), y, c + k, PIL); }
    ladder(w, c, 8, gy + 1, WT, 's'); w.put(c, WT + 1, 7, B.AIR);
    ladder(w, c, m(8), gy + 1, WT, 'n'); w.put(c, WT + 1, m(7), B.AIR);
    ladder(w, 8, c, gy + 1, WT, 'e'); w.put(7, WT + 1, c, B.AIR);
    ladder(w, m(8), c, gy + 1, WT, 'w'); w.put(m(7), WT + 1, c, B.AIR);
  }

  // ---------------------------------------------------------------- north: the Great Hall
  {
    const x0 = 36, x1 = m(36), z0 = 10, z1 = 31, f2 = gy + 6, top = gy + 12;
    fill(w, x0, gy, z0, x1, gy, z1, TILE);
    walls(w, x0, gy + 1, z0, x1, top, z1, WB);
    clear(w, x0 + 1, gy + 1, z0 + 1, x1 - 1, top - 1, z1 - 1);
    ring(w, x0, gy + 1, z0, x1, z1, PO);
    ring(w, x0, f2, z0, x1, z1, TR);
    ring(w, x0, top, z0, x1, z1, TR);
    fill(w, x0 + 1, top, z0 + 1, x1 - 1, top, z1 - 1, TILE);
    // Gallery ring (2nd floor) around a double-height nave.
    for (let z = z0 + 1; z <= z1 - 1; z++) for (let x = x0 + 1; x <= x1 - 1; x++) {
      const inner = x >= x0 + 6 && x <= x1 - 6 && z >= z0 + 6 && z <= z1 - 6;
      if (!inner) w.put(x, f2, z, B.PLANKS_DARK);
    }
    for (let x = x0 + 6; x <= x1 - 6; x++) { w.put(x, f2 + 1, z0 + 5, B.RAIL); w.put(x, f2 + 1, z1 - 5, B.RAIL); }
    for (let z = z0 + 6; z <= z1 - 6; z++) { w.put(x0 + 5, f2 + 1, z, B.RAIL); w.put(x1 - 5, f2 + 1, z, B.RAIL); }
    // Nave pillars + gallery supports.
    for (let x = x0 + 6; x <= x1 - 6; x += 6) for (const z of [z0 + 5, z1 - 5]) pillar(w, x, gy + 1, f2 - 1, z, PIL, TR);
    for (let x = x0 + 9; x <= x1 - 9; x += 12) for (const z of [z0 + 9, z1 - 9]) { pillar(w, x, gy + 1, top - 1, z, PIL, null); }
    // Windows (high, both floors).
    for (let x = x0 + 3; x <= x1 - 3; x += 4) for (const z of [z0, z1]) { w.put(x, gy + 3, z, B.PANE); w.put(x, gy + 4, z, B.PANE); w.put(x, f2 + 2, z, B.PANE); w.put(x, f2 + 3, z, B.PANE); }
    // Doors: three on the south face (main 3 wide, 3 high).
    for (const c of [mid - 1, 48, m(48)]) for (let i = 0; i < (c === mid - 1 ? 3 : 2); i++) for (let y = gy + 1; y <= gy + 3; y++) w.put(c + i, y, z1, B.AIR);
    // Upper doors onto the bridges.
    for (const c of [52, m(53)]) for (let i = 0; i < 2; i++) for (let y = f2 + 1; y <= f2 + 2; y++) w.put(c + i, y, z1, B.AIR);
    // Stairs up to the gallery at both ends (along the north wall), ladder to the roof.
    flight(w, x0 + 2, gy + 1, z0 + 1, 'e', 6, B.STAIRS_STONE, WB, gy + 1, 2, 's');
    for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) w.put(x0 + 2 + k, f2, z0 + 1 + i, B.AIR);
    flight(w, x1 - 2, gy + 1, z0 + 1, 'w', 6, B.STAIRS_STONE, WB, gy + 1, 2, 's');
    for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) w.put(x1 - 2 - k, f2, z0 + 1 + i, B.AIR);
    for (let k = 0; k < 5; k++) { w.put(x0 + 2 + k, f2 + 1, z0 + 3, B.RAIL); w.put(x1 - 2 - k, f2 + 1, z0 + 3, B.RAIL); }
    ladder(w, mid, z0 + 1, f2 + 1, top, 's');
    ring(w, x0, top + 1, z0, x1, z1, WB);
    for (let x = x0 + 2; x <= x1 - 2; x += 2) { w.put(x, top + 1, z0, B.RAIL); w.put(x, top + 1, z1, B.RAIL); }
    // Altar end, benches (chairs facing the altar), lanterns, banners, webs.
    fill(w, mid - 3, gy + 1, z0 + 1, mid + 2, gy + 1, z0 + 2, PO);
    w.put(mid - 1, gy + 2, z0 + 1, B.LANTERN); w.put(mid, gy + 2, z0 + 1, B.LANTERN);
    for (let z = z0 + 8; z <= z1 - 8; z += 2) for (const x of [mid - 6, mid - 5, mid - 4, mid + 3, mid + 4, mid + 5]) w.put(x, gy + 1, z, B.CHAIR + 3);
    for (let x = x0 + 12; x <= x1 - 12; x += 8) { w.put(x, top - 1, z0 + 10, B.LANTERN_HANG); w.put(x, f2 - 1, z0 + 2, B.LANTERN_HANG); }
    for (const x of [x0 + 3, x1 - 3]) banner(w, x, top - 1, z1 - 1, 4, RED, TR);
    webs(w, r, x0 + 1, z0 + 1, x1 - 1, z1 - 1, top, 1);
    webs(w, r, x0 + 1, z0 + 1, x1 - 1, z1 - 1, f2, 1);
    clutter(w, r, x0 + 1, f2 + 1, z1 - 3, 4); clutter(w, r, x1 - 2, f2 + 1, z1 - 3, 4);
    // Banners on the facade.
    for (const x of [x0 + 4, mid - 6, mid + 5, x1 - 4]) banner(w, x, top - 1, z1 + 1, 5, RED, TR);
    posts.push({ x: mid - 10, y: top + 1, z: 20 }, { x: mid + 10, y: top + 1, z: 20 }, { x: x0 + 3, y: f2 + 1, z: 20 }, { x: x1 - 3, y: f2 + 1, z: 20 });
  }
  // Bridges over the street from the cloister walk to the hall gallery (and to the archive).
  for (const c of [52, m(53)]) {
    for (let z = 32; z <= C0 - 1; z++) { for (let i = 0; i < 2; i++) w.put(c + i, UP, z, B.SLAB_STONE); w.put(c - 1, UP + 1, z, B.RAIL); w.put(c + 2, UP + 1, z, B.RAIL); w.put(c - 1, UP, z, PO); w.put(c + 2, UP, z, PO); }
    for (let x = m(C0) + 1; x <= 95; x++) { for (let i = 0; i < 2; i++) w.put(x, UP, c + i, B.SLAB_STONE); w.put(x, UP + 1, c - 1, B.RAIL); w.put(x, UP + 1, c + 2, B.RAIL); w.put(x, UP, c - 1, PO); w.put(x, UP, c + 2, PO); }
  }

  // ---------------------------------------------------------------- east: the Archive
  {
    const a = building(w, r, {
      x0: 96, z0: 38, x1: 116, z1: 89, y: gy, floors: 2, fh: 6, wall: WB, trim: PIL, floor: TILE, window: B.PANE, windowEvery: 4, roof: 'flat', parapet: WB, roofMat: TILE,
      doors: [[96, 48], [96, 49], [96, 63], [96, 64], [96, 78], [96, 79], [116, 63]], doorH: 3, lantern: true, webs: 0.6,
      furnish: (ww, room) => {
        // Shelf rows (cover) with aisles.
        for (let x = room.x0 + 3; x <= room.x1 - 3; x += 4) for (let z = room.z0 + 4; z <= room.z1 - 4; z++) {
          if ((z - room.z0) % 12 >= 9 || room.keep.has(`${x},${z}`)) continue;
          ww.put(x, room.y + 1, z, B.SHELF); ww.put(x, room.y + 2, z, B.SHELF); if (room.y > gy) ww.put(x, room.y + 3, z, B.BOOKSHELF);
        }
        tableSet(ww, room.x1 - 2, room.y + 1, room.z0 + 2, ['w', 's']);
        tableSet(ww, room.x1 - 2, room.y + 1, room.z1 - 2, ['w', 'n']);
      },
    });
    for (const c of [52, m(53)]) for (let i = 0; i < 2; i++) for (let y = UP + 1; y <= UP + 2; y++) w.put(96, y, c + i, B.AIR);
    banner(w, 95, gy + 11, 56, 4, RED, TR); banner(w, 95, gy + 11, 71, 4, RED, TR);
    posts.push(...a.posts, { x: 106, y: a.roofY + 1, z: 45 }, { x: 106, y: a.roofY + 1, z: 82 }, { x: 113, y: gy + 7, z: 60 });
    // Crates by the archive doors.
    clutter(w, r, 93, gy + 1, 44, 2); clutter(w, r, 93, gy + 1, 84, 2);
  }

  // ---------------------------------------------------------------- west: garden terraces + undercroft
  {
    const T1 = gy + 6, T2 = gy + 3;   // upper (beside the cloister) and middle terrace floors
    const Z0 = 36, Z1 = m(36);
    // Upper terrace x 27..35, middle x 19..26, low garden x 8..18.
    fill(w, 27, gy + 1, Z0, 35, T1, Z1, WB);
    fill(w, 19, gy + 1, Z0, 26, T2, Z1, WB);
    pattern(w, 27, T1, Z0, 35, Z1, (x, z) => ((x + z) % 2 ? LAV : TILE));
    pattern(w, 19, T2, Z0, 26, Z1, (x, z) => ((x + z) % 3 ? TILE : PO));
    for (let z = Z0; z <= Z1; z++) { w.put(27, T1 + 1, z, z % 5 === 0 ? PIL : B.RAIL); w.put(19, T2 + 1, z, z % 5 === 0 ? PIL : B.RAIL); w.put(27, T1, z, TR); w.put(19, T2, z, TR); }
    for (let x = 19; x <= 35; x++) for (const z of [Z0, Z1]) { const yy = x >= 27 ? T1 : T2; w.put(x, yy + 1, z, B.RAIL); }
    // Undercroft corridors from the arcade doors west, under both terraces
    // (3 high under the upper terrace, 2 high under the middle one).
    for (const c of [48, mid - 1, m(48)]) {
      const wide = c === mid - 1 ? 3 : 2;
      for (let x = 19; x <= 35; x++) for (let i = 0; i < wide; i++) { for (let y = gy + 1; y <= gy + (x >= 27 ? 3 : 2); y++) w.put(x, y, c + i, B.AIR); }
      for (let x = 28; x <= 35; x += 4) w.put(x, gy + 3, c, B.LANTERN_HANG);
      w.put(34, gy + 3, c + wide - 1, B.COBWEB);
      for (let i = 0; i < wide; i++) w.put(19, gy + 3, c + i, TR);
    }
    // Upper terrace opens onto the cloister walk level.
    for (const c of [52, m(53)]) for (let i = 0; i < 2; i++) for (let y = UP + 1; y <= UP + 2; y++) w.put(C0, y, c + i, B.AIR);
    // Stairs between the levels: low garden -> middle -> upper.
    for (const z of [39, 56, 69, 86]) {
      flight(w, 16, gy + 1, z, 'e', 3, B.STAIRS_STONE, WB, gy + 1, 2, 's');
      flight(w, 24, T2 + 1, z + (z < 60 ? 3 : -3), 'e', 3, B.STAIRS_STONE, WB, T2 + 1, 2, 's');
      for (let i = 0; i < 2; i++) { w.put(19, T2 + 1, z + i, B.AIR); w.put(27, T1 + 1, z + (z < 60 ? 3 : -3) + i, B.AIR); }
    }
    // Low garden: hedges, reflecting pool, a little shrine.
    for (let z = 44; z <= 84; z += 10) line(w, 9, gy + 1, z, 13, z, B.HEDGE, 2);
    fill(w, 9, gy, 57, 13, gy, 70, B.WATER);
    ring(w, 8, gy + 1, 56, 14, 71, PO);
    for (const z of [56, 71]) for (const x of [10, 11]) w.put(x, gy + 1, z, B.AIR);
    for (const z of [76, 82]) for (const x of [9, 14]) pillar(w, x, gy + 1, gy + 5, z, PIL, TR);
    fill(w, 9, gy + 6, 76, 14, gy + 6, 82, B.SLAB_STONE);
    tableSet(w, 11, gy + 1, 79, ['n', 's']);
    // Hedge planters + banner pillars on the terraces for cover.
    for (let z = Z0 + 6; z <= Z1 - 4; z += 9) { line(w, 30, T1 + 1, z, 33, z, B.HEDGE); line(w, 21, T2 + 1, z + 4, 23, z + 4, B.HEDGE); }
    for (const z of [44, 83]) { pillar(w, 32, T1 + 1, T1 + 5, z, PIL, TR); banner(w, 31, T1 + 5, z, 3, RED, TR); }
    posts.push({ x: 31, y: T1 + 1, z: 40 }, { x: 31, y: T1 + 1, z: 88 }, { x: 22, y: T2 + 1, z: 62 }, { x: 12, y: gy + 1, z: 48 }, { x: 12, y: gy + 1, z: 85 });
  }

  // ---------------------------------------------------------------- south: Gatehouse + banner gardens
  {
    const x0 = 50, x1 = m(50), z0 = 98, z1 = 119;
    const g = building(w, r, {
      x0, z0, x1, z1, y: gy, floors: 3, fh: 5, wall: WB, trim: PIL, floor: TILE, window: B.PANE, windowEvery: 3, roof: 'flat', parapet: WB, roofMat: TILE,
      doors: [[x0, 106], [x1, 106]], lantern: true, webs: 0.5,
      furnish: (ww, room) => {
        if (room.y > gy) { tableSet(ww, room.x0 + 3, room.y + 1, room.z0 + 3, ['e', 'w']); tableSet(ww, room.x1 - 3, room.y + 1, room.z0 + 3, ['e', 'w']); }
        clutter(ww, r, room.x0 + 1, room.y + 1, room.z1 - 2, 3);
        clutter(ww, r, room.x1 - 2, room.y + 1, room.z1 - 5, 2);
      },
    });
    // The grand arch in the middle of the north face (6 wide, 6 high) with a portcullis frame.
    for (let x = mid - 3; x <= mid + 2; x++) for (let y = gy + 1; y <= gy + 6; y++) w.put(x, y, z0, B.AIR);
    for (let x = mid - 3; x <= mid + 2; x++) w.put(x, gy + 7, z0, TR);
    for (let y = gy + 1; y <= gy + 6; y++) { w.put(mid - 4, y, z0 - 1, PIL); w.put(mid + 3, y, z0 - 1, PIL); }
    // Inner gate hall goes through the ground floor to a closed back wall with a banner.
    banner(w, mid - 1, gy + 4, z1 - 1, 3, RED, TR); banner(w, mid, gy + 4, z1 - 1, 3, RED, TR);
    // Balcony over the arch.
    for (let x = mid - 5; x <= mid + 4; x++) { w.put(x, gy + 10, z0 - 1, B.SLAB_STONE); w.put(x, gy + 11, z0 - 2, B.RAIL); w.put(x, gy + 10, z0 - 2, PO); }
    for (let x = mid - 2; x <= mid + 1; x++) for (let y = gy + 11; y <= gy + 12; y++) w.put(x, y, z0, B.AIR);
    for (const x of [x0 + 2, mid - 6, mid + 5, x1 - 2]) banner(w, x, gy + 14, z0 - 1, 5, RED, TR);
    posts.push(...g.posts, { x: mid, y: gy + 11, z: z0 - 0.5 });
    // Banner gardens on either side: hedge maze strips + benches + lamp posts.
    for (const sx of [1, -1]) {
      const X = (v) => (sx > 0 ? v : m(v));
      for (let k = 0; k < 4; k++) {
        const z = 96 + k * 5;
        const gap = 39 + ((k * 5) % 4) * 3;
        for (let x = 37; x <= 48; x++) if (Math.abs(x - gap) > 1) { w.put(X(x), gy + 1, z, B.HEDGE); w.put(X(x), gy + 2, z, B.HEDGE); }
      }
      for (const z of [99, 109]) { w.put(X(42), gy + 1, z, B.CHAIR + 2); w.put(X(43), gy + 1, z, B.CHAIR + 2); }
      lampPost(w, X(38), gy + 1, 113, sx > 0 ? 'e' : 'w'); lampPost(w, X(47), gy + 1, 116, sx > 0 ? 'e' : 'w');
      for (const x of [38, 44]) { pillar(w, X(x), gy + 1, gy + 6, 93, B.FENCE, null); banner(w, X(x), gy + 6, 94, 3, RED, TR); }
      posts.push({ x: X(43) + 0.5, y: gy + 1, z: 104 });
    }
  }

  // ---------------------------------------------------------------- corners: ossuaries (zombie spawns) + bell pavilions
  const zombieRooms = [];
  for (const [sx, sz, crypt] of [[1, 1, true], [-1, -1, true], [-1, 1, false], [1, -1, false]]) {
    const X = (v) => (sx > 0 ? v : m(v)), Z = (v) => (sz > 0 ? v : m(v));
    if (crypt) {
      // Ossuary: dark stone vault with two exits.
      const x0 = Math.min(X(17), X(31)), x1 = Math.max(X(17), X(31)), z0 = Math.min(Z(17), Z(31)), z1 = Math.max(Z(17), Z(31));
      fill(w, x0, gy, z0, x1, gy, z1, B.DARK_STONE);
      walls(w, x0, gy + 1, z0, x1, gy + 6, z1, B.DARK_STONE);
      clear(w, x0 + 1, gy + 1, z0 + 1, x1 - 1, gy + 5, z1 - 1);
      fill(w, x0, gy + 6, z0, x1, gy + 6, z1, B.DARK_STONE);
      ring(w, x0, gy + 6, z0, x1, z1, TR);
      ring(w, x0, gy + 7, z0, x1, z1, B.RAIL);
      for (let y = gy + 1; y <= gy + 3; y++) for (let i = 0; i < 2; i++) { w.put(X(31), y, Z(23) + i, B.AIR); w.put(X(23) + i, y, Z(31), B.AIR); }
      for (const [x, z] of [[x0 + 1, z0 + 1], [x1 - 1, z0 + 1], [x0 + 1, z1 - 1], [x1 - 1, z1 - 1]]) { w.put(x, gy + 5, z, B.COBWEB); w.put(x, gy + 1, z, B.BARREL); }
      for (let x = x0 + 3; x <= x1 - 3; x += 4) w.put(x, gy + 5, Math.floor((z0 + z1) / 2), B.LANTERN_HANG);
      for (let x = x0 + 2; x <= x1 - 2; x += 3) { w.put(x, gy + 2, z0, B.IRON_BARS); w.put(x, gy + 2, z1, B.IRON_BARS); }
      zombieRooms.push({ x0: x0 + 1, z0: z0 + 1, x1: x1 - 1, z1: z1 - 1, y: gy + 1 });
    } else {
      // Bell pavilion: open pillars, slab roof, ladder to the roof deck.
      const x0 = Math.min(X(19), X(29)), x1 = Math.max(X(19), X(29)), z0 = Math.min(Z(19), Z(29)), z1 = Math.max(Z(19), Z(29));
      fill(w, x0, gy + 1, z0, x1, gy + 1, z1, PO);
      pattern(w, x0 + 1, gy + 1, z0 + 1, x1 - 1, z1 - 1, (x, z) => ((x + z) % 2 ? LAV : TILE));
      for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [x0, Math.floor((z0 + z1) / 2)], [x1, Math.floor((z0 + z1) / 2)]]) pillar(w, x, gy + 2, gy + 7, z, PIL, TR);
      fill(w, x0, gy + 8, z0, x1, gy + 8, z1, WB);
      ring(w, x0, gy + 9, z0, x1, z1, B.RAIL);
      // Ladder on a pillar inside the pavilion, through a hatch in the roof.
      pillar(w, x0 + 2, gy + 2, gy + 7, z0, PIL, null);
      ladder(w, x0 + 2, z0 + 1, gy + 2, gy + 8, 's');
      w.put(Math.floor((x0 + x1) / 2), gy + 7, Math.floor((z0 + z1) / 2), B.LANTERN);
      for (const x of [x0 + 2, x1 - 2]) w.put(x, gy + 2, Math.floor((z0 + z1) / 2), B.CHAIR + 2);
      tableSet(w, Math.floor((x0 + x1) / 2), gy + 2, z1 - 2, ['e', 'w']);
      posts.push({ x: (x0 + x1) / 2, y: gy + 9, z: (z0 + z1) / 2 });
    }
  }
  // Odd corners of the side zones: crate stacks and benches for cover.
  for (const [x, z] of [[20, 40], [20, 86], [m(20), 40], [m(20), 86], [40, 20], [86, 20], [40, m(20)], [86, m(20)]]) clutter(w, r, x, gy + 1, z, 4);
  for (const [x, z] of [[33, 33], [m(33), 33], [33, m(33)], [m(33), m(33)]]) { lampPost(w, x, gy + 1, z, 'e'); }

  // ---------------------------------------------------------------- finish
  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'temple', landmark: true, bridges: 3, stairs: 2, pieces: { stalls: 2, yard: 2, watch: 2, plaza: 1, parking: 1, lookout: 1 } }));
  fence(w, 0);
  fence(w, 4);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}
