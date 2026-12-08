// Navigation for bots, mobs and pets: A* over the voxel grid using the SAME
// collision boxes as physics (BLOCKS[id].collide, in 1/16ths), so a planned
// move is one the body can really make.
//
// A node is a cell (x, y, z) where a body centred on the cell can stand: its
// feet rest on the highest box top inside that cell (s = y for a full block
// below, y + 0.5 on a slab, ...) or it hangs on a ladder / swims, and its
// whole box (half width hw, height h) is free of block boxes. Moves:
//   walk  - level or a step up/down within the step height (slabs, stairs)
//   up    - a jump up onto something up to ~1.2 higher (straight only)
//   drop  - walk off an edge, falling up to maxDrop
//   jump  - parkour across a 1-3 block gap (optional)
//   climb - up/down a ladder; swim - up/down in water
// Every horizontal move checks the box swept between the two cell centres,
// so diagonals never cut a corner and fences, panes, chairs and tables block
// while slabs and stairs are walked over. Hazards (lava, cactus) and the void
// are never stood on. Searches are capped per call (maxNodes) and per tick
// (takeBudget) so a crowd of bots stays cheap.
import { BLOCKS } from '../engine/world/blocks.js';

const EPS = 1e-3;
export const PLAYER_DIMS = { hw: 0.3, h: 1.8, step: 0.6, jump: 1.2 };

// ------------------------------------------------------------ block profiles

const profs = [];
const EMPTY = { solid: false, boxes: [], full: false, top: 0, damage: 0, liquid: false, climb: false, see: 0, slow: 0 };

function makeProf(b) {
  if (!b) return EMPTY;
  const solid = !!b.solid;
  const boxes = !solid ? [] : b.collide ? b.collide.map((c) => [c[0] / 16, c[1] / 16, c[2] / 16, c[3] / 16, c[4] / 16, c[5] / 16]) : [[0, 0, 0, 1, b.height ?? 1, 1]];
  const b0 = boxes[0];
  const full = solid && boxes.length === 1 && b0[0] <= 0 && b0[1] <= 0 && b0[2] <= 0 && b0[3] >= 1 && b0[4] >= 1 && b0[5] >= 1;
  let top = 0;
  for (const c of boxes) top = Math.max(top, c[4]);
  // Sight: 0 see-through (air, plants, ladders, water, glass, panes, bars,
  // barriers), 1 the whole cell blocks, 2 test the block's boxes.
  const shape = b.shape ?? b.collide;
  // (Connecting fences, rails, panes and bars are see-through too.)
  const seeThrough = !solid || b.render === 'glass' || b.pass === 'glass' || b.holes || typeof b.collideAt === 'function' || (b.render === 'none' && full);
  const see = seeThrough ? 0 : full && !shape ? 1 : 2;
  const seeBoxes = see === 2 ? (shape ? shape.map((c) => [c[0] / 16, c[1] / 16, c[2] / 16, c[3] / 16, c[4] / 16, c[5] / 16]) : boxes) : null;
  // Cobwebs: passable, but paths prefer to go around them.
  const slow = !solid && /web/i.test(b.name ?? '') ? 0.5 : 0;
  // Connecting blocks (fences, panes, rails) collide by their current
  // connections (collideAt), exactly like physics does.
  const dyn = solid && typeof b.collideAt === 'function';
  return { b, c: b.collide, hh: b.height, sd: b.solid, sh: b.shape, ho: b.holes, ca: b.collideAt, solid, dyn, boxes, full: full && !dyn, top, damage: b.damage || 0, liquid: !!b.liquid, climb: !!b.climbable, see, seeBoxes, slow };
}

function prof(id) {
  const b = BLOCKS[id];
  const p = profs[id];
  if (p && p.b === b && p.c === b.collide && p.hh === b.height && p.sd === b.solid && p.sh === b.shape && p.ho === b.holes && p.ca === b.collideAt) return p;
  return (profs[id] = makeProf(b));
}
export const blockProfile = prof;

