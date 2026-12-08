// MOSSGATE QUARTER: an old canal town of timber houses you can go inside.
// Green-plank and terracotta row houses with attics, stairs, ladders and
// furniture line cobbled lanes; plank bridges cross the back alleys at the
// first floor; a canal splits the quarter with four bridges; the market
// square has stalls, a well and a tall clock tower; the canal-side tavern
// has a balcony and a roof terrace. Zombies crawl out of the warehouse
// cellar in the north-west and the old mill in the south-east.
import { B, BLOCKS, DIR, fill, clear, walls, ring, pattern, flight, ladder, line, pillar, lampPost, tableSet, clutter, webs, building, furnishHome, fence, settle, pick } from './kit.js';
import { dressInfection } from './dress.js';
import { tree } from '../../game/worldgen.js';

const WALLS = [B.GREEN_PLANKS, B.TERRACOTTA_BRICKS, B.GREEN_PLANKS, B.WHITE_BRICKS, B.GREEN_PLANKS, B.TERRACOTTA_BRICKS, B.PLANKS, B.SANDSTONE];
const TRIMS = [B.OAK_LOG, B.LOG_DARK, B.PLANKS_DARK, B.LOG_DARK];
const ROOFS = [B.ROOF, B.TERRACOTTA_BRICKS, B.PLANKS_DARK, B.DARK_STONE, B.ROOF];

export default {
  id: 'quarter',
  name: 'Mossgate Quarter',
  sky: 'day',
  fog: [60, 170],
  build,
};

