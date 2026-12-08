// ASHFORD BLOCKS: a dense modern city quarter. Two crossing streets (asphalt,
// yellow lane marks, pavement with curbs, lamps, benches, bus shelters,
// barricades) split it into three apartment quarters and a construction
// site. Apartments are 3-4 storeys of dark brick, red brick or yellow brick
// with trim columns, ledges, balconies, partitioned flats you can walk
// into, stairwells, rooftop ladders, roof clutter and rooftop bridges.
// Alleys hold dumpsters, crates, fire escapes, cobwebs and hanging vines.
// The site has a half-built concrete tower with scaffolding and a tall
// red-and-white crane whose jib is a last-stand perch. Players wait in a
// sealed basement lobby (beams, steel crates, cobwebs); zombies start in
// two metro entrances at opposite corners.
import { B, FACE, fill, clear, walls, ring, ladder, line, building, fence, settle, pick, furnishHome, flight } from './kit.js';
import { dressInfection } from './dress.js';

export default { id: 'city', name: 'Ashford Blocks', sky: 'sunset', fog: [55, 180], build };

const WALLS = [
  { wall: B.DARK_BRICKS, trim: B.POLISHED_DARK, ledge: B.SLAB_POLISHED_DARK },
  { wall: B.RED_BRICK, trim: B.DARK_BRICKS, ledge: B.SLAB_DARK_BRICK },
  { wall: B.CBRICK_YELLOW, trim: B.CBRICK_BROWN, ledge: B.SLAB_SMOOTH_STONE },
  { wall: B.BASALT_BRICKS, trim: B.BASALT_POLISHED, ledge: B.SLAB_BASALT },
  { wall: B.CBRICK_LIGHT_GRAY, trim: B.CONCRETE_GRAY, ledge: B.SLAB_CONCRETE_GRAY },
  { wall: B.CBRICK_WHITE, trim: B.RED_BRICK, ledge: B.SLAB_RED_BRICK },
];

// ------------------------------------------------------------ shared city kit

// Street along x (z0..z0+15) or z: 3 sidewalk, 10 road with yellow dashes.
export function street(w, gy, axis, a0, from, to) {
  for (let t = from; t <= to; t++) for (let k = 0; k < 16; k++) {
    const x = axis === 'x' ? t : a0 + k, z = axis === 'x' ? a0 + k : t;
    let id;
    if (k <= 2 || k >= 13) id = k === 2 || k === 13 ? B.SMOOTH_STONE : B.PAVEMENT;
    else id = (k === 7 || k === 8) && ((t >> 1) % 3 !== 0) ? B.CONCRETE_YELLOW : B.ASPHALT;
    w.put(x, gy, z, id);
  }
}