// Collision boxes (in blocks, relative to the cell) of the block at x, y, z.
const conv = new WeakMap();
function boxesAt(w, x, y, z, p) {
  if (!p.dyn) return p.boxes;
  const raw = p.b.collideAt(w, x, y, z);
  if (!raw) return p.boxes;
  let c = conv.get(raw);
  if (!c) { c = raw.map((r) => [r[0] / 16, r[1] / 16, r[2] / 16, r[3] / 16, r[4] / 16, r[5] / 16]); conv.set(raw, c); }
  return c;
}
export function cellBoxes(w, x, y, z) { const p = prof(w.get(x, y, z)); return p.solid ? boxesAt(w, x, y, z, p) : []; }

// ------------------------------------------------------------ box queries

// True if no block collision box overlaps the AABB (by more than EPS).
export function boxFree(w, x0, y0, z0, x1, y1, z1) {
  const xa = Math.floor(x0 + EPS), xb = Math.floor(x1 - EPS);
  const za = Math.floor(z0 + EPS), zb = Math.floor(z1 - EPS);
  const ya = Math.floor(y0) - 1, yb = Math.floor(y1 - EPS);
  for (let y = ya; y <= yb; y++)
    for (let z = za; z <= zb; z++)
      for (let x = xa; x <= xb; x++) {
        const p = prof(w.get(x, y, z));
        if (!p.solid) continue;
        for (const c of boxesAt(w, x, y, z, p)) {
          if (x + c[3] > x0 + EPS && x + c[0] < x1 - EPS && y + c[4] > y0 + EPS && y + c[1] < y1 - EPS && z + c[5] > z0 + EPS && z + c[2] < z1 - EPS) return false;
        }
      }
  return true;
}

// The first block box a body overlaps, as { x, y, z, id }, or null.
export function bodyOverlap(w, body, eps = 0.002) {
  const p = body.pos, hw = body.hw;
  const x0 = p.x - hw + eps, x1 = p.x + hw - eps, y0 = p.y + eps, y1 = p.y + body.h - eps, z0 = p.z - hw + eps, z1 = p.z + hw - eps;
  for (let y = Math.floor(y0) - 1; y <= Math.floor(y1); y++)
    for (let z = Math.floor(z0); z <= Math.floor(z1); z++)
      for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
        const pr = prof(w.get(x, y, z));
        if (!pr.solid) continue;
        for (const c of boxesAt(w, x, y, z, pr)) if (x + c[3] > x0 && x + c[0] < x1 && y + c[4] > y0 && y + c[1] < y1 && z + c[5] > z0 && z + c[2] < z1) return { x, y, z, id: w.get(x, y, z) };
      }
  return null;
}

// Highest box top under a footprint centred on (cx, cz) with the feet inside
// cell y, or NaN (nothing to stand on there, or the cell is filled).
function support(w, cx, cz, y, hw) {
  const x0 = cx - hw + EPS, x1 = cx + hw - EPS, z0 = cz - hw + EPS, z1 = cz + hw - EPS;
  let s = -Infinity;
  for (let yy = y - 1; yy <= y; yy++)
    for (let z = Math.floor(z0); z <= Math.floor(z1); z++)
      for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
        const p = prof(w.get(x, yy, z));
        if (!p.solid) continue;
        for (const c of boxesAt(w, x, yy, z, p)) {
          if (x + c[3] <= x0 || x + c[0] >= x1 || z + c[5] <= z0 || z + c[2] >= z1) continue;
          const t = yy + c[4];
          if (t >= y + 1 - EPS) { if (yy === y && yy + c[1] < y + 1 - EPS) return NaN; continue; }
          if (t > s) s = t;
        }
      }
  return s >= y - EPS ? Math.max(s, y) : NaN;
}