function build(w, r) {
  const N = w.sx, M = N - 1, gy = 6;
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);
  fill(w, 0, gy, 0, M, gy, M, B.LOAM);
  const posts = [], spawns = [], zombieRooms = [];

  // ---------------------------------------------------------------- town wall
  for (let i = 0; i <= M; i++) for (let t = 0; t <= 2; t++) for (let y = gy + 1; y <= gy + 7; y++) {
    if (y === gy + 7 && (i % 2 || t !== 0)) continue;
    const id = y === gy + 6 ? B.POLISHED : (i * 3 + y) % 7 === 0 ? B.BRICKS_MOSSY : B.COBBLE;
    w.put(i, y, t, id); w.put(i, y, M - t, id); w.put(t, y, i, id); w.put(M - t, y, i, id);
  }

  // ---------------------------------------------------------------- streets
  const lanesZ = [[26, 29], [52, 55], [76, 79], [100, 103]];
  const laneX = [[28, 31], [98, 101]];
  const inR = (v, [a, b]) => v >= a && v <= b;
  const isLane = (x, z) => lanesZ.some((l) => inR(z, l)) || laneX.some((l) => inR(x, l));
  for (let z = 3; z <= M - 3; z++) for (let x = 3; x <= M - 3; x++) {
    if (isLane(x, z)) w.put(x, gy, z, (x * 5 + z * 3) % 9 === 0 ? B.GRAVEL : (x + z) % 3 ? B.COBBLE : B.STONE_TILES);
    else w.put(x, gy, z, (x * 7 + z * 11) % 13 === 0 ? B.MOSS : B.PATH);
  }
  // Canal x 60..67 with cobble quays.
  const CX0 = 60, CX1 = 67;
  for (let z = 3; z <= M - 3; z++) {
    for (let x = 55; x <= 72; x++) w.put(x, gy, z, x >= CX0 && x <= CX1 ? B.AIR : (x === 59 || x === 68) ? B.POLISHED : (x + z) % 2 ? B.COBBLE : B.STONE_TILES);
    for (let x = CX0; x <= CX1; x++) { w.put(x, gy - 3, z, B.GRAVEL); w.put(x, gy - 2, z, B.WATER); w.put(x, gy - 1, z, B.WATER); w.put(x, gy, z, B.AIR); }
    w.put(CX0 - 1, gy - 1, z, B.COBBLE); w.put(CX0 - 1, gy - 2, z, B.COBBLE); w.put(CX1 + 1, gy - 1, z, B.COBBLE); w.put(CX1 + 1, gy - 2, z, B.COBBLE);
    // Railing along both quays except at bridges and ladder spots.
    const bridge = lanesZ.some((l) => inR(z, l));
    if (!bridge && z % 23 !== 11) { w.put(59, gy + 1, z, B.FENCE); w.put(68, gy + 1, z, B.FENCE); }
    if (z % 23 === 11) { ladder(w, CX0, z, gy - 2, gy, 'e'); ladder(w, CX1, z, gy - 2, gy, 'w'); }
    if (z % 12 === 6 && !bridge) { lampPost(w, 57, gy + 1, z, 'e'); lampPost(w, 70, gy + 1, z, 'w'); }
  }
  // Bridges (wooden decks with fence rails and lanterns).
  for (const [a, b] of lanesZ) {
    for (let z = a; z <= b; z++) for (let x = CX0; x <= CX1; x++) w.put(x, gy, z, z === a || z === b ? B.PLANKS_DARK : B.PLANKS);
    for (let x = CX0; x <= CX1; x++) { w.put(x, gy + 1, a, B.FENCE); w.put(x, gy + 1, b, B.FENCE); }
    w.put(CX0, gy + 2, a, B.FENCE); w.put(CX0, gy + 3, a, B.LANTERN_HANG + 0);
    w.put(CX1, gy + 2, b, B.FENCE); w.put(CX1, gy + 3, b, B.LANTERN_HANG + 0);
  }
  // Moored boats (barrels and crates on plank rafts) for flavour.
  for (const z of [14, 42, 90, 114]) { fill(w, CX0 + 2, gy - 1, z, CX0 + 4, gy - 1, z + 4, B.PLANKS_DARK); w.put(CX0 + 3, gy, z + 1, B.BARREL); w.put(CX0 + 3, gy, z + 3, B.CRATE_SMALL); }

  // ---------------------------------------------------------------- blocks of row houses
  const xs = [[3, 27], [32, 54], [73, 97], [102, M - 3]];
  const zs = [[3, 25], [30, 51], [56, 75], [80, 99], [104, M - 3]];
  const special = (xi, zi) => (xi === 1 && zi === 0) ? 'warehouse' : (xi === 1 && zi === 2) ? 'tavern' : (xi === 2 && zi === 2) ? 'market' : (xi === 3 && zi === 4) ? 'mill' : (xi === 0 && zi === 2) ? 'garden' : null;
  const flats = [];
  for (let xi = 0; xi < xs.length; xi++) for (let zi = 0; zi < zs.length; zi++) {
    const [x0, x1] = xs[xi], [z0, z1] = zs[zi];
    const kind = special(xi, zi);
    if (kind === 'warehouse') { zombieRooms.push(warehouse(w, r, x0, z0, x1, z1, gy, posts)); continue; }
    if (kind === 'tavern') { tavern(w, r, x0, z0, x1, z1, gy, posts); continue; }
    if (kind === 'market') { market(w, r, x0, z0, x1, z1, gy, posts, spawns); continue; }
    if (kind === 'mill') { zombieRooms.push(mill(w, r, x0, z0, x1, z1, gy, posts)); continue; }
    if (kind === 'garden') { garden(w, r, x0, z0, x1, z1, gy, posts); continue; }
    rowBlock(w, r, x0, z0, x1, z1, gy, posts, flats);
  }
  // Trees and benches dotted along the quays.
  for (const z of [36, 66, 88, 118]) { tree(w, 56, gy + 1, z, r, { h: 4 }); tree(w, 71, gy + 1, z, r, { h: 4 }); }

  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'medieval', landmark: true, bridges: 3, stairs: 2, pieces: { stalls: 2, plaza: 1, parking: 1, watch: 1, yard: 2, lookout: 1 } }));
  fence(w, 0);
  const zsp = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, spawns: settle(w, spawns), zombieSpawns: settle(w, zsp), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}

