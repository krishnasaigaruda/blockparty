// Shared furniture and props for the themed Infection maps (Rimewater
// Harbour, Hollow Avenue, Linden Street Station, Sunreef Boardwalk): beds,
// bunks, sofa corners with a screen, kitchen runs, shop shelving, wall
// furnishing for kit.building floors, block cars and palm trees.
// Same conventions as kit.js: FACE[d] turns a facing block so its front
// looks toward d, and all randomness comes from the `r` passed in.
import { B, DIR, FACE, OPP, LEFT, pick } from './kit.js';

const air = (w, x, y, z) => w.get(x, y, z) === B.AIR;
const faced = (id, d) => id + FACE[d];

// Bed: a white pillow block at (x, z), a coloured blanket one step toward `dir`.
export function bed(w, x, y, z, dir, color = 'BLUE') {
  const [dx, dz] = DIR[dir];
  w.put(x, y, z, B.FLUFF_WHITE);
  w.put(x + dx, y, z + dz, B[`FLUFF_${color}`]);
}

// Bunk: two beds stacked with a dark post at the head.
export function bunk(w, x, y, z, dir, color = 'GRAY') {
  bed(w, x, y, z, dir, color);
  w.put(x, y + 1, z, B.FENCE_DARK);
  bed(w, x, y + 2, z, dir, color);
}

// Cells along the inside of a room's walls with the direction that faces
// into the room. Skips door cells (no wall behind), keep cells and anything
// already furnished. room: { x0, z0, x1, z1 (interior), y (floor block), keep? }
export function wallSpots(w, room) {
  const { x0, z0, x1, z1, y, keep } = room;
  const out = [];
  const ok = (x, z, f) => {
    if (keep?.has(`${x},${z}`) || !air(w, x, y + 1, z) || !air(w, x, y + 2, z) || !w.solidAt(x, y, z)) return false;
    const [dx, dz] = DIR[f];
    return w.solidAt(x - dx, y + 1, z - dz) && w.solidAt(x - dx, y + 2, z - dz);
  };
  for (let x = x0; x <= x1; x++) { if (ok(x, z0, 's')) out.push([x, z0, 's']); if (ok(x, z1, 'n')) out.push([x, z1, 'n']); }
  for (let z = z0 + 1; z < z1; z++) { if (ok(x0, z, 'e')) out.push([x0, z, 'e']); if (ok(x1, z, 'w')) out.push([x1, z, 'w']); }
  return out;
}