// Standing height for a body centred on cell (x, z) with its feet in cell y,
// or NaN. Ladders and water count (the body hangs / swims at s = y).
export function nodeFloor(w, x, y, z, D = PLAYER_DIMS) {
  const feet = prof(w.get(x, y, z));
  if (feet.damage || feet.full) return NaN;
  const hw = D.hw, h = D.h;
  // Fast path: a player-sized body over a full block with two clear cells.
  if (hw <= 0.5 && h <= 2 && !feet.solid) {
    const below = prof(w.get(x, y - 1, z));
    const head = prof(w.get(x, y + 1, z));
    if (below.full && !head.solid && !head.damage) return below.damage ? NaN : y;
  }
  const cx = x + 0.5, cz = z + 0.5;
  let s = support(w, cx, cz, y, hw);
  if (Number.isNaN(s)) {
    if (!feet.climb && !feet.liquid) return NaN;
    s = y;
  } else if (prof(w.get(x, Math.floor(s - 0.01), z)).damage) return NaN;
  if (!boxFree(w, cx - hw, s + EPS, cz - hw, cx + hw, s + h, cz + hw)) return NaN;
  for (let yy = y + 1; yy <= Math.floor(s + h - EPS); yy++) if (prof(w.get(x, yy, z)).damage) return NaN;
  return s;
}

// Legacy helpers (player-sized).
export function passable(w, x, y, z) {
  const p = prof(w.get(x, y, z));
  return !p.solid && !p.damage;
}
// Can a body stand with its feet exactly at height y in this cell? (spawn
// checks; on a slab or carpet use standHeight for the real floor height).
export function standable(w, x, y, z, D = PLAYER_DIMS) { const s = nodeFloor(w, x, y, z, D); return !Number.isNaN(s) && s <= y + 0.001; }
// Floor height a body standing in cell (x, y, z) rests at, or NaN.
export function standHeight(w, x, y, z, D = PLAYER_DIMS) { return nodeFloor(w, x, y, z, D); }

// Can a body at (x, y, z) get to the centre of a node (tx, ts, tz) in a
// straight line? The box swept between the two (at the higher of the two
// levels, so stepping up a stair or dropping off a ledge counts) plus the
// column it would fall down must be free: never through a fence, a pane or
// a wall corner.
export function straightTo(w, x, y, z, tx, ts, tz, D = PLAYER_DIMS) {
  const hw = D.hw, lo = Math.max(y, ts);
  if (!boxFree(w, Math.min(x, tx) - hw, lo + EPS, Math.min(z, tz) - hw, Math.max(x, tx) + hw, lo + D.h, Math.max(z, tz) + hw)) return false;
  return lo - ts < 0.05 || boxFree(w, tx - hw, ts + EPS, tz - hw, tx + hw, lo + D.h, tz + hw);
}

// Nearest node to a world position: the body's own cell first, then the
// neighbours whose centre is closest, a few levels down (falling) and one up.
// A neighbour only counts if the body can walk straight to its centre, so a
// route (or an unstick hop) never starts on the far side of a fence or pane;
// strict = false falls back to any nearby node if none is reachable.
export function nearestNode(w, x, y, z, D = PLAYER_DIMS, r = 1, strict = false) {
  const fx = Math.floor(x), fz = Math.floor(z), fy = Math.floor(y + 0.01);
  const cells = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) cells.push([fx + dx, fz + dz, Math.hypot(fx + dx + 0.5 - x, fz + dz + 0.5 - z)]);
  cells.sort((a, b) => a[2] - b[2]);
  let loose = null;
  for (const dy of [0, -1, 1, -2, -3, -4, -5, 2]) {
    for (const [cx, cz, d] of cells) {
      if (d > r + 0.75) continue;
      const s = nodeFloor(w, cx, fy + dy, cz, D);
      if (Number.isNaN(s)) continue;
      if ((cx === fx && cz === fz) || straightTo(w, x, y, z, cx + 0.5, s, cz + 0.5, D)) return { x: cx, y: fy + dy, z: cz, s };
      loose ??= { x: cx, y: fy + dy, z: cz, s, loose: true };
    }
  }
  return strict ? null : loose;
}

// Drop the start/goal onto the nearest standable cell below (legacy).
export function groundCell(w, x, y, z) {
  const n = nearestNode(w, x, y, z, PLAYER_DIMS, 0);
  return n ? [n.x, n.y, n.z] : null;
}