// Two rows of houses back to back: the north row faces the north lane, the
// south row faces the south lane, with a back alley between them.
function rowBlock(w, r, x0, z0, x1, z1, gy, posts, flats) {
  const depth = z1 - z0 + 1;
  const back = depth >= 18;
  const rowD = back ? Math.floor((depth - 3) / 2) : depth;
  const rows = back ? [{ za: z0, zb: z0 + rowD - 1, front: 'n' }, { za: z1 - rowD + 1, zb: z1, front: 's' }] : [{ za: z0, zb: z1, front: z0 > 60 ? 's' : 'n' }];
  const alley = back ? [z0 + rowD, z1 - rowD] : null;
  if (alley) for (let z = alley[0]; z <= alley[1]; z++) for (let x = x0; x <= x1; x++) w.put(x, gy, z, (x + z) % 4 ? B.PATH : B.GRAVEL);
  const houses = [];
  for (const row of rows) {
    let x = x0;
    while (x <= x1 - 5) {
      let wd = 7 + Math.floor(r() * 5);
      if (x1 - (x + wd - 1) < 6) wd = x1 - x + 1;           // last house takes the rest
      const hx0 = x, hx1 = Math.min(x1, x + wd - 1);
      const gap = r() < 0.35 ? 1 : 0;                      // sometimes a passage between houses
      const floors = 2 + (r() < 0.45 ? 1 : 0);
      const flat = r() < 0.22;
      const wall = pick(r, WALLS);
      const trim = pick(r, TRIMS);
      const fz = row.front === 'n' ? row.za : row.zb, bz = row.front === 'n' ? row.zb : row.za;
      const doorX = hx0 + 2 + Math.floor(r() * Math.max(1, hx1 - hx0 - 4));
      const doors = [[doorX, fz]];
      if (alley) doors.push([hx0 + Math.floor((hx1 - hx0) / 2), bz]);
      const b = building(w, r, {
        x0: hx0, z0: row.za, x1: hx1 - gap, z1: row.zb, y: gy, floors, fh: 5, wall, trim, floor: pick(r, [B.PLANKS_DARK, B.PLANKS]),
        window: B.PANE, windowEvery: 3, roof: flat ? 'flat' : 'gable', gableAxis: 'x', roofMat: flat ? B.PLANKS_DARK : pick(r, ROOFS), parapet: trim, rail: B.FENCE,
        doors, attic: !flat, webs: 0.45, furnish: furnishHome, overhang: 0,
      });
      houses.push({ x0: hx0, x1: hx1 - gap, za: row.za, zb: row.zb, front: row.front, floors, b });
      posts.push(...b.posts);
      if (b.attic) posts.push({ x: (hx0 + hx1) / 2, y: b.attic.y + 1, z: (row.za + row.zb) / 2 });
      if (flat) flats.push({ x0: hx0, x1: hx1 - gap, z0: row.za, z1: row.zb, y: b.roofY + 1 });
      // Window boxes and a door lantern on the front.
      const out = row.front === 'n' ? -1 : 1;
      // Little plank awning over the front door with a lantern under it.
      for (let k = -1; k <= 1; k++) if (w.get(doorX + k, gy + 4, fz + out) === B.AIR) w.put(doorX + k, gy + 4, fz + out, B.SLAB_PLANK);
      w.put(doorX + 1, gy + 3, fz + out, B.LANTERN_HANG);
      if (r() < 0.6) for (let k = 0; k < 2; k++) { const wx = hx0 + 2 + k * 3; if (wx < hx1 - 1 && w.get(wx, gy + 7, fz) === B.PANE) w.put(wx, gy + 6, fz + out, B.HEDGE); }
      // A front step bench or barrels.
      if (r() < 0.5 && w.get(doorX - 2, gy + 1, fz + out) === B.AIR) w.put(doorX - 2, gy + 1, fz + out, r() < 0.5 ? B.BARREL : B.CRATE_SMALL);
      x = hx1 + 1;
    }
  }
  // First-floor plank bridges across the back alley between facing houses.
  if (alley) {
    const north = houses.filter((h) => h.front === 'n'), south = houses.filter((h) => h.front === 's');
    let made = 0;
    for (const a of north) for (const b of south) {
      const lo = Math.max(a.x0, b.x0) + 1, hi = Math.min(a.x1, b.x1) - 1;
      if (hi - lo < 1 || made >= 2 || r() < 0.4) continue;
      const y = gy + 5;
      // Land on real floor inside both houses: not over a stairwell, ladder or door spot.
      const okEnd = (h, z) => !h.b.keep.has(`${bx},${z}`) && w.solidAt(bx, y, z);
      let bx = null;
      const mid = Math.floor((lo + hi) / 2);
      for (let k = 0; k <= hi - lo && bx === null; k++) for (const c of [mid + k, mid - k]) {
        if (c < lo || c > hi || bx !== null) continue;
        const ka = a.b.keep.has(`${c},${a.zb - 1}`), kb = b.b.keep.has(`${c},${b.za + 1}`);
        if (!ka && !kb && w.solidAt(c, y, a.zb - 1) && w.solidAt(c, y, b.za + 1)) bx = c;
      }
      if (bx === null || !okEnd(a, a.zb - 1)) continue;
      // Clear furniture from the landing spots.
      for (const z of [a.zb - 1, b.za + 1]) for (let h = 1; h <= 2; h++) if (w.get(bx, y + h, z) !== B.AIR && !BLOCKS[w.get(bx, y + h, z)]?.climbable) w.put(bx, y + h, z, B.AIR);
      for (let z = a.zb; z <= b.za; z++) {
        w.put(bx, y, z, B.PLANKS); w.put(bx, y + 1, z, B.AIR); w.put(bx, y + 2, z, B.AIR);
        if (z > a.zb && z < b.za) { w.put(bx - 1, y + 1, z, B.FENCE); w.put(bx + 1, y + 1, z, B.FENCE); w.put(bx - 1, y, z, B.PLANKS_DARK); w.put(bx + 1, y, z, B.PLANKS_DARK); }
      }
      posts.push({ x: bx + 0.5, y: y + 1, z: (a.zb + b.za) / 2 + 0.5 });
      made++;
    }
    // Alley clutter.
    // Alley clutter (never in front of a back door).
    for (let k = 0; k < 3; k++) {
      const x = x0 + 2 + Math.floor(r() * (x1 - x0 - 4));
      const door = [x - 1, x, x + 1].some((xx) => w.get(xx, gy + 1, alley[0] - 1) === B.AIR || w.get(xx, gy + 1, alley[1] + 1) === B.AIR);
      if (!door) clutter(w, r, x, gy + 1, alley[0], 1);
    }
  }
}