// An apartment block on top of kit.building: partitioned flats, trim
// columns, floor ledges, balconies on the `front` side, vines, roof clutter.
export function apartment(w, r, o) {
  const { x0, z0, x1, z1, y, floors, front } = o;
  const st = o.style;
  const fh = 5;
  const doors = o.doors;
  const b = building(w, r, {
    x0, z0, x1, z1, y, floors, fh, wall: st.wall, trim: st.trim, floor: o.floor ?? B.PARQUET, ceil: B.CONCRETE_WHITE,
    window: o.window ?? B.WINDOW_MODERN, roof: 'flat', roofMat: B.CONCRETE_GRAY, parapet: st.trim, rail: B.IRON_FENCE, stairBase: B.STAIRS_CONCRETE_GRAY,
    doors, webs: 0.25, lantern: false, windowEvery: 3,
    furnish: (ww, room) => flat(ww, room, r),
  });
  const ix0 = x0 + 1, iz0 = z0 + 1, ix1 = x1 - 1, iz1 = z1 - 1;
  // Partitions: a wall across the middle (north half split in two), doorways.
  for (const fl of b.floors) {
    const zm = Math.floor((iz0 + iz1) / 2) - 1, xm = Math.floor((ix0 + ix1) / 2);
    for (let x = ix0; x <= ix1; x++) for (let k = 1; k <= fh - 1; k++) {
      if (b.keep.has(`${x},${zm}`)) continue;
      if (Math.abs(x - (ix0 + 3)) <= 0 || Math.abs(x - (ix1 - 3)) <= 0) { if (k <= 2) continue; }
      if (ww(w, x, fl.y + k, zm)) w.put(x, fl.y + k, zm, B.CONCRETE_WHITE);
    }
    for (let z = iz0; z < zm; z++) for (let k = 1; k <= fh - 1; k++) {
      if (b.keep.has(`${xm},${z}`) || (z === iz0 + 2 && k <= 2)) continue;
      if (ww(w, xm, fl.y + k, z)) w.put(xm, fl.y + k, z, B.CONCRETE_WHITE);
    }
    w.put(xm, fl.y + fh - 1, zm + 2, B.CEILING_LIGHT);
    w.put(ix0 + 2, fl.y + fh - 1, iz0 + 2, B.CEILING_LIGHT);
    w.put(ix1 - 2, fl.y + fh - 1, iz0 + 2, B.CEILING_LIGHT);
  }
  // Ledges round the outside at each floor line.
  for (let f = 1; f < floors; f++) {
    const ly = y + f * fh;
    for (let x = x0 - 1; x <= x1 + 1; x++) for (const z of [z0 - 1, z1 + 1]) if (w.get(x, ly, z) === B.AIR) w.put(x, ly, z, st.ledge);
    for (let z = z0; z <= z1; z++) for (const x of [x0 - 1, x1 + 1]) if (w.get(x, ly, z) === B.AIR) w.put(x, ly, z, st.ledge);
  }
  // Balconies on the front.
  const [fdx, fdz] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[front];
  const along = fdx === 0;
  const fz = fdz < 0 ? z0 : z1, fx = fdx < 0 ? x0 : x1;
  for (let f = 1; f < floors; f++) {
    const fy = y + f * fh;
    for (const t of [along ? x0 + 4 : z0 + 4, along ? x1 - 6 : z1 - 6]) {
      if (r() < 0.25) continue;
      for (let k = 0; k < 3; k++) {
        const bx = along ? t + k : fx + fdx, bz = along ? fz + fdz : t + k;
        w.put(bx, fy, bz, B.SMOOTH_STONE);
        w.put(bx + fdx, fy, bz + fdz, B.SMOOTH_STONE);
        w.put(bx + fdx, fy + 1, bz + fdz, B.IRON_FENCE);
        w.put(bx, fy + 1, bz, B.AIR);
      }
      for (const e of [-1, 3]) for (const d of [1, 2]) {
        const bx = along ? t + e : fx + fdx * d, bz = along ? fz + fdz * d : t + e;
        w.put(bx, fy, bz, B.SMOOTH_STONE); w.put(bx, fy + 1, bz, B.IRON_FENCE);
      }
      // A door out from the flat.
      const dx = along ? t + 1 : fx, dz = along ? fz : t + 1;
      w.put(dx, fy + 1, dz, B.AIR); w.put(dx, fy + 2, dz, B.AIR);
      const px = along ? t + 2 : fx + fdx, pz = along ? fz + fdz : t + 2;
      if (r() < 0.5) w.put(px, fy + 1, pz, pick(r, [B.POT_TREE, B.POT_RED, B.CHAIR_OAK + FACE[front]]));
    }
  }
  // Vines down a wall (ending well above head height), roof clutter.
  for (let k = 0; k < 3; k++) {
    const side = r() < 0.5;
    const vx = side ? x0 + 2 + Math.floor(r() * (x1 - x0 - 4)) : (r() < 0.5 ? x0 - 1 : x1 + 1);
    const vz = side ? (r() < 0.5 ? z0 - 1 : z1 + 1) : z0 + 2 + Math.floor(r() * (z1 - z0 - 4));
    for (let yy = b.roofY; yy >= y + 7 + Math.floor(r() * 5); yy--) if (w.get(vx, yy, vz) === B.AIR) w.put(vx, yy, vz, B.VINE);
  }
  const ry = b.roofY + 1;
  const spots = [];
  for (let i = 0; i < 6; i++) spots.push([ix0 + 2 + Math.floor(r() * (ix1 - ix0 - 3)), iz0 + 2 + Math.floor(r() * (iz1 - iz0 - 3))]);
  for (const [sx, sz] of spots.slice(0, 2)) if (w.get(sx, ry, sz) === B.AIR && w.get(sx + 1, ry, sz) === B.AIR) { w.put(sx, ry, sz, B.VENT); w.put(sx + 1, ry, sz, B.VENT); }
  for (const [sx, sz] of spots.slice(2, 3)) if (w.get(sx, ry, sz) === B.AIR) { w.put(sx, ry, sz, B.DRUM_GRAY); w.put(sx, ry + 1, sz, B.PIPE_STEEL); }
  for (const [sx, sz] of spots.slice(3, 4)) if (w.get(sx, ry, sz) === B.AIR) for (let k = 0; k < 4; k++) w.put(sx, ry + k, sz, k === 3 ? B.LAMP_RED : B.IRON_BARS);
  for (const [sx, sz] of spots.slice(4)) if (w.get(sx, ry, sz) === B.AIR) w.put(sx, ry, sz, pick(r, [B.CRATE_STEEL, B.BARREL_DARK, B.PLANTER]));
  b.posts.push(...b.floors.map((fl) => ({ x: (ix0 + ix1) / 2 + 0.5, y: fl.y + 1, z: iz1 - 2 + 0.5 })));
  return b;
}
const ww = (w, x, y, z) => w.get(x, y, z) === B.AIR;