// A free spot for a body near (x, y, z): its own position if clear, else the
// closest node centre within r blocks (spawns, teleports, getting unstuck).
export function findSpot(w, x, y, z, D = PLAYER_DIMS, r = 4) {
  if (boxFree(w, x - D.hw, y + EPS, z - D.hw, x + D.hw, y + D.h, z + D.hw)) {
    // Clear where we are; settle onto the floor if one is close below.
    return { x, y, z };
  }
  const fx = Math.floor(x), fy = Math.floor(y + 0.01), fz = Math.floor(z);
  let best = null, bd = Infinity;
  for (let dy = -2; dy <= 3; dy++)
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        // Exact distance from the body to the cell centre: a body poking into
        // a thin wall comes back out on the side it came from.
        const d = Math.hypot(fx + dx + 0.5 - x, fz + dz + 0.5 - z) + Math.abs(dy) * 0.7;
        if (d >= bd || d > r + 0.5) continue;
        const s = nodeFloor(w, fx + dx, fy + dy, fz + dz, D);
        if (!Number.isNaN(s)) { bd = d; best = { x: fx + dx + 0.5, y: s, z: fz + dz + 0.5 }; }
      }
  return best;
}

// ------------------------------------------------------------ search graph

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const key = (x, y, z) => (x & 1023) | ((y & 255) << 10) | ((z & 1023) << 18);

function dimsOf(o) {
  return { hw: o.hw ?? 0.3, h: o.h ?? 1.8, step: o.step ?? 0.6, jump: o.jumpH ?? 1.2 };
}

// Search context: world, body dims and a per-search cache of node floors.
function ctx(w, o) {
  const D = dimsOf(o);
  const cache = new Map();
  return {
    w, D, maxDrop: o.maxDrop ?? 3, parkour: o.parkour ?? true,
    node(x, y, z) {
      const k = key(x, y, z);
      let s = cache.get(k);
      if (s === undefined) { s = nodeFloor(w, x, y, z, D); cache.set(k, s); }
      return s;
    },
  };
}

// Box swept between two cell centres (a conservative AABB of the whole move).
function swept(S, ax, az, bx, bz, y0, y1) {
  const hw = S.D.hw;
  return boxFree(S.w, Math.min(ax, bx) + 0.5 - hw, y0, Math.min(az, bz) + 0.5 - hw, Math.max(ax, bx) + 0.5 + hw, y1, Math.max(az, bz) + 0.5 + hw);
}

// A solid block beside the cell at foot or head height to press into.
function pushable(w, x, y, z) {
  for (let yy = y; yy <= y + 1; yy++)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (prof(w.get(x + dx, yy, z + dz)).solid) return true;
  return false;
}
export const ladderPushable = pushable;