// North-west: the warehouse (zombie cellar) and the docks.
function warehouse(w, r, x0, z0, x1, z1, gy, posts) {
  const X0 = x0 + 1, X1 = x1 - 1, Z0 = z0 + 1, Z1 = z1 - 3;
  const H = 9;
  fill(w, X0, gy, Z0, X1, gy, Z1, B.STONE_TILES);
  walls(w, X0, gy + 1, Z0, X1, gy + H, Z1, B.PLANKS_DARK);
  clear(w, X0 + 1, gy + 1, Z0 + 1, X1 - 1, gy + H, Z1 - 1);
  for (let x = X0; x <= X1; x += 4) for (let y = gy + 1; y <= gy + H; y++) { w.put(x, y, Z0, B.LOG_DARK); w.put(x, y, Z1, B.LOG_DARK); }
  for (let z = Z0; z <= Z1; z += 4) for (let y = gy + 1; y <= gy + H; y++) { w.put(X0, y, z, B.LOG_DARK); w.put(X1, y, z, B.LOG_DARK); }
  // Gable roof with an attic.
  fill(w, X0 + 1, gy + H, Z0 + 1, X1 - 1, gy + H, Z1 - 1, B.PLANKS);
  slateRoof(w, X0, gy + H, Z0, X1, Z1);
  // Catwalk ring at +5 with fence rails, ladders.
  for (let z = Z0 + 1; z <= Z1 - 1; z++) for (let x = X0 + 1; x <= X1 - 1; x++) {
    const edge = x <= X0 + 2 || x >= X1 - 2 || z <= Z0 + 2 || z >= Z1 - 2;
    if (edge) w.put(x, gy + 5, z, B.PLANKS);
  }
  for (let x = X0 + 3; x <= X1 - 3; x++) { w.put(x, gy + 6, Z0 + 3, B.FENCE); w.put(x, gy + 6, Z1 - 3, B.FENCE); }
  for (let z = Z0 + 3; z <= Z1 - 3; z++) { w.put(X0 + 3, gy + 6, z, B.FENCE); w.put(X1 - 3, gy + 6, z, B.FENCE); }
  ladder(w, X1 - 1, Z1 - 3, gy + 1, gy + 5, 'w');
  ladder(w, X1 - 1, Z0 + 3, gy + 1, gy + 5, 'w');
  // Doors: big cargo door to the canal (east), a door to the lane (south).
  for (let z = Z0 + 6; z <= Z0 + 9; z++) for (let y = gy + 1; y <= gy + 4; y++) w.put(X1, y, z, B.AIR);
  for (let y = gy + 1; y <= gy + 3; y++) { w.put(X0 + 6, y, Z1, B.AIR); w.put(X0 + 7, y, Z1, B.AIR); }
  // Crate stacks as cover.
  for (const [cx, cz] of [[X0 + 6, Z0 + 5], [X0 + 12, Z0 + 10], [X0 + 7, Z0 + 12], [X1 - 7, Z0 + 5]]) {
    fill(w, cx, gy + 1, cz, cx + 1, gy + 2, cz + 1, B.CRATE); w.put(cx, gy + 3, cz, B.CRATE_SMALL);
  }
  for (let x = X0 + 4; x <= X1 - 4; x += 5) w.put(x, gy + H - 1, Math.floor((Z0 + Z1) / 2), B.LANTERN_HANG);
  webs(w, r, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, gy + H, 1);
  // The cellar room (zombie spawn) in the north-west corner, two exits.
  const cx0 = X0 + 1, cz0 = Z0 + 1, cx1 = X0 + 9, cz1 = Z0 + 7;
  walls(w, cx0 - 1, gy + 1, cz0 - 1, cx1 + 1, gy + 4, cz1 + 1, B.DARK_STONE);
  clear(w, cx0, gy + 1, cz0, cx1, gy + 3, cz1);
  fill(w, cx0, gy + 4, cz0, cx1, gy + 4, cz1, B.DARK_STONE);
  fill(w, cx0, gy, cz0, cx1, gy, cz1, B.DARK_STONE);
  for (let y = gy + 1; y <= gy + 2; y++) { w.put(cx1 + 1, y, cz0 + 3, B.AIR); w.put(cx1 + 1, y, cz0 + 4, B.AIR); w.put(cx0 + 4, y, cz1 + 1, B.AIR); w.put(cx0 + 5, y, cz1 + 1, B.AIR); }
  for (const [x, z] of [[cx0, cz0], [cx1, cz0], [cx0, cz1]]) { w.put(x, gy + 3, z, B.COBWEB); }
  w.put(cx0, gy + 1, cz1, B.BARREL); w.put(cx1, gy + 1, cz1, B.BARREL);
  w.put(Math.floor((cx0 + cx1) / 2), gy + 3, Math.floor((cz0 + cz1) / 2), B.LANTERN_HANG);
  // Zombie hatch: a ladder from the cellar up through its roof to the catwalk.
  ladder(w, X0 + 1, Z0 + 3, gy + 1, gy + 5, 'e');
  // Docks between the warehouse and the canal / lane.
  for (let z = Z1 + 1; z <= z1; z++) for (let x = x0; x <= x1; x++) w.put(x, gy, z, (x + z) % 3 ? B.PLANKS_DARK : B.PLANKS);
  clutter(w, r, X1 - 3, gy + 1, Z1 + 1, 4); clutter(w, r, X0 + 2, gy + 1, Z1 + 1, 3);
  // A little crane by the canal.
  for (let y = gy + 1; y <= gy + 7; y++) w.put(x1, y, Z0 + 3, B.FENCE);
  for (let x = x1; x <= x1 + 4; x++) w.put(x, gy + 8, Z0 + 3, B.PLANKS_DARK);
  w.put(x1 + 4, gy + 7, Z0 + 3, B.FENCE); w.put(x1 + 4, gy + 6, Z0 + 3, B.ROPE_COIL);
  posts.push({ x: X0 + 2, y: gy + 6, z: Z1 - 2 }, { x: X1 - 2, y: gy + 6, z: Z0 + 10 });
  return { x0: cx0, z0: cz0, x1: cx1, z1: cz1, y: gy + 1 };
}

