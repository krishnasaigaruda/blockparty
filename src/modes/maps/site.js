// CRANE YARD: a building site and freight yard on the edge of town. Two
// half-built concrete towers with stairwells and scaffolding, two tower
// cranes (their jibs are the highest perches), stacked shipping containers
// you can climb into and over, a long warehouse with a mezzanine, catwalks
// and a loading dock, a site office block, chain-link fences, sand heaps,
// pipe stacks and supply crates. Lots of ground-level hideouts too: the
// container maze, the warehouse back rooms and the office. Zombies start
// in two tool sheds at opposite corners; players wait in the sealed site
// canteen under the yard.
import { B, FACE, fill, clear, walls, ladder, line, fence, settle, pick, flight } from './kit.js';
import { apartment, crane, scaffold } from './city.js';
import { dress } from './dress.js';

export default { id: 'site', name: 'Crane Yard', sky: 'day', fog: [60, 190], build };

const CONT = [B.CONCRETE_RED, B.CONCRETE_BLUE, B.CONCRETE_GREEN, B.CONCRETE_ORANGE, B.CONCRETE_CYAN, B.CONCRETE_YELLOW, B.CONCRETE_GRAY];

// A 3-high, 3-wide shipping container (open at one end, doors drawn on the other).
function container(w, r, x, y, z, len, axis, col, open = true) {
  const L = (i, k) => (axis === 'x' ? [x + i, z + k] : [x + k, z + i]);
  for (let i = 0; i < len; i++) for (let k = 0; k < 3; k++) {
    const [cx, cz] = L(i, k);
    for (let h = 0; h < 3; h++) {
      const shell = h === 0 || h === 2 || k === 0 || k === 2 || i === 0 || i === len - 1;
      w.put(cx, y + h, cz, shell ? (h === 1 && (k === 0 || k === 2) && i % 2 ? B.CORRUGATED : col) : B.AIR);
    }
  }
  if (open) { const [cx, cz] = L(len - 1, 1); w.put(cx, y + 1, cz, B.AIR); }
  const [ix, iz] = L(1, 1);
  w.put(ix, y + 1, iz, pick(r, [B.CRATE, B.CRATE_STEEL, B.DRUM_RED, B.CRATE_SUPPLY]));
}

// A concrete frame tower: floor plates, columns, a stairwell, hazard edges.
function frame(w, r, x0, z0, x1, z1, gy, floors, posts) {
  const FH = 5;
  for (let f = 0; f <= floors; f++) {
    const fy = gy + f * FH;
    if (f > 0) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (f === floors && (x + z) % 7 < 3) continue;
      w.put(x, fy, z, x === x0 || x === x1 || z === z0 || z === z1 ? B.HAZARD : B.CONCRETE_GRAY);
    }
    if (f < floors) {
      for (let x = x0; x <= x1; x += 5) for (let z = z0; z <= z1; z += 5) for (let y = fy + 1; y < fy + FH; y++) w.put(Math.min(x, x1), y, Math.min(z, z1), B.CONCRETE_LIGHT_GRAY);
      const sx = x1 - 2, sz = z0 + 2;
      flight(w, sx, fy + 1, sz, 's', FH, B.STAIRS_CONCRETE_GRAY, null);
      for (let k = 0; k < FH - 1; k++) w.put(sx, fy + FH, sz + k, B.AIR);
      // A half-built room on some floors (cinder walls with a gap).
      if (f > 0 && r() < 0.7) {
        const rx = x0 + 2, rz = z1 - 6;
        for (let x = rx; x <= rx + 5; x++) for (let y = fy + 1; y <= fy + 3; y++) { if (x !== rx + 2) w.put(x, y, rz, B.CONCRETE_BLOCKS); }
        for (let z = rz; z <= rz + 4; z++) for (let y = fy + 1; y <= fy + 3; y++) w.put(rx + 5, y, z, B.CONCRETE_BLOCKS);
        w.put(rx + 1, fy + 1, rz + 2, B.DRUM_YELLOW); w.put(rx + 2, fy + 1, rz + 3, B.CRATE_SUPPLY);
        posts.push({ x: rx + 2.5, y: fy + 1, z: rz + 2.5 });
      }
      posts.push({ x: x0 + 2.5, y: fy + 1, z: z0 + 2.5 });
    }
  }
  posts.push({ x: x0 + 3.5, y: gy + floors * FH + 1, z: z0 + 3.5 });
}