// Calls out(x, y, z, s, cost, move) for each move out of node c.
function expand(S, c, out) {
  const { w, D } = S;
  const sa = c.s;
  const feet = prof(w.get(c.x, c.y, c.z));
  // Ladders and water: straight up and down. Climbing a ladder needs
  // something to push against (physics climbs only while the body presses
  // into a wall), so a rope hanging in mid-air can be climbed down, not up.
  if (feet.liquid || (feet.climb && pushable(w, c.x, c.y, c.z))) {
    const su = S.node(c.x, c.y + 1, c.z);
    if (!Number.isNaN(su)) out(c.x, c.y + 1, c.z, su, 1.2, feet.liquid ? 'swim' : 'climb');
  }
  {
    const sd = S.node(c.x, c.y - 1, c.z);
    if (!Number.isNaN(sd) && sd < sa - 0.5) {
      const bp = prof(w.get(c.x, c.y - 1, c.z));
      if (feet.climb || feet.liquid || bp.climb || bp.liquid) out(c.x, c.y - 1, c.z, sd, 1, 'climb');
    }
  }
  const hw = D.hw;
  for (let d = 0; d < 8; d++) {
    const [dx, dz] = DIRS[d];
    const diag = d >= 4;
    const nx = c.x + dx, nz = c.z + dz;
    const base = diag ? 1.414 : 1;
    let found = false;
    // High jumpers (jump boost, leaping zombies): straight jumps up onto
    // ledges 2+ blocks higher, if there's head room for the whole jump.
    for (let yy = c.y + Math.ceil(D.jump - 0.2); !diag && yy >= c.y + 2; yy--) {
      const sb = S.node(nx, yy, nz);
      if (Number.isNaN(sb)) continue;
      const dh = sb - sa;
      if (dh > D.jump + EPS || dh <= 1.2) continue;
      if (!boxFree(w, c.x + 0.5 - hw, sa + EPS, c.z + 0.5 - hw, c.x + 0.5 + hw, sb + D.h, c.z + 0.5 + hw)) continue;
      if (!swept(S, c.x, c.z, nx, nz, sb + EPS, sb + D.h)) continue;
      out(nx, yy, nz, sb, base + 0.8 + dh * 0.6, 'up');
      break;
    }
    for (let yy = c.y + 1; yy >= c.y - S.maxDrop - 1; yy--) {
      const sb = S.node(nx, yy, nz);
      if (Number.isNaN(sb)) continue;
      const dh = sb - sa;
      if (dh > D.jump + EPS) continue;
      const np = prof(w.get(nx, yy, nz));
      const extra = (np.liquid ? 2 : 0) + np.slow;
      if (dh > D.step + EPS) {
        // Higher than a step: stairs (two small steps) or a jump.
        let stair = false;
        if (!diag && dh <= D.step * 2 + EPS) {
          const ex = dx ? (dx > 0 ? nx + hw + 0.05 : nx + 1 - hw - 0.05) : nx + 0.5;
          const ez = dz ? (dz > 0 ? nz + hw + 0.05 : nz + 1 - hw - 0.05) : nz + 0.5;
          const se = support(w, ex, ez, c.y, hw);
          stair = !Number.isNaN(se) && se - sa <= D.step + EPS && sb - se <= D.step + EPS;
        }
        if (diag && !stair) break;
        if (!stair && !boxFree(w, c.x + 0.5 - hw, sa + EPS, c.z + 0.5 - hw, c.x + 0.5 + hw, sb + D.h, c.z + 0.5 + hw)) break;
        if (!swept(S, c.x, c.z, nx, nz, sb + EPS, sb + D.h)) break;
        out(nx, yy, nz, sb, base + (stair ? 0.3 : 0.8) + extra, stair ? 'walk' : 'up');
        found = true;
        break;
      }
      if (dh >= -D.step - EPS) {
        const lo = Math.max(sa, sb);
        if (!swept(S, c.x, c.z, nx, nz, lo + EPS, lo + D.h)) break;
        out(nx, yy, nz, sb, base + extra + (Math.abs(dh) > 0.05 ? 0.15 : 0), 'walk');
        found = true;
        break;
      }
      // Drop off an edge.
      if (-dh > S.maxDrop + 0.01) break;
      if (!swept(S, c.x, c.z, nx, nz, sa + EPS, sa + D.h)) break;
      if (!boxFree(w, nx + 0.5 - hw, sb + EPS, nz + 0.5 - hw, nx + 0.5 + hw, sa + D.h, nz + 0.5 + hw)) break;
      out(nx, yy, nz, sb, base + -dh * 0.5 + extra, 'drop');
      found = true;
      break;
    }
    // Parkour: jump a 1-3 block gap (straight only) when there's no floor next to us.
    if (!found && S.parkour && !diag && hw <= 0.5) {
      if (!boxFree(w, c.x + 0.5 - hw, sa + EPS, c.z + 0.5 - hw, c.x + 0.5 + hw, sa + D.h + 1.2, c.z + 0.5 + hw)) continue;
      for (let gap = 2; gap <= 4; gap++) {
        let clear = true;
        for (let k = 1; k < gap && clear; k++) {
          const kx = c.x + dx * k, kz = c.z + dz * k;
          clear = boxFree(w, kx + 0.5 - hw, sa + EPS, kz + 0.5 - hw, kx + 0.5 + hw, sa + D.h + 1.2, kz + 0.5 + hw);
        }
        if (!clear) break;
        const lx = c.x + dx * gap, lz = c.z + dz * gap;
        let landed = false;
        for (const dy of [0, -1, 1, -2]) {
          const sl = S.node(lx, c.y + dy, lz);
          if (Number.isNaN(sl)) continue;
          const dh = sl - sa;
          if (dh > (gap <= 3 ? 1.0 : 0.05) || dh < -2.5) continue;
          if (!swept(S, c.x, c.z, lx, lz, Math.max(sa, sl) + EPS, Math.max(sa, sl) + D.h)) continue;
          out(lx, c.y + dy, lz, sl, gap * 1.6 + 2, 'jump');
          landed = true;
          break;
        }
        if (landed) break;
      }
    }
  }
}