function slateRoof(w, x0, y, z0, x1, z1) {
  // Ridge along x, dark slate roof, plank gable ends.
  const span = z1 - z0;
  for (let k = 0; k <= Math.ceil(span / 2); k++) {
    const yy = y + 1 + k, za = z0 - 1 + k, zb = z1 + 1 - k;
    if (za > zb) break;
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      w.put(x, yy, za, B.DARK_STONE); w.put(x, yy, zb, B.DARK_STONE);
      if (k > 0) for (let z = za + 1; z < zb; z++) if (x === x0 || x === x1) w.put(x, yy, z, B.PLANKS_DARK);
    }
  }
}

// Canal-side tavern: three floors, bar counter, balcony, roof terrace.
function tavern(w, r, x0, z0, x1, z1, gy, posts) {
  const X0 = x0 + 1, X1 = x1 - 1, Z0 = z0 + 1, Z1 = z1 - 1;
  const b = building(w, r, {
    x0: X0, z0: Z0, x1: X1, z1: Z1, y: gy, floors: 3, fh: 5, wall: B.TERRACOTTA_BRICKS, trim: B.LOG_DARK, floor: B.PLANKS_DARK, window: B.PANE, windowEvery: 3,
    roof: 'flat', parapet: B.LOG_DARK, rail: B.FENCE, roofMat: B.PLANKS, doors: [[X0 + 5, Z0], [X1, Z0 + 8], [X0 + 5, Z1]], webs: 0.4,
    furnish: (ww, room) => {
      const { x0: a0, z0: b0, x1: a1, z1: b1, y } = room;
      if (y === gy) {
        // Bar counter along the west wall with barrels behind.
        for (let z = b0 + 3; z <= b1 - 4; z++) { ww.put(a0 + 2, y + 1, z, B.TABLE); if (z % 2) ww.put(a0, y + 1, z, B.BARREL); }
        for (let z = b0 + 4; z <= b1 - 5; z += 2) ww.put(a0 + 3, y + 1, z, B.CHAIR + 1);
      }
      for (let x = a0 + 6; x <= a1 - 3; x += 4) for (let z = b0 + 3; z <= b1 - 4; z += 4) if (!room.keep.has(`${x},${z}`)) tableSet(ww, x, y + 1, z, ['e', 'w', 'n', 's']);
      clutter(ww, r, a1 - 1, y + 1, b1 - 1, 2);
    },
  });
  // Balcony over the canal side (east) on the 2nd floor with a door.
  for (let z = Z0 + 4; z <= Z1 - 4; z++) { w.put(X1 + 1, gy + 5, z, B.PLANKS_DARK); w.put(X1 + 2, gy + 5, z, B.PLANKS_DARK); w.put(X1 + 2, gy + 6, z, B.FENCE); }
  w.put(X1 + 1, gy + 6, Z0 + 3, B.FENCE); w.put(X1 + 2, gy + 6, Z0 + 3, B.FENCE); w.put(X1 + 1, gy + 6, Z1 - 3, B.FENCE); w.put(X1 + 2, gy + 6, Z1 - 3, B.FENCE);
  for (const z of [Z0 + 6, Z1 - 6]) { w.put(X1, gy + 6, z, B.AIR); w.put(X1, gy + 7, z, B.AIR); }
  for (let z = Z0 + 5; z <= Z1 - 5; z += 4) w.put(X1 + 1, gy + 8, z, B.LANTERN_HANG);
  // Sign-ish awning over the front door.
  for (let x = X0 + 3; x <= X0 + 7; x++) { w.put(x, gy + 4, Z0 - 1, B.SLAB_PLANK); }
  posts.push(...b.posts, { x: X1 + 1.5, y: gy + 6, z: (Z0 + Z1) / 2 }, { x: X0 + 3, y: b.roofY + 1, z: Z0 + 3 });
}