// A flat: sofa + TV, kitchen run, table set, shelves (keeping the stair cells free).
function flat(w, room, r) {
  furnishHome(w, room);
  const { x0, z0, x1, z1, y, keep } = room;
  const free = (x, z) => !keep.has(`${x},${z}`) && w.get(x, y + 1, z) === B.AIR && w.get(x, y + 2, z) === B.AIR && w.solidAt(x, y, z)
    && [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, c]) => w.get(x + a, y + 1, z + c) === B.AIR).length >= 2;
  const items = [[B.SOFA_GRAY, 'e'], [B.SOFA_BLUE, 'e'], [B.TV_FLAT, 'w'], [B.COUNTER, 'e'], [B.COUNTER_SINK, 'e'], [B.FRIDGE, 'e'], [B.OVEN, 'e'], [B.FLOOR_LAMP, null], [B.POT_TREE, null], [B.CUPBOARD_WALNUT, 'e'], [B.DESK_COMPUTER, 'e']];
  for (let i = 0; i < 7; i++) {
    const [id, f] = pick(r, items);
    const x = r() < 0.5 ? x0 : x1, z = z0 + 1 + Math.floor(r() * Math.max(1, z1 - z0 - 1));
    if (!free(x, z)) continue;
    const face = x === x0 ? 'e' : 'w';
    w.put(x, y + 1, z, f ? id + FACE[face] : id);
  }
}