// ------------------------------------------------------------ A*

export const navStats = { searches: 0, nodes: 0, ms: 0, last: 0, fails: 0, complete: false };

class Heap {
  constructor() { this.a = []; }
  push(n) {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; }
    a[i] = n;
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      let i = 0;
      const n = a.length;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i, mf = last.f;
        if (l < n && a[l].f < mf) { m = l; mf = a[l].f; }
        if (r < n && a[r].f < mf) m = r;
        if (m === i) break;
        a[i] = a[m]; i = m;
      }
      a[i] = last;
    }
    return top;
  }
  get size() { return this.a.length; }
}

// opts: { maxNodes, maxDrop, parkour, near, partial, hw, h, step, jumpH }
// Returns [[x, y, z, move, s], ...] from start (exclusive) to goal, or null.
export function findPath(w, from, to, opts = {}) {
  const t0 = performance.now();
  const S = ctx(w, opts);
  const maxNodes = opts.maxNodes ?? 2500;
  const near = opts.near ?? 0;
  const st = nearestNode(w, from.x, from.y, from.z, S.D, 1);
  navStats.searches++;
  if (!st) { navStats.fails++; navStats.last = 0; return null; }
  const gx = Math.floor(to.x), gy = Math.floor(to.y + 0.01), gz = Math.floor(to.z);
  const h = (x, y, z) => {
    const ax = Math.abs(x - gx), az = Math.abs(z - gz);
    return Math.max(ax, az) + 0.414 * Math.min(ax, az) + Math.abs(y - gy) * 0.8;
  };
  const open = new Heap();
  const seen = new Map();
  const start = { x: st.x, y: st.y, z: st.z, s: st.s, g: 0, f: h(st.x, st.y, st.z), parent: null, move: 'walk' };
  open.push(start);
  seen.set(key(st.x, st.y, st.z), 0);
  let best = start, bestH = start.f;
  let n = 0;
  let c = null;
  const add = (x, y, z, s, cost, move) => {
    const k = key(x, y, z);
    const g = c.g + cost;
    const old = seen.get(k);
    if (old !== undefined && old <= g) return;
    seen.set(k, g);
    open.push({ x, y, z, s, g, f: g + h(x, y, z) * 1.15, parent: c, move });
  };
  let result = null;
  while (open.size && n++ < maxNodes) {
    c = open.pop();
    if (seen.get(key(c.x, c.y, c.z)) < c.g) continue;   // stale entry
    const hc = h(c.x, c.y, c.z);
    if (hc < bestH) { best = c; bestH = hc; }
    const flat = Math.hypot(c.x + 0.5 - to.x, c.z + 0.5 - to.z);
    if ((c.x === gx && c.z === gz && Math.abs(c.y - gy) <= 1) || (near && flat <= near && Math.abs(c.y - gy) <= 2)) { result = unwind(c); break; }
    expand(S, c, add);
  }
  navStats.complete = !!result;
  if (!result && opts.partial && best !== start) result = unwind(best);
  if (!result) navStats.fails++;
  navStats.nodes += n;
  navStats.last = n;
  navStats.ms += performance.now() - t0;
  return result;
}

function unwind(n) {
  const out = [];
  while (n.parent) { out.push([n.x, n.y, n.z, n.move, n.s]); n = n.parent; }
  return out.reverse();
}