// Market square with stalls, a well and the clock tower.
function market(w, r, x0, z0, x1, z1, gy, posts, spawns) {
  pattern(w, x0, gy, z0, x1, z1, (x, z) => ((x + z) % 2 ? B.STONE_TILES : B.COBBLE));
  const cx = Math.floor((x0 + x1) / 2) - 3, cz = Math.floor((z0 + z1) / 2);
  // Well.
  ring(w, cx - 1, gy + 1, cz - 1, cx + 2, cz + 2, B.COBBLE);
  fill(w, cx, gy - 1, cz, cx + 1, gy, cz + 1, B.WATER);
  for (const [x, z] of [[cx - 1, cz - 1], [cx + 2, cz - 1], [cx - 1, cz + 2], [cx + 2, cz + 2]]) { w.put(x, gy + 2, z, B.FENCE); w.put(x, gy + 3, z, B.FENCE); }
  fill(w, cx - 1, gy + 4, cz - 1, cx + 2, gy + 4, cz + 2, B.SLAB_PLANK);
  w.put(cx, gy + 3, cz, B.ROPE_COIL);
  // Stalls with cloth roofs.
  const stall = (sx, sz, col) => {
    for (const [px, pz] of [[sx, sz], [sx + 3, sz], [sx, sz + 2], [sx + 3, sz + 2]]) for (let y = gy + 1; y <= gy + 3; y++) w.put(px, y, pz, B.FENCE);
    fill(w, sx, gy + 4, sz, sx + 3, gy + 4, sz + 2, col);
    w.put(sx + 1, gy + 1, sz + 1, B.TABLE); w.put(sx + 2, gy + 1, sz + 1, B.TABLE);
    w.put(sx + 1, gy + 2, sz + 1, pick(r, [B.PUMPKIN, B.MELON, B.HAY, B.CRATE_SMALL]));
  };
  stall(x0 + 2, z0 + 2, B.FLUFF + 0); stall(x0 + 9, z0 + 2, B.FLUFF + 3); stall(x0 + 2, z1 - 4, B.FLUFF + 2); stall(x0 + 9, z1 - 4, B.FLUFF + 1);
  clutter(w, r, x0 + 15, gy + 1, z0 + 2, 4); clutter(w, r, x0 + 15, gy + 1, z1 - 3, 3);
  // Clock tower on the east side of the square.
  const tx0 = x1 - 7, tz0 = cz - 3, tx1 = x1 - 1, tz1 = cz + 3;
  const t = building(w, r, { x0: tx0, z0: tz0, x1: tx1, z1: tz1, y: gy, floors: 5, fh: 5, wall: B.WHITE_BRICKS, trim: B.LOG_DARK, floor: B.PLANKS_DARK, window: B.PANE, windowEvery: 3, roof: 'flat', parapet: B.LOG_DARK, rail: B.FENCE, roofMat: B.PLANKS_DARK, doors: [[tx0, cz]], stairs: false, webs: 0.6 });
  // Clock faces near the top on all four sides.
  const ty = gy + 22;
  for (const [x, z] of [[Math.floor((tx0 + tx1) / 2), tz0], [Math.floor((tx0 + tx1) / 2), tz1]]) { w.put(x, ty, z, B.LANTERN); w.put(x - 1, ty, z, B.YELLOW_TRIM); w.put(x + 1, ty, z, B.YELLOW_TRIM); w.put(x, ty + 1, z, B.YELLOW_TRIM); w.put(x, ty - 1, z, B.YELLOW_TRIM); }
  for (const x of [tx0, tx1]) { w.put(x, ty, cz, B.LANTERN); w.put(x, ty, cz - 1, B.YELLOW_TRIM); w.put(x, ty, cz + 1, B.YELLOW_TRIM); w.put(x, ty + 1, cz, B.YELLOW_TRIM); w.put(x, ty - 1, cz, B.YELLOW_TRIM); }
  // Pointed cap over the lookout (on posts, so the roof stays open).
  for (const [x, z] of [[tx0, tz0], [tx1, tz0], [tx0, tz1], [tx1, tz1]]) for (let y = t.roofY + 1; y <= t.roofY + 3; y++) w.put(x, y, z, B.LOG_DARK);
  for (let k = 0; k <= 3; k++) ring(w, tx0 - 1 + k, t.roofY + 4 + k, tz0 - 1 + k, tx1 + 1 - k, tz1 + 1 - k, B.DARK_STONE);
  w.put(Math.floor((tx0 + tx1) / 2), t.roofY + 8, cz, B.DARK_STONE);
  posts.push(...t.posts);
  // Benches + lamps.
  lampPost(w, x0 + 1, gy + 1, cz, 'e'); lampPost(w, x1 - 9, gy + 1, z0 + 1, 'w'); lampPost(w, x1 - 9, gy + 1, z1 - 1, 'w');
  for (let i = 0; i < 12; i++) spawns.push({ x: cx + 0.5 + Math.cos(i / 12 * Math.PI * 2) * 6, y: gy + 1, z: cz + 0.5 + Math.sin(i / 12 * Math.PI * 2) * 6, yaw: -i / 12 * Math.PI * 2 - Math.PI / 2 });
}