// Furnish one open room from a list of item kinds, every item against a wall
// (the middle stays walkable). Kinds: sofa (pair + screen across the room),
// kitchen (fridge, counters, sink, oven), bed, bunk, table (middle), shelf,
// cupboard, lamp, plant, desk, stove, crates, books, tv, fridge, locker.
export function furnishRoom(w, room, kinds, r, o = {}) {
  const { y } = room;
  const spots = wallSpots(w, room);
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const free = (x, z) => air(w, x, y + 1, z) && air(w, x, y + 2, z) && !room.keep?.has(`${x},${z}`) && w.solidAt(x, y, z);
  const inside = (x, z) => x >= room.x0 && x <= room.x1 && z >= room.z0 && z <= room.z1;
  const take = (test) => { for (let i = 0; i < spots.length; i++) { const s = spots[i]; if (free(s[0], s[1]) && test(s)) { spots.splice(i, 1); return s; } } return null; };
  const any = () => true;
  const sofa = o.sofa ?? pick(r, [B.SOFA_GRAY, B.SOFA_BLUE, B.SOFA_BROWN, B.SOFA_GREEN, B.SOFA_RED]);
  const wood = o.wood ?? 'OAK';
  for (const k of kinds) {
    if (k === 'table') {
      const cx = Math.floor((room.x0 + room.x1) / 2), cz = Math.floor((room.z0 + room.z1) / 2);
      if (room.x1 - room.x0 >= 4 && room.z1 - room.z0 >= 4 && free(cx, cz) && free(cx + 1, cz) && free(cx - 1, cz)) {
        w.put(cx, y + 1, cz, B[`TABLE_${wood}`]);
        w.put(cx + 1, y + 1, cz, faced(B[`CHAIR_${wood}`], 'w')); w.put(cx - 1, y + 1, cz, faced(B[`CHAIR_${wood}`], 'e'));
      }
      continue;
    }
    if (k === 'sofa') {
      // Two seats side by side, a coffee table and a screen across from them.
      const s = take(([x, z, f]) => { const [ax, az] = DIR[LEFT[f]]; return free(x + ax, z + az) && spots.some((t) => t[0] === x + ax && t[1] === z + az); });
      if (!s) continue;
      const [x, z, f] = s, [ax, az] = DIR[LEFT[f]], [fx, fz] = DIR[f];
      w.put(x, y + 1, z, faced(sofa, f)); w.put(x + ax, y + 1, z + az, faced(sofa, f));
      // Walk across the room to the far wall and put the screen there.
      let tx = x, tz = z, n = 0;
      while (inside(tx + fx, tz + fz) && free(tx + fx, tz + fz)) { tx += fx; tz += fz; n++; }
      if (n >= 3 && w.solidAt(tx + fx, y + 1, tz + fz)) w.put(tx, y + 1, tz, faced(o.tv ?? B.TV_FLAT, OPP[f]));
      if (n >= 4 && free(x + fx * 2, z + fz * 2)) w.put(x + fx * 2, y + 1, z + fz * 2, B[`TABLE_${wood}`]);
      continue;
    }
    if (k === 'kitchen') {
      const run = [B.FRIDGE, B.COUNTER, B.COUNTER_SINK, B.OVEN, B.COUNTER];
      const s = take(any);
      if (!s) continue;
      const [x, z, f] = s, [ax, az] = DIR[LEFT[f]];
      for (let i = 0; i < run.length; i++) {
        const cx = x + ax * i, cz = z + az * i;
        if (i > 0 && (!spots.some((t) => t[0] === cx && t[1] === cz) || !free(cx, cz))) break;
        w.put(cx, y + 1, cz, faced(run[i], f));
        if (run[i] === B.COUNTER && r() < 0.4) w.put(cx, y + 2, cz, faced(B.MICROWAVE, f));
      }
      continue;
    }
    if (k === 'bed' || k === 'bunk') {
      const s = take(([x, z, f]) => { const [dx, dz] = DIR[f]; return free(x + dx, z + dz) && free(x + dx * 2, z + dz * 2); });
      if (!s) continue;
      const [x, z, f] = s;
      const col = pick(r, ['BLUE', 'RED', 'GREEN', 'LIGHT_BLUE', 'YELLOW', 'PURPLE', 'GRAY']);
      if (k === 'bunk') bunk(w, x, y + 1, z, f, col); else bed(w, x, y + 1, z, f, col);
      // Bedside lamp.
      const [ax, az] = DIR[LEFT[f]];
      if (free(x + ax, z + az) && r() < 0.6) w.put(x + ax, y + 1, z + az, B.TABLE_LAMP);
      continue;
    }
    const s = take(any);
    if (!s) continue;
    const [x, z, f] = s;
    const P = {
      shelf: () => { w.put(x, y + 1, z, B.SHELF); if (r() < 0.5) w.put(x, y + 2, z, B.SHELF); },
      books: () => { w.put(x, y + 1, z, B.BOOKSHELF); w.put(x, y + 2, z, B.BOOKSHELF); },
      cupboard: () => w.put(x, y + 1, z, faced(B[`CUPBOARD_${wood}`], f)),
      locker: () => { w.put(x, y + 1, z, faced(B.CUPBOARD_DARK, f)); w.put(x, y + 2, z, faced(B.CUPBOARD_DARK, f)); },
      lamp: () => w.put(x, y + 1, z, B.FLOOR_LAMP),
      plant: () => w.put(x, y + 1, z, pick(r, [B.POT_TREE, B.POT_FERN, B.POT_TULIP])),
      desk: () => { w.put(x, y + 1, z, faced(B.DESK_COMPUTER, f)); const [fx, fz] = DIR[f]; if (free(x + fx, z + fz)) w.put(x + fx, y + 1, z + fz, faced(B[`CHAIR_${wood}`], OPP[f])); },
      stove: () => { w.put(x, y + 1, z, B.FURNACE); for (let k = 2; k < 12 && air(w, x, y + k, z); k++) w.put(x, y + k, z, B.PIPE_STEEL); },
      crates: () => { w.put(x, y + 1, z, pick(r, [B.CRATE, B.BARREL, B.CRATE_SMALL, B.BARREL_DARK])); if (r() < 0.4) w.put(x, y + 2, z, B.CRATE_SMALL); },
      tv: () => w.put(x, y + 1, z, faced(B.TV_RETRO, f)),
      fridge: () => w.put(x, y + 1, z, faced(B.FRIDGE, f)),
      bench: () => w.put(x, y + 1, z, faced(B[`BENCH_${wood}`], f)),
      chair: () => w.put(x, y + 1, z, faced(B[`CHAIR_${wood}`], f)),
    };
    (P[k] ?? (() => {}))();
  }
}