// A tall red-and-white tower crane: 3x3 mast with a ladder up the middle,
// cab platform, jib with railings toward `dir`, counter-jib and a hook.
export function crane(w, x, z, gy, h, dir, len) {
  const top = gy + h;
  fill(w, x - 2, gy, z - 2, x + 2, gy, z + 2, B.CONCRETE_GRAY);
  for (let y = gy + 1; y <= top; y++) {
    const band = ((y - gy) >> 1) % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) w.put(x + dx, y, z + dz, band);
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0]]) w.put(x + dx, y, z + dz, (y - gy) % 4 === 0 ? band : B.IRON_BARS);
    w.put(x - 1, y, z, B.IRON_BARS);
    w.put(x, y, z, B.LADDER + FACE.e);
  }
  // Cab platform and the cab.
  fill(w, x - 2, top + 1, z - 2, x + 2, top + 1, z + 2, B.TREAD_PLATE);
  w.put(x, top + 1, z, B.LADDER + FACE.e);
  ring(w, x - 2, top + 2, z - 2, x + 2, z + 2, B.IRON_FENCE);
  const [dx, dz] = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] }[dir];
  const [sx, sz] = [dz, dx];
  for (const k of [-1, 0, 1]) w.put(x + dx * 2 + sx * k, top + 2, z + dz * 2 + sz * k, B.AIR);
  fill(w, x - dx * 2 - sx, top + 2, z - dz * 2 - sz, x - dx * 2 + sx, top + 4, z - dz * 2 + sz, B.CONCRETE_YELLOW);
  w.put(x - dx * 2, top + 3, z - dz * 2, B.WINDOW_MODERN);
  // Jib: a yellow walkway with fences either side, lamps every 6.
  for (let i = 3; i <= len; i++) {
    const jx = x + dx * i, jz = z + dz * i;
    w.put(jx, top + 1, jz, B.CONCRETE_YELLOW);
    w.put(jx + sx, top + 1, jz + sz, B.CONCRETE_YELLOW); w.put(jx - sx, top + 1, jz - sz, B.CONCRETE_YELLOW);
    w.put(jx + sx, top + 2, jz + sz, B.IRON_FENCE); w.put(jx - sx, top + 2, jz - sz, B.IRON_FENCE);
    if (i % 6 === 0) w.put(jx + sx, top + 3, jz + sz, B.LAMP_YELLOW);
  }
  w.put(x + dx * (len + 1), top + 2, z + dz * (len + 1), B.IRON_FENCE);
  // Counter-jib with weights.
  for (let i = 3; i <= 7; i++) { w.put(x - dx * i, top + 1, z - dz * i, B.CONCRETE_YELLOW); if (i >= 6) { w.put(x - dx * i, top, z - dz * i, B.CONCRETE_GRAY); w.put(x - dx * i, top - 1, z - dz * i, B.CONCRETE_GRAY); } }
  // Hook line and a hanging crate.
  const hx = x + dx * Math.floor(len * 0.7), hz = z + dz * Math.floor(len * 0.7);
  for (let y = top; y >= top - 9; y--) w.put(hx, y, hz, B.IRON_BARS);
  w.put(hx, top - 10, hz, B.CRATE_STEEL);
  return { x: x + dx * Math.floor(len / 2) + 0.5, y: top + 2, z: z + dz * Math.floor(len / 2) + 0.5 };
}

// Scaffolding against a wall: fence poles, plank decks every 5, a ladder.
export function scaffold(w, x0, z0, x1, z1, gy, h) {
  for (let y = gy + 1; y <= gy + h; y++) for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) w.put(x, y, z, B.FENCE);
  for (let f = 5; f <= h; f += 5) {
    fill(w, x0, gy + f, z0, x1, gy + f, z1, B.SLAB_PLANK);
    line(w, x0, gy + f + 1, z0, x1, z0, B.FENCE);
  }
  ladder(w, x0, z1, gy + 1, gy + h, 'e');
  for (let f = 5; f <= h; f += 5) w.put(x0, gy + f, z1, B.LADDER + FACE.e);
}

// ------------------------------------------------------------ the map