// A walled kitchen garden with a greenhouse.
function garden(w, r, x0, z0, x1, z1, gy, posts) {
  pattern(w, x0, gy, z0, x1, z1, (x, z) => (z % 3 === 0 ? B.PATH : B.TURF));
  ring(w, x0, gy + 1, z0, x1, z1, B.HEDGE);
  for (const z of [z0, z1]) for (const x of [x0 + 6, x0 + 7, x1 - 6, x1 - 7]) w.put(x, gy + 1, z, B.AIR);
  for (const x of [x1]) for (const z of [z0 + 9, z0 + 10]) w.put(x, gy + 1, z, B.AIR);
  // Crop rows (hay, pumpkins, melons) as low cover.
  for (let z = z0 + 2; z <= z1 - 2; z += 3) for (let x = x0 + 2; x <= x0 + 10; x++) if (r() < 0.55) w.put(x, gy + 1, z, pick(r, [B.TALL_GRASS, B.PUMPKIN, B.MELON, B.FERN, B.HAY]));
  // Greenhouse: glass panes on a plank frame, two doors.
  const gx0 = x0 + 13, gx1 = x1 - 2, gz0 = z0 + 3, gz1 = z1 - 3;
  fill(w, gx0, gy, gz0, gx1, gy, gz1, B.PLANKS);
  walls(w, gx0, gy + 1, gz0, gx1, gy + 4, gz1, B.PANE);
  for (let x = gx0; x <= gx1; x += 3) for (let y = gy + 1; y <= gy + 4; y++) { w.put(x, y, gz0, B.PLANKS_DARK); w.put(x, y, gz1, B.PLANKS_DARK); }
  fill(w, gx0, gy + 5, gz0, gx1, gy + 5, gz1, B.PANE);
  ring(w, gx0, gy + 5, gz0, gx1, gz1, B.PLANKS_DARK);
  for (let y = gy + 1; y <= gy + 2; y++) { w.put(gx0, y, Math.floor((gz0 + gz1) / 2), B.AIR); w.put(gx1, y, Math.floor((gz0 + gz1) / 2), B.AIR); }
  for (let z = gz0 + 2; z <= gz1 - 2; z += 3) { w.put(gx0 + 2, gy + 1, z, B.TABLE); w.put(gx1 - 2, gy + 1, z, B.TABLE); w.put(gx0 + 2, gy + 2, z, B.FLOWER_RED); }
  tree(w, x0 + 4, gy + 1, z1 - 3, r, { h: 5 });
  posts.push({ x: x0 + 6, y: gy + 1, z: z0 + 5 });
}