// A partition wall across a room (axis 'x' = wall runs along x at z = at),
// with a 1-wide doorway at `door` and keep cells left open.
export function partition(w, room, axis, at, door, h, id) {
  const { x0, z0, x1, z1, y, keep } = room;
  const [a0, a1] = axis === 'x' ? [x0, x1] : [z0, z1];
  for (let t = a0; t <= a1; t++) {
    const x = axis === 'x' ? t : at, z = axis === 'x' ? at : t;
    if (keep?.has(`${x},${z}`) || t === door) continue;
    for (let k = 1; k <= h; k++) if (air(w, x, y + k, z)) w.put(x, y + k, z, id);
  }
}

// Block car, 4 long (along axis) x 2 wide: body, glass cabin, flat bonnet
// and boot. `wreck` makes it rusty with smashed glass.
export function car(w, x, y, z, axis, color = 'RED', wreck = false) {
  const body = wreck ? B.RUSTY_PLATE : B[`CONCRETE_${color}`];
  const slab = wreck ? B.CARPET_BROWN : B[`CARPET_${color}`];   // thin bonnet and boot
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const cx = axis === 'x' ? x + i : x + j, cz = axis === 'x' ? z + j : z + i;
    w.put(cx, y, cz, body);
    w.put(cx, y + 1, cz, i === 0 || i === 3 ? slab : wreck && (i + j) % 2 ? B.AIR : B.GLASS_BLACK);
  }
}

// Palm tree: a gently leaning trunk and a crown of drooping fronds.
export function palm(w, x, y, z, r, h = 6 + Math.floor(r() * 3)) {
  const lean = pick(r, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
  let cx = x, cz = z;
  for (let i = 0; i < h; i++) {
    if (i === Math.floor(h * 0.6)) { cx += lean[0]; cz += lean[1]; }
    w.put(cx, y + i, cz, B.JUNGLE_LOG);
  }
  const ty = y + h;
  w.put(cx, ty, cz, B.JUNGLE_LEAF);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const len = dx && dz ? 2 : 3;
    for (let k = 1; k <= len; k++) {
      const yy = k === len ? ty - 1 : ty;
      if (air(w, cx + dx * k, yy, cz + dz * k)) w.put(cx + dx * k, yy, cz + dz * k, B.JUNGLE_LEAF);
    }
  }
}

// Wall-mounted ceiling lights in a grid (non-solid panels under the ceiling).
export function ceilingLights(w, x0, z0, x1, z1, y, step = 4) {
  for (let z = z0; z <= z1; z += step) for (let x = x0; x <= x1; x += step) if (air(w, x, y, z)) w.put(x, y, z, B.CEILING_LIGHT);
}