function build(w, r) {
  const N = w.sx, M = N - 1, gy = 6;
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);
  fill(w, 0, gy, 0, M, gy, M, B.PAVEMENT);
  const posts = [], spawns = [], zombieRooms = [];
  // Perimeter: a tall wall of blank building backs.
  for (let i = 0; i <= M; i++) for (let y = gy + 1; y <= gy + 14; y++) for (const [x, z] of [[i, 0], [i, M], [0, i], [M, i], [i, 1], [i, M - 1], [1, i], [M - 1, i]]) {
    w.put(x, y, z, y % 5 === 1 ? B.DARK_BRICKS : (i % 6 === 3 && y % 5 === 3) ? B.WINDOW_MODERN : (x + z) % 9 === 0 ? B.CBRICK_GRAY : B.CBRICK_LIGHT_GRAY);
  }
  // Streets.
  const S0 = 56;
  street(w, gy, 'x', S0, 2, M - 2);
  street(w, gy, 'z', S0, 2, M - 2);
  // Intersection crossing stripes.
  for (let t = S0 + 3; t <= S0 + 12; t++) for (const k of [S0 - 1, S0 + 16]) { if (t % 2) { w.put(t, gy, k + (k < S0 ? 3 : -3), B.CONCRETE_WHITE); w.put(k + (k < S0 ? 3 : -3), gy, t, B.CONCRETE_WHITE); } }
  // Spawns round the intersection.
  const cx = S0 + 7.5, cz = S0 + 7.5;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spawns.push({ x: cx + Math.cos(a) * 5, y: gy + 1, z: cz + Math.sin(a) * 5, yaw: -a - Math.PI / 2 }); }

  // Apartment quarters: NW, SW, SE. NE is the construction site.
  const quarters = [[4, 4, 's'], [4, 74, 'n'], [74, 74, 'n']];
  const flatRoofs = [];
  for (const [qx, qz, toward] of quarters) {
    for (const [ax, az] of [[0, 0], [27, 0], [0, 27], [27, 0 + 27]]) {
      const x0 = qx + ax + 1, z0 = qz + az + 1, x1 = x0 + 20, z1 = z0 + 20;
      if (x1 > M - 3 || z1 > M - 3) continue;
      const st = pick(r, WALLS);
      const floors = 3 + (r() < 0.5 ? 1 : 0);
      // The front faces the main street when the building touches it, else the alley.
      const nearStreetZ = toward === 's' ? az === 27 : az === 0;
      const front = nearStreetZ ? toward : (ax === 0 ? 'e' : 'w');
      const mx = Math.floor((x0 + x1) / 2), mz = Math.floor((z0 + z1) / 2);
      const doors = [[mx, toward === 's' ? z1 : z0], [ax === 0 ? x1 : x0, mz], [mx, toward === 's' ? z0 : z1]];
      const b = apartment(w, r, { x0, z0, x1, z1, y: gy, floors, front, style: st, doors, window: r() < 0.6 ? B.WINDOW_MODERN : B.PANE });
      posts.push(...b.posts);
      flatRoofs.push({ x0, z0, x1, z1, y: b.roofY + 1 });
      // Door canopy over the main door.
      const [ddx, ddz] = doors[0];
      const out = toward === 's' ? 1 : -1;
      for (let k = -1; k <= 1; k++) w.put(ddx + k, gy + 4, ddz + out, B.SLAB_CONCRETE_GRAY);
      w.put(ddx + 2, gy + 2, ddz + out, B.WALL_LANTERN + FACE[toward]);
    }
    // Alley dressing: dumpsters, crates, a fire escape, barricades, webs.
    const ax0 = qx + 22, az0 = qz + 22;
    for (let k = 0; k < 6; k++) {
      const vertical = k % 2 === 0;
      const t = (vertical ? qz : qx) + 2 + Math.floor(r() * 46);
      const x = vertical ? ax0 + (r() < 0.5 ? 1 : 4) : t, z = vertical ? t : az0 + (r() < 0.5 ? 1 : 4);
      if (w.get(x, gy + 1, z) !== B.AIR || w.get(x, gy, z) === B.AIR) continue;
      const id = pick(r, [B.BIN_GREEN, B.BIN_BLUE, B.CRATE, B.CRATE_STEEL, B.TRASH_CAN, B.DRUM_GRAY, B.BASKET]);
      w.put(x, gy + 1, z, id);
      if (id === B.CRATE && r() < 0.5) w.put(x, gy + 2, z, B.CRATE_SMALL);
    }
    // Fire escape: a ladder up the side of the corner building onto its roof.
    const fe = flatRoofs[flatRoofs.length - 4];
    if (fe) {
      const lx = fe.x1 + 1, lz = fe.z0 + 3;
      if (w.get(lx, gy + 1, lz) === B.AIR) { ladder(w, lx, lz, gy + 3, fe.y - 1, 'e'); w.put(lx, gy + 2, lz, B.CRATE); w.put(lx + 1, gy + 1, lz, B.CRATE_STEEL); }
    }
  }
  // Rooftop bridges across the alleys where roofs are level.
  for (let i = 0; i < flatRoofs.length; i++) for (let j = 0; j < flatRoofs.length; j++) {
    const a = flatRoofs[i], b = flatRoofs[j];
    if (i === j || a.y !== b.y) continue;
    const gap = b.x0 - a.x1 - 1;
    if (gap > 0 && gap <= 7 && b.z0 === a.z0) {
      const zc = a.z0 + 9;
      for (let x = a.x1; x <= b.x0; x++) {
        w.put(x, a.y, zc, B.AIR); w.put(x, a.y, zc + 1, B.AIR);
        w.put(x, a.y - 1, zc, B.WEATHERED_PLANKS); w.put(x, a.y - 1, zc + 1, B.WEATHERED_PLANKS);
        if (x > a.x1 && x < b.x0) { w.put(x, a.y, zc - 1, B.IRON_FENCE); w.put(x, a.y, zc + 2, B.IRON_FENCE); }
      }
    }
  }

  // Construction site (NE quarter).
  const X0 = 74, Z0 = 4, X1 = 124, Z1 = 54;
  for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) w.put(x, gy, z, (x * 7 + z * 3) % 5 === 0 ? B.SAND : B.GRAVEL);
  for (let x = X0; x <= X1; x++) for (const z of [Z1]) if (Math.abs(x - 99) > 2 && Math.abs(x - 84) > 1) { w.put(x, gy + 1, z, B.CHAIN_FENCE); w.put(x, gy + 2, z, B.CHAIN_FENCE); }
  for (let z = Z0; z <= Z1; z++) if (Math.abs(z - 30) > 2) { w.put(X0, gy + 1, z, B.CHAIN_FENCE); w.put(X0, gy + 2, z, B.CHAIN_FENCE); }
  // The half-built tower: columns, floor plates with a stairwell, hazard edges.
  const tx0 = 80, tz0 = 12, tx1 = 99, tz1 = 31, FH = 5, TF = 4;
  for (let f = 0; f <= TF; f++) {
    const fy = gy + f * FH;
    if (f > 0) for (let z = tz0; z <= tz1; z++) for (let x = tx0; x <= tx1; x++) {
      const edge = x === tx0 || x === tx1 || z === tz0 || z === tz1;
      if (f === TF && x > tx0 + 10) continue;     // top floor half done
      w.put(x, fy, z, edge ? B.HAZARD : B.CONCRETE_GRAY);
    }
    if (f < TF) for (let x = tx0; x <= tx1; x += 6) for (let z = tz0; z <= tz1; z += 6) {
      const cx2 = Math.min(x, tx1), cz2 = Math.min(z, tz1);
      for (let y = fy + 1; y < fy + FH; y++) w.put(cx2, y, cz2, B.CONCRETE_LIGHT_GRAY);
    }
    if (f < TF) {
      // Stairs up the inside of the east edge.
      const sx = tx1 - 2, sz = tz0 + 2;
      flight(w, sx, fy + 1, sz, 's', FH, B.STAIRS_CONCRETE_GRAY, null);
      for (let k = 0; k < FH - 1; k++) w.put(sx, fy + FH, sz + k, B.AIR);
      posts.push({ x: tx0 + 4.5, y: fy + 1, z: tz1 - 3.5 });
    }
    // Cinder block piles and drums on each floor.
    if (f > 0 && f < TF) { w.put(tx0 + 3, fy + 1, tz0 + 3, B.CONCRETE_BLOCKS); w.put(tx0 + 4, fy + 1, tz0 + 3, B.CONCRETE_BLOCKS); w.put(tx0 + 3, fy + 2, tz0 + 3, B.CONCRETE_BLOCKS); w.put(tx0 + 8, fy + 1, tz1 - 2, B.DRUM_YELLOW); }
  }
  posts.push({ x: tx0 + 4.5, y: gy + TF * FH + 1, z: tz0 + 4.5 });
  scaffold(w, tx0 - 3, tz0 + 4, tx0 - 1, tz0 + 9, gy, 15);
  // Crane beside the tower; jib over the site.
  posts.push(crane(w, 112, 40, gy, 30, 'w', 22));
  // Site office: two stacked cabins with an outside stair.
  for (const [oy, wall] of [[gy, B.CORRUGATED], [gy + 4, B.CORRUGATED]]) {
    fill(w, 104, oy, 8, 116, oy, 14, B.STEEL_PLATE);
    walls(w, 104, oy + 1, 8, 116, oy + 3, 14, wall);
    clear(w, 105, oy + 1, 9, 115, oy + 3, 13);
    for (const x of [106, 110, 114]) w.put(x, oy + 2, 14, B.WINDOW_MODERN);
    w.put(108, oy + 1, 14, B.AIR); w.put(108, oy + 2, 14, B.AIR);
    w.put(106, oy + 1, 9, B.DESK_COMPUTER + FACE.s); w.put(112, oy + 1, 9, B.CUPBOARD_DARK + FACE.s); w.put(114, oy + 1, 12, B.FRIDGE_STEEL + FACE.w);
    w.put(110, oy + 3, 11, B.CEILING_LIGHT);
  }
  fill(w, 104, gy + 8, 8, 116, gy + 8, 14, B.STEEL_PLATE);
  flight(w, 117, gy + 1, 15, 'n', 4, B.STAIRS_CONCRETE_GRAY, B.STEEL_PLATE, gy + 1);
  w.put(117, gy + 4, 14, B.TREAD_PLATE); w.put(117, gy + 4, 13, B.TREAD_PLATE);
  for (let z = 13; z <= 14; z++) { w.put(116, gy + 5, z, B.AIR); w.put(116, gy + 6, z, B.AIR); }
  posts.push({ x: 110.5, y: gy + 5, z: 11.5 });
  // Site clutter: sand heap, pipe stack, supply crates, cones, cinder walls.
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const hgt = 3 - Math.max(Math.abs(dx), Math.abs(dz)); for (let y = 1; y <= hgt; y++) w.put(88 + dx, gy + y, 44 + dz, B.SAND); }
  for (let z = 38; z <= 41; z++) { w.put(100, gy + 1, z, B.PIPE_STEEL_H + FACE.s); w.put(101, gy + 1, z, B.PIPE_STEEL_H + FACE.s); w.put(100, gy + 2, z, B.PIPE_STEEL_H + FACE.s); }
  for (const [x, z] of [[78, 40], [79, 40], [78, 41], [120, 24], [120, 25], [121, 24]]) w.put(x, gy + 1, z, B.CRATE_SUPPLY);
  for (const [x, z] of [[96, 50], [92, 50], [88, 50], [83, 36]]) w.put(x, gy + 1, z, B.TRAFFIC_CONE);
  for (let x = 106; x <= 110; x++) { w.put(x, gy + 1, 30, B.CONCRETE_BLOCKS); if (x % 2) w.put(x, gy + 2, 30, B.CONCRETE_BLOCKS); }

  // Street furniture: lamps, benches, shelters, barricades, hydrants.
  for (let t = 8; t <= M - 8; t += 12) {
    if (Math.abs(t - (S0 + 7)) < 10) continue;
    for (const [x, z, f] of [[t, S0 + 1, 's'], [t, S0 + 14, 'n'], [S0 + 1, t, 'e'], [S0 + 14, t, 'w']]) {
      if (w.get(x, gy + 1, z) !== B.AIR) continue;
      w.put(x, gy + 1, z, B.STREET_LAMP);
      const [bx, bz] = f === 's' || f === 'n' ? [x + 3, z] : [x, z + 3];
      if (w.get(bx, gy + 1, bz) === B.AIR) w.put(bx, gy + 1, bz, pick(r, [B.METAL_BENCH + FACE[f], B.TRASH_CAN, B.HYDRANT, B.PLANTER, B.MAILBOX_RED + FACE[f]]));
    }
  }
  // Bus shelters.
  for (const [x, z] of [[30, S0], [100, S0 + 15]]) {
    for (let dx = 0; dx < 5; dx++) { w.put(x + dx, gy + 4, z, B.SLAB_CONCRETE_GRAY); w.put(x + dx, gy + 4, z + (z === S0 ? 1 : -1), B.SLAB_CONCRETE_GRAY); }
    for (const dx of [0, 4]) for (let y = 1; y <= 3; y++) w.put(x + dx, gy + y, z, B.IRON_BARS);
    for (let dx = 1; dx < 4; dx++) w.put(x + dx, gy + 1, z, B.METAL_BENCH + FACE[z === S0 ? 's' : 'n']);
  }
  // Barricades on the road: crates, sandbags, cones (gaps left to drive through on foot).
  for (const [x, z] of [[20, 62], [21, 62], [20, 63], [108, 64], [108, 65], [63, 20], [64, 20], [62, 108], [63, 108]]) w.put(x, gy + 1, z, r() < 0.5 ? B.SANDBAGS : B.CRATE_STEEL);
  for (const [x, z] of [[40, 60], [41, 61], [86, 66], [60, 92], [66, 38]]) w.put(x, gy + 1, z, B.TRAFFIC_CONE);

  // Metro entrances (zombie rooms) at two opposite corners of the crossing.
  for (const [mx, mz] of [[S0 - 9, S0 + 18], [S0 + 19, S0 - 10]]) {
    fill(w, mx, gy, mz, mx + 6, gy, mz + 4, B.TREAD_PLATE);
    walls(w, mx, gy + 1, mz, mx + 6, gy + 4, mz + 4, B.CBRICK_GREEN);
    clear(w, mx + 1, gy + 1, mz + 1, mx + 5, gy + 3, mz + 3);
    fill(w, mx, gy + 5, mz, mx + 6, gy + 5, mz + 4, B.SLAB_CONCRETE_GREEN);
    for (const [ex, ez] of [[mx + 3, mz], [mx + 3, mz + 4]]) { w.put(ex, gy + 1, ez, B.AIR); w.put(ex, gy + 2, ez, B.AIR); }
    w.put(mx + 1, gy + 3, mz + 1, B.COBWEB); w.put(mx + 5, gy + 3, mz + 3, B.COBWEB);
    w.put(mx + 3, gy + 4, mz + 2, B.LAMP_GREEN);
    w.put(mx + 1, gy + 4, mz, B.PLAQUE_BRASS + FACE.n);
    zombieRooms.push({ x0: mx + 1, z0: mz + 1, x1: mx + 5, z1: mz + 3, y: gy + 1 });
  }

  // Sealed basement lobby: dark planks, walnut beams, steel crates, webs.
  const L0x = 10, L0z = 10, L1x = 30, L1z = 22;
  fill(w, L0x, 1, L0z, L1x, 1, L1z, B.PARQUET);
  clear(w, L0x + 1, 2, L0z + 1, L1x - 1, gy - 2, L1z - 1);
  walls(w, L0x, 2, L0z, L1x, gy - 1, L1z, B.DARK_BRICKS);
  for (let x = L0x + 2; x < L1x; x += 3) for (let z = L0z + 1; z < L1z; z++) w.put(x, gy - 2, z, B.WALNUT_LOG);
  for (const [x, z] of [[L0x + 1, L0z + 1], [L0x + 2, L0z + 1], [L0x + 1, L0z + 2], [L1x - 1, L1z - 1], [L1x - 2, L1z - 1], [L1x - 1, L1z - 2]]) { w.put(x, 2, z, B.CRATE_STEEL); if ((x + z) % 2) w.put(x, 3, z, B.CRATE_STEEL); }
  for (const [x, z] of [[L0x + 1, L1z - 1], [L1x - 1, L0z + 1]]) w.put(x, gy - 3, z, B.COBWEB);
  for (let x = L0x + 4; x < L1x - 3; x += 5) { w.put(x, 3, L0z + 1, B.WALL_LANTERN + FACE.s); w.put(x, 2, L1z - 1, B.BENCH_DARK + FACE.n); }
  w.put(L1x - 1, 3, (L0z + L1z) >> 1, B.WANTED_BOARD + FACE.w);
  const lobby = { x: (L0x + L1x) / 2 + 0.5, y: 2, z: (L0z + L1z) / 2 + 0.5, yaw: 0 };

  // Set dressing (maps/dress.js): a landmark tower, roof bridges, outside
  // stairs and small set pieces in the open lots; their decks become posts.
  posts.push(...dressInfection(w, r, gy, spawns, zombieRooms, { theme: 'modern', landmark: true, bridges: 4, stairs: 2, pieces: { parking: 2, plaza: 1, stalls: 1, yard: 2, watch: 1, lookout: 1 } }));
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, lobby, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}