// South-east: the old mill (second zombie spawn) by a pond.
function mill(w, r, x0, z0, x1, z1, gy, posts) {
  const X0 = x0 + 2, X1 = x0 + 14, Z0 = z0 + 2, Z1 = z0 + 12;
  fill(w, X0, gy, Z0, X1, gy, Z1, B.COBBLE);
  walls(w, X0, gy + 1, Z0, X1, gy + 4, Z1, B.COBBLE);
  walls(w, X0, gy + 5, Z0, X1, gy + 9, Z1, B.PLANKS_DARK);
  for (const [x, z] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]]) for (let y = gy + 1; y <= gy + 9; y++) w.put(x, y, z, B.LOG_DARK);
  clear(w, X0 + 1, gy + 1, Z0 + 1, X1 - 1, gy + 9, Z1 - 1);
  fill(w, X0 + 1, gy + 5, Z0 + 1, X1 - 1, gy + 5, Z1 - 1, B.PLANKS);
  slateRoof(w, X0, gy + 9, Z0, X1, Z1);
  // Ground floor: the zombie room, two doors (west to the lane, north to the yard).
  for (let y = gy + 1; y <= gy + 3; y++) { w.put(X0, y, Z0 + 5, B.AIR); w.put(X0, y, Z0 + 6, B.AIR); w.put(X0 + 6, y, Z0, B.AIR); w.put(X0 + 7, y, Z0, B.AIR); }
  for (const [x, z] of [[X0 + 1, Z0 + 1], [X1 - 1, Z0 + 1], [X1 - 1, Z1 - 1]]) w.put(x, gy + 4, z, B.COBWEB);
  w.put(X1 - 1, gy + 1, Z1 - 1, B.BARREL); w.put(X1 - 2, gy + 1, Z1 - 1, B.CRATE_SMALL);
  w.put(Math.floor((X0 + X1) / 2), gy + 4, Math.floor((Z0 + Z1) / 2), B.LANTERN_HANG);
  // Upper floor reached by an outside stair on the north wall.
  flight(w, X1 - 1, gy + 1, Z0 - 1, 'w', 5, B.STAIRS_PLANK, B.COBBLE, gy + 1, 1);
  for (let y = gy + 6; y <= gy + 7; y++) w.put(X1 - 6, y, Z0, B.AIR);
  w.put(X1 - 6, gy + 5, Z0 - 1, B.PLANKS_DARK);
  webs(w, r, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, gy + 10, 1);
  clutter(w, r, X0 + 2, gy + 6, Z1 - 2, 4);
  for (let z = Z0 + 3; z <= Z1 - 3; z += 3) w.put(X0, gy + 7, z, B.PANE);
  // Water wheel on the east wall (decorative, logs + planks).
  for (let k = -3; k <= 3; k++) { w.put(X1 + 1, gy + 4 + k, Z0 + 6, B.PLANKS_DARK); w.put(X1 + 1, gy + 4, Z0 + 6 + k, B.PLANKS_DARK); }
  w.put(X1 + 1, gy + 4, Z0 + 6, B.LOG_DARK);
  // Mill pond.
  fill(w, X1 + 2, gy - 1, Z0 + 1, x1 - 2, gy, Z1, B.WATER);
  ring(w, X1 + 2, gy + 1, Z0, x1 - 1, Z1 + 1, B.FENCE);
  for (let z = Z1 + 3; z <= z1 - 1; z += 4) tree(w, x0 + 3 + ((z * 7) % 9), gy + 1, z, r, { h: 5, log: B.LOG_DARK, leaf: B.OAK_LEAF });
  posts.push({ x: X0 + 4, y: gy + 6, z: Z0 + 3 });
  void DIR; void line; void pillar;
  return { x0: X0 + 1, z0: Z0 + 1, x1: X1 - 1, z1: Z1 - 1, y: gy + 1 };
}