// Dijkstra flood from a position over the move graph: every reachable node
// within maxNodes, each with its path cost g and parent. Used to pick flee
// spots, cover and posts without one A* per candidate. Returns
// { nodes: [...], pathTo(node) } or null.
export function flood(w, from, opts = {}) {
  const t0 = performance.now();
  const S = ctx(w, opts);
  const st = nearestNode(w, from.x, from.y, from.z, S.D, 1);
  if (!st) return null;
  const maxNodes = opts.maxNodes ?? 400, maxCost = opts.maxCost ?? Infinity;
  const open = new Heap();
  const best = new Map();
  const nodes = [];
  const start = { x: st.x, y: st.y, z: st.z, s: st.s, g: 0, f: 0, parent: null, move: 'walk', climbs: 0 };
  open.push(start);
  best.set(key(st.x, st.y, st.z), start);
  let c = null;
  const add = (x, y, z, s, cost, move) => {
    const k = key(x, y, z);
    const g = c.g + cost;
    if (g > maxCost) return;
    const old = best.get(k);
    if (old && old.g <= g) return;
    const n = { x, y, z, s, g, f: g, parent: c, move, climbs: c.climbs + (move === 'climb' && y > c.y ? 1 : 0) };
    best.set(k, n);
    open.push(n);
  };
  const done = new Set();
  while (open.size && nodes.length < maxNodes) {
    c = open.pop();
    const k = key(c.x, c.y, c.z);
    if (done.has(k) || best.get(k) !== c) continue;
    done.add(k);
    nodes.push(c);
    expand(S, c, add);
  }
  navStats.ms += performance.now() - t0;
  navStats.nodes += nodes.length;
  return { nodes, start, pathTo: unwind, has: (x, y, z) => done.has(key(x, y, z)), get: (x, y, z) => best.get(key(x, y, z)) };
}

// Is there a direct move between two neighbouring nodes? (used to tell
// which ways lead into an area).
export function moveExists(w, a, b, opts = {}) {
  const S = ctx(w, opts);
  let ok = false;
  const sa = S.node(a.x, a.y, a.z);
  if (Number.isNaN(sa)) return false;
  expand(S, { x: a.x, y: a.y, z: a.z, s: sa }, (x, y, z) => { if (x === b.x && y === b.y && z === b.z) ok = true; });
  return ok;
}

// Per-tick node budget shared by every bot in a game.
const budget = { game: null, tick: -1, left: 0 };
export function takeBudget(game, want) {
  if (budget.game !== game || budget.tick !== game.tickN) { budget.game = game; budget.tick = game.tickN; budget.left = game.navTickBudget ?? 4000; }
  if (budget.left < Math.min(want, 300)) return 0;
  const n = Math.min(want, budget.left);
  budget.left -= n;
  return n;
}
export function refundBudget(game, n) { if (budget.game === game && budget.tick === game.tickN) budget.left += Math.max(0, n); }

// ------------------------------------------------------------ line of sight

// Walks the cells on the segment a->b (Amanatides & Woo). test(prof) returns
// 0 (pass), 1 (blocks) or 2 (check its boxes `boxesOf(prof)`).
function traceBlocked(w, ax, ay, az, bx, by, bz, mode) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  let x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
  const ex = Math.floor(bx), ey = Math.floor(by), ez = Math.floor(bz);
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
  const tdx = sx ? Math.abs(1 / dx) : Infinity, tdy = sy ? Math.abs(1 / dy) : Infinity, tdz = sz ? Math.abs(1 / dz) : Infinity;
  let tmx = sx > 0 ? (x + 1 - ax) * tdx : sx < 0 ? (ax - x) * tdx : Infinity;
  let tmy = sy > 0 ? (y + 1 - ay) * tdy : sy < 0 ? (ay - y) * tdy : Infinity;
  let tmz = sz > 0 ? (z + 1 - az) * tdz : sz < 0 ? (az - z) * tdz : Infinity;
  const maxSteps = Math.abs(ex - x) + Math.abs(ey - y) + Math.abs(ez - z) + 1;
  for (let i = 0; i <= maxSteps; i++) {
    const p = prof(w.get(x, y, z));
    const k = mode === 'see' ? p.see : p.solid ? (p.full ? 1 : 2) : 0;
    if (k === 1) return true;
    if (k === 2) {
      const boxes = mode === 'see' ? p.seeBoxes : boxesAt(w, x, y, z, p);
      for (const c of boxes) if (segHitsBox(ax, ay, az, dx, dy, dz, x + c[0], y + c[1], z + c[2], x + c[3], y + c[4], z + c[5])) return true;
    }
    if (x === ex && y === ey && z === ez) break;
    if (tmx < tmy && tmx < tmz) { if (tmx > 1) break; x += sx; tmx += tdx; }
    else if (tmy < tmz) { if (tmy > 1) break; y += sy; tmy += tdy; }
    else { if (tmz > 1) break; z += sz; tmz += tdz; }
  }
  return false;
}

function segHitsBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let t0 = 0, t1 = 1;
  const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] <= lo[i] || o[i] >= hi[i]) return false; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return false;
  }
  return true;
}

// Physical line between two points: no block collision box in between
// (glass, panes and fences count; plants, ladders and water don't). Used for
// melee "no hitting through walls" checks.
export function canSee(w, ax, ay, az, bx, by, bz) {
  return !traceBlocked(w, ax, ay, az, bx, by, bz, 'solid');
}

// What eyes can see: opaque blocks and dense leaves block, glass / panes /
// bars / plants don't; shaped blocks block only with their own boxes.
export function canSeeVisual(w, ax, ay, az, bx, by, bz) {
  return !traceBlocked(w, ax, ay, az, bx, by, bz, 'see');
}

// Bullet ray: like World.raycast, but only blocks that stop a bullet count
// (solid blocks; shaped ones by their collision boxes, so shots pass over a
// slab, between fence posts, through ladders, plants and cobwebs). Returns
// { x, y, z, id, nx, ny, nz, dist } or null. Offered for runtime fireGun;
// bots use game.shotRay when the runtime provides it.
export function shotRay(w, ox, oy, oz, dx, dy, dz, maxDist) {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
  const tdx = sx ? Math.abs(1 / dx) : Infinity, tdy = sy ? Math.abs(1 / dy) : Infinity, tdz = sz ? Math.abs(1 / dz) : Infinity;
  let tmx = sx > 0 ? (x + 1 - ox) * tdx : sx < 0 ? (ox - x) * tdx : Infinity;
  let tmy = sy > 0 ? (y + 1 - oy) * tdy : sy < 0 ? (oy - y) * tdy : Infinity;
  let tmz = sz > 0 ? (z + 1 - oz) * tdz : sz < 0 ? (oz - z) * tdz : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  while (t <= maxDist) {
    const id = w.get(x, y, z);
    const p = id ? prof(id) : EMPTY;
    if (p.solid) {
      if (p.full) return { x, y, z, id, nx, ny, nz, dist: t };
      // Nearest entry into one of its boxes along the ray.
      let best = Infinity, bn = null;
      for (const c of boxesAt(w, x, y, z, p)) {
        const hit = rayBox(ox, oy, oz, dx, dy, dz, x + c[0], y + c[1], z + c[2], x + c[3], y + c[4], z + c[5]);
        if (hit && hit.t < best) { best = hit.t; bn = hit.n; }
      }
      if (bn && best <= maxDist) return { x, y, z, id, nx: bn[0], ny: bn[1], nz: bn[2], dist: Math.max(best, t) };
    }
    if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; nx = -sx; ny = 0; nz = 0; }
    else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; nx = 0; ny = -sy; nz = 0; }
    else { z += sz; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -sz; }
  }
  return null;
}

function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let t0 = 0, t1 = Infinity, n = [0, 0, 0];
  const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
    let na = -Math.sign(d[i]);
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) { t0 = a; n = [0, 0, 0]; n[i] = na; }
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  return { t: t0, n };
}