function build(w, r) {
  const N = w.sx, M = N - 1, gy = 6;
  fill(w, 0, 0, 0, M, 0, M, B.BEDROCK);
  fill(w, 0, 1, 0, M, gy - 1, M, B.STONE);
  for (let z = 0; z <= M; z++) for (let x = 0; x <= M; x++) w.put(x, gy, z, (x * 13 + z * 7) % 9 === 0 ? B.SAND : (x + z * 3) % 5 === 0 ? B.ASPHALT : B.GRAVEL);
  const posts = [], spawns = [], zombieRooms = [];
  // Boundary: a corrugated hoarding with lamps.
  for (let i = 0; i <= M; i++) for (let y = gy + 1; y <= gy + 6; y++) for (const [x, z] of [[i, 0], [i, M], [0, i], [M, i]]) w.put(x, y, z, y === gy + 6 ? B.STEEL_PLATE : i % 8 === 0 ? B.CONCRETE_YELLOW : B.CORRUGATED);
  // A paved haul road in a ring and across the middle.
  for (let t = 4; t <= M - 4; t++) for (let k = 0; k < 6; k++) { w.put(t, gy, 60 + k, k === 0 || k === 5 ? B.PAVEMENT : B.ASPHALT); w.put(60 + k, gy, t, k === 0 || k === 5 ? B.PAVEMENT : B.ASPHALT); }
  for (let t = 4; t <= M - 4; t += 4) { w.put(t, gy, 62, B.CONCRETE_YELLOW); w.put(62, gy, t, B.CONCRETE_YELLOW); }
  // Spawns at the middle crossing.
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spawns.push({ x: 63 + Math.cos(a) * 4.5, y: gy + 1, z: 63 + Math.sin(a) * 4.5, yaw: -a - Math.PI / 2 }); }

  // NW: two concrete frame towers with scaffolding.
  frame(w, r, 10, 10, 27, 27, gy, 5, posts);
  scaffold(w, 7, 12, 9, 18, gy, 20);
  frame(w, r, 34, 30, 49, 47, gy, 3, posts);
  scaffold(w, 50, 34, 52, 40, gy, 15);
  // Cranes.
  posts.push(crane(w, 40, 14, gy, 32, 'w', 20));
  posts.push(crane(w, 100, 100, gy, 28, 'n', 22));

  // NE: the container yard (stacks 1-3 high with gaps and ladders).
  for (let gx = 0; gx < 4; gx++) for (let gz = 0; gz < 4; gz++) {
    const x = 74 + gx * 12, z = 8 + gz * 12;
    if (x + 9 > M - 3) continue;
    const axis = (gx + gz) % 2 ? 'x' : 'z';
    const h = 1 + Math.floor(r() * 3);
    for (let k = 0; k < h; k++) container(w, r, x, gy + 1 + k * 3, z, 8, axis, pick(r, CONT), k === 0 || r() < 0.4);
    if (h > 1) { const lx = axis === 'x' ? x - 1 : x + 3, lz = axis === 'x' ? z + 1 : z - 1; ladder(w, lx, lz, gy + 1, gy + h * 3, axis === 'x' ? 'w' : 'n'); posts.push({ x: x + 1.5, y: gy + 1 + h * 3, z: z + 1.5 }); }
    posts.push({ x: x + (axis === 'x' ? 3.5 : 1.5), y: gy + 2, z: z + (axis === 'x' ? 1.5 : 3.5) });
  }

  // SW: the warehouse (steel walls, high windows, mezzanine, back rooms, dock).
  const W0x = 8, W0z = 74, W1x = 52, W1z = 112, WH = 12;
  fill(w, W0x, gy, W0z, W1x, gy, W1z, B.CONCRETE_LIGHT_GRAY);
  walls(w, W0x, gy + 1, W0z, W1x, gy + WH, W1z, B.CORRUGATED);
  clear(w, W0x + 1, gy + 1, W0z + 1, W1x - 1, gy + WH - 1, W1z - 1);
  for (let x = W0x + 2; x < W1x; x += 4) for (const z of [W0z, W1z]) { w.put(x, gy + 8, z, B.WINDOW_MODERN); w.put(x + 1, gy + 8, z, B.WINDOW_MODERN); }
  for (let z = W0z; z <= W1z; z++) for (let x = W0x; x <= W1x; x++) w.put(x, gy + WH, z, (x - W0x) % 6 === 3 && z > W0z && z < W1z ? B.GLASS : B.STEEL_PLATE);
  // Big doors on the road side and a dock door.
  for (let x = 28; x <= 32; x++) for (let y = gy + 1; y <= gy + 4; y++) w.put(x, y, W0z, B.AIR);
  for (let z = 90; z <= 92; z++) for (let y = gy + 1; y <= gy + 3; y++) w.put(W1x, y, z, B.AIR);
  // Mezzanine along the back with stairs and a railing.
  fill(w, W0x + 1, gy + 5, W1z - 7, W1x - 1, gy + 5, W1z - 1, B.TREAD_PLATE);
  for (let x = W0x + 1; x < W1x; x++) if (x < 40 || x > 44) w.put(x, gy + 6, W1z - 8, B.IRON_FENCE);
  flight(w, 40, gy + 1, W1z - 12, 's', 5, B.STAIRS_CONCRETE_GRAY, B.STEEL_PLATE, gy + 1, 3);
  for (let x = 40; x <= 42; x++) for (let z = W1z - 8; z <= W1z - 7; z++) { w.put(x, gy + 5, z, B.AIR); w.put(x, gy + 5, z + 0, B.AIR); }
  for (let x = 40; x <= 42; x++) w.put(x, gy + 5, W1z - 7, B.TREAD_PLATE);
  // Back rooms under the mezzanine.
  for (const rx of [W0x + 1, W0x + 12]) {
    for (let z = W1z - 7; z < W1z; z++) for (let y = gy + 1; y <= gy + 4; y++) w.put(rx + 10, y, z, B.CONCRETE_BLOCKS);
    for (let x = rx; x <= rx + 10; x++) for (let y = gy + 1; y <= gy + 4; y++) if (x !== rx + 5 || y > gy + 2) w.put(x, y, W1z - 7, B.CONCRETE_BLOCKS);
    w.put(rx + 2, gy + 1, W1z - 2, B.DESK_COMPUTER + FACE.n); w.put(rx + 7, gy + 1, W1z - 1, B.CUPBOARD_DARK + FACE.n); w.put(rx + 4, gy + 4, W1z - 4, B.CEILING_LIGHT);
    posts.push({ x: rx + 5.5, y: gy + 1, z: W1z - 4.5 });
  }
  posts.push({ x: 20.5, y: gy + 6, z: W1z - 3.5 });
  // Pallet racks (shelves of crates) on the floor.
  for (let rz = W0z + 6; rz <= W1z - 14; rz += 6) for (let x = W0x + 4; x <= W1x - 6; x++) {
    if (x % 12 === 0) continue;
    w.put(x, gy + 1, rz, pick(r, [B.CRATE, B.CRATE_STEEL, B.CRATE_SUPPLY, B.DRUM_GRAY]));
    w.put(x, gy + 3, rz, B.SLAB_SMOOTH_STONE);
    if (r() < 0.6) w.put(x, gy + 4, rz, pick(r, [B.CRATE, B.CRATE_SMALL, B.BARREL]));
    if (x % 12 === 1 || x % 12 === 11) { w.put(x, gy + 2, rz, B.IRON_BARS); w.put(x, gy + 3, rz, B.IRON_BARS); }
  }
  for (let x = W0x + 6; x < W1x; x += 10) w.put(x, gy + WH - 1, (W0z + W1z) >> 1, B.CEILING_LIGHT);
  // Loading dock outside.
  fill(w, W1x + 1, gy + 1, 86, W1x + 5, gy + 1, 96, B.CONCRETE_GRAY);
  flight(w, W1x + 6, gy + 1, 91, 'w', 1, B.STAIRS_CONCRETE_GRAY);

  // SE: the site office block (3 floors) and a canteen.
  const b = apartment(w, r, { x0: 74, z0: 74, x1: 92, z1: 92, y: gy, floors: 3, front: 'n', style: { wall: B.CBRICK_WHITE, trim: B.CONCRETE_BLUE, ledge: B.SLAB_CONCRETE_BLUE }, doors: [[83, 74], [92, 83]], window: B.WINDOW_MODERN });
  posts.push(...b.posts);

  // Clutter across the yard.
  for (let k = 0; k < 4; k++) {
    const hx = 30 + Math.floor(r() * 30), hz = 50 + Math.floor(r() * 6) + (k % 2) * 20;
    if (w.get(hx, gy + 1, hz) !== B.AIR) continue;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const hgt = 2 - Math.max(Math.abs(dx), Math.abs(dz)); for (let y = 1; y <= hgt; y++) if (w.get(hx + dx, gy + y, hz + dz) === B.AIR) w.put(hx + dx, gy + y, hz + dz, B.SAND); }
  }
  for (let z = 52; z <= 55; z++) for (let x = 100; x <= 102; x++) { w.put(x, gy + 1, z, B.PIPE_STEEL_H + FACE.s); if (x < 102) w.put(x, gy + 2, z, B.PIPE_STEEL_H + FACE.s); }
  for (const [x, z] of [[70, 40], [71, 40], [70, 41], [56, 80], [56, 81], [110, 70], [111, 70], [96, 118], [97, 118]]) if (w.get(x, gy + 1, z) === B.AIR) w.put(x, gy + 1, z, pick(r, [B.CRATE_SUPPLY, B.DRUM_RED, B.DRUM_YELLOW, B.SANDBAGS]));
  for (let t = 10; t < M - 6; t += 9) for (const [x, z] of [[t, 59], [t, 66], [59, t], [66, t]]) if (w.get(x, gy + 1, z) === B.AIR && (t < 55 || t > 70)) w.put(x, gy + 1, z, t % 2 ? B.TRAFFIC_CONE : B.STREET_LAMP);
  for (let x = 70; x <= 124; x++) if (x % 20 > 3) { w.put(x, gy + 1, 70, B.CHAIN_FENCE); w.put(x, gy + 2, 70, B.CHAIN_FENCE); }
  for (let z = 4; z <= 54; z++) if (z % 18 > 3) { w.put(70, gy + 1, z, B.CHAIN_FENCE); w.put(70, gy + 2, z, B.CHAIN_FENCE); }

  // Tool sheds (zombie rooms) at opposite corners.
  for (const [sx, sz] of [[110, 8], [8, 118 - 6]]) {
    fill(w, sx, gy, sz, sx + 7, gy, sz + 5, B.STEEL_PLATE);
    walls(w, sx, gy + 1, sz, sx + 7, gy + 4, sz + 5, B.RUSTY_PLATE);
    clear(w, sx + 1, gy + 1, sz + 1, sx + 6, gy + 3, sz + 4);
    fill(w, sx, gy + 4, sz, sx + 7, gy + 4, sz + 5, B.CORRUGATED);
    for (const [ex, ez] of [[sx + 3, sz], [sx + 3, sz + 5], [sx, sz + 2], [sx + 7, sz + 2]]) { w.put(ex, gy + 1, ez, B.AIR); w.put(ex, gy + 2, ez, B.AIR); }
    w.put(sx + 1, gy + 1, sz + 1, B.TOOL_RACK + FACE.e); w.put(sx + 6, gy + 3, sz + 4, B.COBWEB); w.put(sx + 3, gy + 3, sz + 2, B.LAMP_ORANGE);
    zombieRooms.push({ x0: sx + 1, z0: sz + 1, x1: sx + 6, z1: sz + 4, y: gy + 1 });
  }

  // Sealed canteen under the yard (the lobby).
  const L0x = 56, L0z = 20, L1x = 76, L1z = 32;
  fill(w, L0x, 1, L0z, L1x, 1, L1z, B.PARQUET);
  clear(w, L0x + 1, 2, L0z + 1, L1x - 1, gy - 2, L1z - 1);
  walls(w, L0x, 2, L0z, L1x, gy - 1, L1z, B.CONCRETE_BLOCKS);
  for (let x = L0x + 3; x < L1x - 2; x += 4) { w.put(x, 2, L0z + 4, B.TABLE_DARK); w.put(x - 1, 2, L0z + 4, B.STOOL_DARK); w.put(x + 1, 2, L0z + 4, B.STOOL_DARK); w.put(x, gy - 2, L0z + 6, B.CEILING_LIGHT); }
  for (let x = L0x + 1; x < L1x; x += 3) w.put(x, 2, L1z - 1, pick(r, [B.CRATE_STEEL, B.FRIDGE_STEEL + FACE.n, B.COUNTER + FACE.n]));
  w.put(L0x + 1, gy - 3, L0z + 1, B.COBWEB);
  const lobby = { x: (L0x + L1x) / 2 + 0.5, y: 2, z: L0z + 8.5, yaw: 0 };

  // Set dressing: a signal tower, bridges and outside stairs on the roofs,
  // lookouts, a water tower, parked trucks, crate yards and a canteen market.
  const dz = dress(w, r, {
    theme: 'industrial', gy,
    avoid: [{ x: 63, z: 63, r: 8 }],
    rects: zombieRooms,
    landmark: { near: { x: 34, z: 60 } },
    bridges: 3, stairs: 2,
    pieces: { lookout: 2, tank: 1, watch: 2, parking: 3, yard: 4, stalls: 1, plaza: 1 },
  });
  posts.push(...dz.posts);

  void line;
  fence(w, 0);
  const zs = zombieRooms.map((q) => ({ x: (q.x0 + q.x1) / 2 + 0.5, y: q.y, z: (q.z0 + q.z1) / 2 + 0.5 }));
  return { gy, lobby, spawns: settle(w, spawns), zombieSpawns: settle(w, zs), zombieRooms, posts: settle(w, posts, 3), voidY: -5 };
}
