// Frostspring Spires: a hand-planned parkour course (the other courses come
// from the random planner in courses.js). A winter festival town of slate
// roofed towers on a frozen lake, with springy trampolines everywhere.
//
//   Stage 1, Frozen Ramparts: two and three block gaps along the snowy town
//   walls, steps up, an ice runway that slides you into a long jump, a
//   trampoline pit and a chain of trampolines.
//   Stage 2, Twin Spires: in through the door of the first tower and up its
//   inside (a trampoline pit, then ledges round the inner walls), out of a
//   high window over a broken bridge (ice on the last span) to the second
//   tower, round its outside on ledges and trampoline balconies to its roof.
//   Stage 3, Springtop Roofs: down onto a trampoline, over house roofs and an
//   icy ridge, a falling chain of trampolines (each bounce higher than the
//   last), then round the outside of the Frost Spire to the finish on top.
//
// Same layout every game (best times stay comparable). Returns the same
// layout object as courses.js buildThemed. No browser imports (runs in Node).
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { hash, makeCtx, pine, scatter, plants, cottage } from './scenes.js';

export const SPIRES_INFO = { id: 'spires', name: 'Frostspring Spires', color: '#7ad8ff', sub: 'Slide on ice and bounce up the frozen towers' };
const ACCENT = '#7ad8ff', RGB = [122, 216, 255];
const STAGES = ['Frozen Ramparts', 'Twin Spires', 'Springtop Roofs'];
const SEED = 9808;
const GROUND = 6;

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];     // heading 0 = +x, 1 = +z, 2 = -x, 3 = -z
const yawOf = (h) => Math.atan2(-DIRS[h][0], -DIRS[h][1]);
// A cell f ahead and l to the side (+l = heading turned a quarter clockwise).
const at = (h, c, f, l, dy = 0) => ({ x: c.x + DIRS[h][0] * f + DIRS[(h + 1) % 4][0] * l, y: c.y + dy, z: c.z + DIRS[h][1] * f + DIRS[(h + 1) % 4][1] * l });

// Positions round a tower (offsets from its middle; the tower's walls are
// |dx|, |dz| <= 3). Each has the cells of its ledge and the cell the route
// aims for (always on the inner column, next to the wall). Order: south
// middle, then on round past the east, north and west faces.
const RING = [
  { k: 'S', c: [-1, 1, -5, -4], n: [0, -4] }, { k: 'SE', c: [4, 5, -5, -4], n: [4, -4] },
  { k: 'E', c: [4, 5, -1, 1], n: [4, 0] }, { k: 'NE', c: [4, 5, 4, 5], n: [4, 4] },
  { k: 'N', c: [-1, 1, 4, 5], n: [0, 4] }, { k: 'NW', c: [-5, -4, 4, 5], n: [-4, 4] },
  { k: 'W', c: [-5, -4, -1, 1], n: [-4, 0] }, { k: 'SW', c: [-5, -4, -5, -4], n: [-4, -4] },
];
// Inside the first tower (walls at |d| = 4, inside |d| <= 3): ledges in the
// corners (2 x 2) and the middles of the walls (1 wide, 2 deep), one gap apart.
const INNER = {
  E: { c: [2, 3, 0, 0], n: [2, 0] }, NE: { c: [2, 3, 2, 3], n: [2, 2] }, N: { c: [0, 0, 2, 3], n: [0, 2] }, NW: { c: [-3, -2, 2, 3], n: [-2, 2] },
  W: { c: [-3, -2, 0, 0], n: [-2, 0] }, SW: { c: [-3, -2, -3, -2], n: [-2, -2] }, S: { c: [0, 0, -3, -2], n: [0, -2] }, SE: { c: [2, 3, -3, -2], n: [2, -2] },
};

// ------------------------------------------------------------ the plan
function plan() {
  const S = [], X = [];
  const out = { cps: [], nodes: [], labels: [], gate: [], stages: [], coins: [], fail: [B.SNOW, B.PACKED_ICE, B.GRAVEL, B.LOAM, B.STONE, B.DUSK],
    stageInfo: STAGES.map((n, i) => ({ name: n, color: ACCENT, rgb: RGB, i })) };
  let stage = 0, h = 0;
  const node = (p, kind = 'jump', o = {}) => { out.nodes.push({ x: p.x, y: p.y, z: p.z, top: p.y + 1, kind, ...o }); return out.nodes.length - 1; };
  const coin = (x, y, z) => out.coins.push({ x, y, z });
  const box = (role, x0, x1, z0, z1, y, o = {}) => { const st = { role, x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y, stage, h, k: S.length, ...o }; S.push(st); return st; };
  const mk = (role, c, f0, f1, l0, l1, dy, o = {}) => { const a = at(h, c, f0, l0, dy), b = at(h, c, f1, l1, dy); return box(role, a.x, b.x, a.z, b.z, c.y + dy, o); };
  const cpAt = (p, hs, yaw, o = {}) => {
    X.push([p.x, p.y, p.z, B.CHECKPOINT]);
    const i = out.cps.length;
    const ni = node(p, 'cp', { cp: i });
    out.cps.push({ x: p.x + 0.5, y: p.y + 1, z: p.z + 0.5, yaw, box: [p.x - hs, p.y, p.z - hs, p.x + hs + 1, p.y + 3, p.z + hs + 1], stage, node: ni });
    if (o.stage) {
      stage++;
      out.cps[i].stage = stage;
      out.stages.push({ name: STAGES[stage], cp: i });
      out.labels.push({ text: STAGES[stage].toUpperCase(), sub: `Stage ${stage + 1}`, color: ACCENT, x: p.x + 0.5, y: p.y + 4.6, z: p.z + 0.5, big: true });
    } else out.labels.push({ text: `CHECKPOINT ${i}`, color: ACCENT, x: p.x + 0.5, y: p.y + 3.4, z: p.z + 0.5 });
    coin(p.x + 0.5, p.y + 1.8, p.z + 0.5);
    return i;
  };

  // ---- start pad behind a glass gate (heading +x), like the other courses
  const Y = 14, SZ0 = 20, X1 = 11;
  S.push({ role: 'start', h: 0, x0: 3, x1: X1, z0: SZ0 - 4, z1: SZ0 + 4, y: Y, stage: 0, k: 0 });
  for (let z = SZ0 - 4; z <= SZ0 + 4; z++) X.push([X1, Y, z, B.START]);
  for (const z of [SZ0 - 4, SZ0 + 4]) for (const x of [3, X1]) { X.push([x, Y + 1, z, B.FENCE_PINE]); X.push([x, Y + 2, z, B.LANTERN]); }
  for (let z = SZ0 - 3; z <= SZ0 + 3; z++) for (let y = Y + 1; y <= Y + 3; y++) { X.push([X1 - 1, y, z, B.LOBBY_GLASS]); out.gate.push([X1 - 1, y, z]); }
  out.start = { x: 6.5, y: Y + 1, z: SZ0 + 0.5, yaw: yawOf(0) };
  out.spawns = [];
  for (let z = SZ0 - 3; z <= SZ0 + 3; z += 2) for (const x of [5.5, 7.5]) out.spawns.push({ x, y: Y + 1, z: z + 0.5, yaw: yawOf(0) });
  out.line = { axis: 'x', v: X1 - 0.95, dir: 1 };
  out.labels.push({ text: 'START', sub: SPIRES_INFO.name, color: '#ffffff', x: 7, y: Y + 5.5, z: SZ0 + 0.5, big: true });
  out.cps.push({ x: 6.5, y: Y + 1, z: SZ0 + 0.5, yaw: yawOf(0), box: [4, Y, SZ0 - 3, X1 + 1, Y + 3, SZ0 + 4], stage: 0, start: true, node: -1 });
  out.stages.push({ name: STAGES[0], cp: 0 });

  let cur = { x: X1, y: Y, z: SZ0 };
  // A station `gap` blocks ahead, `len` long, a / b wide to the left / right,
  // dy up. The landing node sits on its second row. Moves cur to its front row.
  const hop = (gap, dy, len, a = 1, b = 1, o = {}) => {
    const st = mk(o.role ?? 'wall', cur, gap + 1, gap + len, -a, b, dy, o);
    node(at(h, cur, gap + 1 + Math.min(1, len - 1), 0, dy));
    if (len >= 5) node(at(h, cur, gap + len - 1, 0, dy), 'walk');
    if (gap >= 2 && o.coin !== false) { const m = at(h, cur, (gap + 1) / 2, 0, 0); coin(m.x + 0.5, Math.max(cur.y, cur.y + dy) + 2.3, m.z + 0.5); }
    cur = at(h, cur, gap + len, 0, dy);
    return st;
  };
  // A trampoline pad (a row of trampolines `len` long, a / b wide).
  const tramp = (gap, dy, len = 1, a = 1, b = 1) => {
    const st = mk('tramp', cur, gap + 1, gap + len, -a, b, dy);
    node(at(h, cur, gap + 1 + (len > 1 ? 1 : 0), 0, dy), 'jump', { tramp: true });
    coin(...(() => { const m = at(h, cur, gap + 1, 0, dy); return [m.x + 0.5, m.y + 4, m.z + 0.5]; })());
    cur = at(h, cur, gap + len, 0, dy);
    return st;
  };
  // Checkpoint platform (2 hs + 1 square) `gap` ahead; turnTo = heading after it.
  const checkpoint = (gap, hs, o = {}) => {
    const c = at(h, cur, gap + 1 + hs, 0, 0);
    mk(o.role ?? 'cp', cur, gap + 1, gap + 1 + 2 * hs, -hs, hs, 0);
    const i = cpAt(c, hs, yawOf(o.turnTo ?? h), o);
    return { c, i };
  };

  // ================= Stage 1: Frozen Ramparts (heading +x)
  hop(2, 0, 3);                          // two block gaps along the wall
  hop(2, 0, 3);
  hop(1, 1, 2, 1, 1, { role: 'step' });  // one block up, twice
  hop(1, 1, 2, 1, 1, { role: 'step' });
  hop(3, 0, 4);                          // a three block gap
  hop(2, 0, 6, 1, 1, { role: 'ice' });   // an ice runway: you slide...
  hop(2, 0, 3);                          // ...and jump off its slippery end
  tramp(2, -2, 2);                       // down into a trampoline pit
  hop(1, 3, 3);                          // and bounced up onto the next wall
  {
    const { c } = checkpoint(2, 1);
    cur = at(h, c, 1, 0, 0);
  }
  tramp(2, -1, 1);                       // a chain of trampolines, each bounce higher
  tramp(2, 0, 1);
  tramp(2, 0, 1);
  hop(2, 3, 3);
  hop(2, 0, 3);
  hop(2, -1, 5, 1, 1, { role: 'ice' });  // another icy stretch
  hop(2, 0, 3);
  hop(3, 0, 3);                          // and a three block gap
  // Turn platform: stage 2 heads +z.
  let turn;
  {
    const { c } = checkpoint(2, 2, { role: 'turn', turnTo: 1, stage: true });
    turn = c;
    h = 1;
    cur = at(h, c, 2, 0, 0);
  }

  // ================= Stage 2: Twin Spires
  hop(2, 0, 3, 1, 1, { role: 'bridge' });
  // Tower A: the door sill is 3 ahead; inside floor at the route's height.
  const A = { x: turn.x, z: cur.z + 3 + 4, y: cur.y, top: 0 };
  const Yf = A.y;
  box('sill', A.x - 1, A.x + 1, A.z - 4, A.z - 4, Yf);
  node({ x: A.x, y: Yf, z: A.z - 4 }, 'walk');
  cpAt({ x: A.x, y: Yf, z: A.z - 2 }, 1, yawOf(1));
  box('afloor', A.x - 3, A.x + 3, A.z - 3, A.z + 3, Yf);
  // The trampoline pit in the middle of the floor.
  box('tramp', A.x - 1, A.x + 1, A.z - 1, A.z + 1, Yf - 1, { inside: true });
  node({ x: A.x, y: Yf - 1, z: A.z }, 'jump', { tramp: true });
  coin(A.x + 0.5, Yf + 4, A.z + 0.5);
  // Ledges round the inner walls, one block up each.
  const inner = [['E', 2], ['NE', 3], ['N', 4], ['NW', 5], ['W', 6], ['SW', 7], ['S', 8], ['SE', 9], ['E', 10], ['NE', 11]];
  for (const [k, dy] of inner) {
    const L = INNER[k];
    box('inledge', A.x + L.c[0], A.x + L.c[1], A.z + L.c[2], A.z + L.c[3], Yf + dy, { inside: true, pos: k });
    node({ x: A.x + L.n[0], y: Yf + dy, z: A.z + L.n[1] });
    if (dy % 3 === 0) coin(A.x + L.n[0] + 0.5, Yf + dy + 2, A.z + L.n[1] + 0.5);
  }
  const yb = Yf + 11;
  A.top = Yf + 16;
  A.exit = { x0: A.x + 1, x1: A.x + 3, y: yb };
  // Out of the north window over the broken bridge (3 wide, along x = A.x + 2).
  const bx = A.x + 2;
  box('sill', bx - 1, bx + 1, A.z + 4, A.z + 4, yb);
  box('bridge', bx - 1, bx + 1, A.z + 5, A.z + 8, yb);
  node({ x: bx, y: yb, z: A.z + 6 }, 'walk');
  node({ x: bx, y: yb, z: A.z + 8 }, 'walk');
  h = 1;
  cur = { x: bx, y: yb, z: A.z + 8 };
  hop(3, 0, 3, 1, 1, { role: 'bridge' });
  hop(2, 0, 6, 1, 1, { role: 'icebridge' });
  // Tower B: its south ledge is two past the bridge's end.
  const Bt = { x: bx, z: cur.z + 3 + 5, y: yb };
  {
    const R = RING[0];
    box('ledge', Bt.x + R.c[0], Bt.x + R.c[1], Bt.z + R.c[2], Bt.z + R.c[3], yb, { tower: 'B', pos: 'S' });
    coin(Bt.x + 0.5, yb + 2.3, cur.z + 2.5);
    cpAt({ x: Bt.x + R.n[0] - 1, y: yb, z: Bt.z + R.n[1] }, 1, yawOf(0));     // (its west end: a run-up to the next jump)
  }
  // Round the outside: T = trampoline balcony two below (it bounces you up
  // three, onto the next ledge), L = a ledge one up.
  const ring = (T, start, lv, kinds) => {
    let i = start;
    for (const kd of kinds) {
      i = (i + 1) % 8;
      const R = RING[i];
      const tr = kd === 'T';
      const y = tr ? lv - 2 : lv + 1;
      box(tr ? 'tramp' : 'ledge', T.x + R.c[0], T.x + R.c[1], T.z + R.c[2], T.z + R.c[3], y, { tower: T.id, pos: R.k, ring: true });
      node({ x: T.x + R.n[0], y, z: T.z + R.n[1] }, 'jump', tr ? { tramp: true } : {});
      if (tr) coin(T.x + R.n[0] + 0.5, y + 4.5, T.z + R.n[1] + 0.5);
      lv = tr ? y + 2 : y;
    }
    return { i, lv };
  };
  Bt.id = 'B';
  // One lap; a trampoline never has another ledge above it (its bounce
  // needs the room).
  const rb = ring(Bt, 0, yb, ['L', 'T', 'L', 'L', 'T', 'L', 'L', 'L']);
  // Onto the roof (one up from the south ledge): stage 3 starts there.
  Bt.top = rb.lv + 1;
  box('roof', Bt.x - 3, Bt.x + 3, Bt.z - 3, Bt.z + 3, Bt.top, { tower: 'B' });
  node({ x: Bt.x, y: Bt.top, z: Bt.z - 2 }, 'jump');
  cpAt({ x: Bt.x, y: Bt.top, z: Bt.z }, 1, yawOf(2), { stage: true });
  node({ x: Bt.x - 2, y: Bt.top, z: Bt.z + 2 }, 'walk');

  // ================= Stage 3: Springtop Roofs (heading -x)
  h = 2;
  cur = { x: Bt.x - 3, y: Bt.top, z: Bt.z + 2 };
  tramp(2, -4, 1);                       // a long drop onto a trampoline...
  hop(2, 4, 3, 1, 1, { role: 'house' }); // ...throws you up onto a roof
  hop(2, 0, 5, 1, 1, { role: 'iceridge' });
  hop(2, 0, 3, 1, 1, { role: 'house' });
  hop(2, -1, 3, 1, 1, { role: 'house' });
  tramp(2, -2, 1);                       // a falling chain: each bounce higher
  tramp(2, -1, 1);
  tramp(2, -1, 1);
  hop(2, 4, 3, 1, 1, { role: 'house' });
  hop(1, 1, 2, 1, 1, { role: 'step' });
  hop(1, 1, 2, 1, 1, { role: 'step' });
  {
    const { c } = checkpoint(2, 1);
    cur = at(h, c, 1, 0, 0);
  }
  hop(2, 0, 3);
  hop(3, 0, 3);
  // The Frost Spire: its east ledge three past the last wall.
  const Lm = { id: 'L', x: cur.x - 4 - 5, z: cur.z, y: cur.y };
  {
    const R = RING[2];
    box('ledge', Lm.x + R.c[0], Lm.x + R.c[1], Lm.z + R.c[2], Lm.z + R.c[3], cur.y, { tower: 'L', pos: 'E' });
    node({ x: Lm.x + R.n[0], y: cur.y, z: Lm.z + R.n[1] });
  }
  const r1 = ring(Lm, 2, cur.y, ['T', 'L', 'L', 'L', 'L', 'L']);
  // Checkpoint on the south ledge (the last L above), then one more lap.
  {
    const n = out.nodes[out.nodes.length - 1];
    out.nodes.pop();
    cpAt({ x: n.x - 1, y: n.y, z: n.z }, 1, yawOf(0));
  }
  const r2 = ring(Lm, r1.i, r1.lv, ['L', 'L', 'L', 'T', 'L', 'L']);
  Lm.top = r2.lv + 1;
  box('finish', Lm.x - 3, Lm.x + 3, Lm.z - 3, Lm.z + 3, Lm.top, { tower: 'L' });
  {
    const R = RING[r2.i];
    node({ x: Lm.x + Math.sign(R.n[0]) * 2, y: Lm.top, z: Lm.z + Math.sign(R.n[1]) * 2 }, 'jump');
    const y = Lm.top;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) X.push([Lm.x + dx, y, Lm.z + dz, B.FINISH]);
    out.finish = { x: Lm.x + 0.5, y: y + 1, z: Lm.z + 0.5, box: [Lm.x - 2, y, Lm.z - 2, Lm.x + 3, y + 4, Lm.z + 3] };
    node({ x: Lm.x, y, z: Lm.z }, 'pad');
    out.labels.push({ text: 'FINISH', sub: SPIRES_INFO.name, color: '#ffe14a', x: Lm.x + 0.5, y: y + 8, z: Lm.z + 0.5, big: true });
    Lm.entry = { x: Lm.x + RING[r2.i].n[0], z: Lm.z + RING[r2.i].n[1] };
  }
  return { S, X, out, A, Bt, Lm, turn };
}

// ------------------------------------------------------------ building

const SNOWCAP = B.POWDER_WHITE;
const STONE = (x, y, z) => { const v = hash(x, y, z); return v < 0.14 ? B.DUSK_CRACKED : v < 0.22 ? B.DUSK_MOSSY : B.DUSK_BRICKS; };
const cellsOf = (st) => { const o = []; for (let z = st.z0; z <= st.z1; z++) for (let x = st.x0; x <= st.x1; x++) o.push([x, z]); return o; };

// A tower: a square shaft of stone (hollow with a floor if `hollow`) from
// the ground up to `top`, chalk bands, arched windows, a slate spire on top.
function tower(C, cx, cz, R, top, o = {}) {
  const g = C.gmin(cx - R - 1, cz - R - 1, cx + R + 1, cz + R + 1);
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === R || Math.abs(dz) === R, corner = Math.abs(dx) === R && Math.abs(dz) === R;
    for (let y = g + 1; y <= top; y++) {
      if (o.hollow && !edge && y > (o.floor ?? g)) continue;
      let b = corner ? B.CHALK_BRICKS : (y - g) % 6 === 0 ? B.CHALK_TILES : y <= g + 2 ? B.COBBLE : STONE(x, y, z);
      if (edge && !corner && (y - g) % 6 === 3 && (dx === 0 || dz === 0) && y < top - 1) b = B.WINDOW_ARCH;
      C.put(x, y, z, b);
    }
  }
  // Roof cap and a pointed slate spire.
  if (o.spire !== false) {
    const y0 = top + (o.spireGap ?? 1);
    for (let t = 0; t <= R; t++) {
      const r = R - t;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const f = Math.abs(dx) === r ? (dx > 0 ? 1 : 0) : (dz > 0 ? 3 : 2);
        C.put(cx + dx, y0 + t, cz + dz, r === 0 ? B.SLATE : (Math.abs(dx) === r && Math.abs(dz) === r) ? B.SLATE : B.STAIRS_SLATE_BRICK + f);
      }
    }
    C.put(cx, y0 + R + 1, cz, B.FENCE_PINE); C.put(cx, y0 + R + 2, cz, o.flag ?? B.BANNER_BLUE);
  }
}

// One lane station.
function dress(C, st, k) {
  const cells = cellsOf(st), y = st.y;
  const lat = st.h % 2 === 0 ? 'z' : 'x';
  const side = (x, z) => (lat === 'z' ? z === st.z0 || z === st.z1 : x === st.x0 || x === st.x1);
  switch (st.role) {
    case 'tramp': {
      for (const [x, z] of cells) {
        C.put(x, y, z, B.TRAMPOLINE);
        if (st.inside || st.ring) continue;
        C.put(x, y - 1, z, B.PINE_PLANKS);
        // Pine legs under the corners of the pad.
        if ((x === st.x0 || x === st.x1) && (z === st.z0 || z === st.z1)) for (let yy = y - 2; yy > C.G(x, z); yy--) C.put(x, yy, z, B.PINE_LOG);
      }
      break;
    }
    case 'ice': case 'icebridge': case 'iceridge': {
      for (const [x, z] of cells) {
        C.put(x, y, z, B.ICE);
        if (st.role === 'icebridge') { C.put(x, y - 1, z, B.PINE_PLANKS); continue; }
        if (st.role === 'iceridge') { houseUnder(C, st, x, z); continue; }
        C.put(x, y - 1, z, B.PACKED_ICE);
        for (let yy = y - 2; yy > C.G(x, z); yy--) C.put(x, yy, z, STONE(x, yy, z));
      }
      if (st.role === 'iceridge') houseWalls(C, st, k);
      if (st.role === 'icebridge') bridgeRails(C, st);
      break;
    }
    case 'bridge': case 'sill': {
      for (const [x, z] of cells) C.put(x, y, z, st.role === 'sill' ? B.CHALK_TILES : (x + z) % 3 ? B.PINE_PLANKS : B.PLANKS_DARK);
      if (st.role === 'bridge') bridgeRails(C, st);
      break;
    }
    case 'house': {
      for (const [x, z] of cells) { C.put(x, y, z, B.SLATE); houseUnder(C, st, x, z); }
      houseWalls(C, st, k);
      break;
    }
    case 'cp': case 'turn': case 'step': case 'wall': default: {
      // Town wall towers: stone shafts with a snow cap and a chalk trim.
      for (const [x, z] of cells) {
        C.put(x, y, z, st.role === 'cp' || st.role === 'turn' ? B.CHALK_TILES : st.role === 'step' ? B.DUSK_TILES : B.DUSK_POLISHED);
        for (let yy = y - 1; yy > C.G(x, z); yy--) C.put(x, yy, z, yy === y - 1 ? B.CHALK_BRICKS : STONE(x, yy, z));
      }
      // Snow along the outer rim and a wall lantern now and then.
      for (const [x, z] of cells) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Z = z + dz;
        if (X >= st.x0 && X <= st.x1 && Z >= st.z0 && Z <= st.z1) continue;
        if ((lat === 'z' ? dz : dx) !== 0 && hash(X, y, Z) < 0.55) C.soft(X, y, Z, SNOWCAP);
        if ((lat === 'z' ? dz : dx) !== 0 && hash(X, 3, Z) < 0.12) { const f = dx > 0 ? 0 : dx < 0 ? 1 : dz > 0 ? 2 : 3; C.soft(X, y - 2, Z, B.WALL_LANTERN + f); }
      }
      if (st.role === 'turn') for (const [x, z] of [[st.x0, st.z0], [st.x1, st.z0], [st.x0, st.z1], [st.x1, st.z1]]) { C.deco(x + Math.sign(x - (st.x0 + st.x1) / 2), y + 1, z + Math.sign(z - (st.z0 + st.z1) / 2), B.FENCE_PINE); C.deco(x + Math.sign(x - (st.x0 + st.x1) / 2), y + 2, z + Math.sign(z - (st.z0 + st.z1) / 2), B.LANTERN); }
    }
  }
}
// Pine rails along both sides of a bridge, with a lantern under every few planks.
function bridgeRails(C, st) {
  const alongX = st.h % 2 === 0;
  if (alongX) for (let x = st.x0; x <= st.x1; x++) { C.deco(x, st.y + 1, st.z0 - 1, B.FENCE_PINE); C.deco(x, st.y + 1, st.z1 + 1, B.FENCE_PINE); C.put(x, st.y, st.z0 - 1, B.PINE_LOG); C.put(x, st.y, st.z1 + 1, B.PINE_LOG); }
  else for (let z = st.z0; z <= st.z1; z++) { C.deco(st.x0 - 1, st.y + 1, z, B.FENCE_PINE); C.deco(st.x1 + 1, st.y + 1, z, B.FENCE_PINE); C.put(st.x0 - 1, st.y, z, B.PINE_LOG); C.put(st.x1 + 1, st.y, z, B.PINE_LOG); }
  const mx = (st.x0 + st.x1) >> 1, mz = (st.z0 + st.z1) >> 1;
  C.deco(mx, st.y - 1, mz, B.LANTERN_HANG);
}
// A house under a roof ridge station: the ridge is the station, the slate
// roof slopes down to the sides, pine walls down to the ground.
function houseUnder(C, st, x, z) {
  C.put(x, st.y - 1, z, B.SLATE);
}
function houseWalls(C, st, k) {
  const alongX = st.h % 2 === 0;
  const y = st.y, f0 = alongX ? st.x0 : st.z0, f1 = alongX ? st.x1 : st.z1, l0 = alongX ? st.z0 : st.x0, l1 = alongX ? st.z1 : st.x1;
  const P = (f, l, yy, id) => (alongX ? C.put(f, yy, l, id) : C.put(l, yy, f, id));
  const G = (f, l) => (alongX ? C.G(f, l) : C.G(l, f));
  const sL = alongX ? 3 : 1, sR = alongX ? 2 : 0;      // stairs facing away from the ridge on each side
  const g = Math.min(G(f0, l0 - 3), G(f1, l1 + 3), G(f0, l1 + 3));
  const wall = [B.PINE_PLANKS, B.CHALK_POLISHED, B.PLASTER + 5][k % 3];
  for (let f = f0; f <= f1; f++) {
    for (let t = 1; t <= 3; t++) { P(f, l0 - t, y - t, B.STAIRS_SLATE_BRICK + sL); P(f, l1 + t, y - t, B.STAIRS_SLATE_BRICK + sR); P(f, l0 - t + 1, y - t, B.SLATE); P(f, l1 + t - 1, y - t, B.SLATE); }
    for (let yy = g + 1; yy <= y - 3; yy++) for (const l of [l0 - 2, l1 + 2]) P(f, l, yy, f === f0 || f === f1 ? B.PINE_LOG : (yy - g) % 3 === 2 && (f - f0) % 2 ? B.WINDOW_WOOD : wall);
  }
  for (const f of [f0, f1]) for (let yy = g + 1; yy <= y - 2; yy++) for (let l = l0 - 1; l <= l1 + 1; l++) {
    const t = Math.max(l0 - l, l - l1, 0);
    if (yy < y - t - 1 || yy <= y - 3) P(f, l, yy, (yy - g) % 3 === 2 && l === ((l0 + l1) >> 1) ? B.WINDOW_WOOD : wall);
  }
  // A chimney with a snow cap on some houses.
  if (k % 2 === 0) { const fc = f0, lc = l1 + 2; for (let yy = y - 2; yy <= y + 1; yy++) P(fc, lc, yy, B.RED_BRICK); P(fc, lc, y + 2, SNOWCAP); }
}

// A ledge or trampoline balcony on a tower face: stone corbels under it,
// snow on the outer rim.
function ledge(C, st, T) {
  for (const [x, z] of cellsOf(st)) {
    if (st.role === 'ledge') C.put(x, st.y, z, B.CHALK_TILES);
    // A stone corbel under the ledge's inner row (trampolines hang free:
    // nothing under them, so a ledge below keeps its headroom).
    const inner = Math.max(Math.abs(x - T.x), Math.abs(z - T.z)) === 4;
    if (inner && st.role === 'ledge') C.put(x, st.y - 1, z, B.DUSK_BRICKS);
  }
  if (st.role !== 'ledge') return;
  // A lantern hanging under the outer edge.
  const outerX = Math.abs(st.x0 - T.x) === 5 ? st.x0 : Math.abs(st.x1 - T.x) === 5 ? st.x1 : (st.x0 + st.x1) >> 1;
  const outerZ = Math.abs(st.z0 - T.z) === 5 ? st.z0 : Math.abs(st.z1 - T.z) === 5 ? st.z1 : (st.z0 + st.z1) >> 1;
  C.deco(outerX, st.y - 1, outerZ, B.LANTERN_HANG);
}

export function buildSpires(w, mulberry) {
  const { S, X, out, A, Bt, Lm } = plan();
  const C = makeCtx(w, mulberry(SEED * 7 + 1));
  const L = { cx: Lm.x, cz: Lm.z, R: 4, D: 5, ytop: Lm.top, entry: Lm.entry };
  C.route(S, out.nodes, L);
  for (const T of [A, Bt]) C.claim(T.x - 7, T.z - 7, T.x + 7, T.z + 7);

  // ---- terrain: snowy ground, a hill under the stage 3 roofs (so its
  // houses stand on it instead of on stilts), a frozen lake, pines, cottages
  const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const hill = (x, z) => {
    const dx = Math.max(0, 24 - x, x - 94), dz = Math.max(0, 58 - z, z - 76);
    return Math.floor(17 * sm(1 - Math.hypot(dx, dz) / 20) + (hash(x >> 2, 9, z >> 2) - 0.5) * 3 * sm(1 - Math.hypot(dx, dz) / 12));
  };
  for (let z = 0; z < C.SZ; z++) for (let x = 0; x < C.SX; x++) {
    const n = hash(x >> 3, 1, z >> 3) * 0.5 + hash(x >> 4, 2, z >> 4) * 0.5;
    C.setG(x, z, GROUND + Math.max(0, hill(x, z)) + (C.D(x, z) > 9 && n > 0.72 ? 1 : 0) + (C.D(x, z) > 14 && n > 0.86 ? 1 : 0));
  }
  const lake = (x, z) => Math.hypot((x - 46) / 30, (z - 40) / 11) < 1 && hill(x, z) <= 0 && C.D(x, z) > 3;
  C.ground((x, y, z, g) => {
    if (y < g - 2) return B.STONE;
    // Steep hillsides show bare rock.
    const drop = g - Math.min(C.G(x + 1, z), C.G(x - 1, z), C.G(x, z + 1), C.G(x, z - 1));
    if (y < g) return drop >= 2 && y > g - 4 ? (hash(x, y, z) < 0.3 ? B.DUSK : B.STONE) : B.LOAM;
    if (lake(x, z)) return B.PACKED_ICE;
    if (drop >= 3) return hash(x, y, z) < 0.5 ? B.STONE : B.DUSK;
    return hash(x, 5, z) < 0.04 ? B.GRAVEL : B.SNOW;
  });
  C.mode = 0;
  scatter(C, 14, 10, 4, (x, z) => {
    if (lake(x, z)) return false;
    const wx = 2, wz = 2 + Math.floor(C.r() * 2);
    if (!C.free(x, z, Math.max(wx, wz) + 2)) return false;
    cottage(C, x - wx, z - wz, x + wx, z + wz, 4, { wall: C.pick([B.PINE_PLANKS, B.CHALK_POLISHED, B.PLASTER + 5]), roof: B.STAIRS_SLATE_BRICK, ridge: B.SLATE, chimney: C.r() < 0.6, post: B.PINE_LOG, window: B.WINDOW_WOOD });
  });
  scatter(C, 70, 6, 2, (x, z) => { if (lake(x, z)) return false; pine(C, x, z, 5 + Math.floor(C.r() * 4), true); });
  scatter(C, 16, 7, 1, (x, z) => { if (lake(x, z)) return false; C.put(x, C.G(x, z) + 1, z, B.STREET_LAMP); });
  scatter(C, 30, 5, 0, (x, z) => { const g = C.G(x, z); if (C.get(x, g, z) !== B.SNOW) return false; C.put(x, g + 1, z, C.pick([B.BARREL, B.CRATE, B.HAY, SNOWCAP])); });
  plants(C, B.SNOW, [B.DEAD_BUSH, B.FERN, B.TALL_GRASS], 0.03);

  // ---- the towers
  C.mode = 1;
  // Tower A: hollow, floor at the route height, door on the south side, the
  // exit window high on the north side.
  tower(C, A.x, A.z, 4, A.top, { hollow: true, floor: A.y, flag: B.BANNER_BLUE });
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) C.put(A.x + dx, A.y, A.z + dz, (dx + dz) & 1 ? B.CHALK_TILES : B.DUSK_TILES);
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (let y = C.G(A.x + dx, A.z + dz) + 1; y < A.y; y++) C.put(A.x + dx, y, A.z + dz, B.COBBLE);
  for (let dx = -1; dx <= 1; dx++) for (let y = A.y + 1; y <= A.y + 3; y++) C.put(A.x + dx, y, A.z - 4, 0);
  for (let dx = A.exit.x0 - A.x; dx <= A.exit.x1 - A.x; dx++) for (let y = A.exit.y + 1; y <= A.exit.y + 3; y++) C.put(A.x + dx, y, A.z + 4, 0);
  // Under the trampoline pit.
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) C.put(A.x + dx, A.y - 2, A.z + dz, B.PINE_PLANKS);
  // Inside: hanging lanterns and banners on the walls.
  for (const [dx, dz] of [[0, 0], [-2, -2], [2, 2]]) C.deco(A.x + dx, A.top - 1, A.z + dz, B.LANTERN_HANG);
  // Tower B and the Frost Spire: solid shafts, routes round the outside.
  tower(C, Bt.x, Bt.z, 3, Bt.top, { flag: B.BANNER_RED });
  tower(C, Lm.x, Lm.z, 3, Lm.top, { spire: false });
  // The Frost Spire's crown: corner posts and a lantern over the finish.
  for (const [dx, dz] of [[-3, -3], [3, 3], [-3, 3], [3, -3]]) { for (let y = 1; y <= 3; y++) C.put(Lm.x + dx, Lm.top + y, Lm.z + dz, B.WALL_DUSK); C.put(Lm.x + dx, Lm.top + 4, Lm.z + dz, B.LAMP_LIGHT_BLUE); }
  C.put(Lm.x, Lm.top + 8, Lm.z, B.LANTERN_HANG);
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (Math.abs(dx) === 3 || Math.abs(dz) === 3) C.put(Lm.x + dx, Lm.top + 5, Lm.z + dz, B.SLAB_DUSK);

  // ---- stations
  S.forEach((st, k) => {
    if (st.role === 'start') {
      for (let z = st.z0; z <= st.z1; z++) for (let x = st.x0; x <= st.x1; x++) { C.put(x, st.y, z, B.CHALK_TILES); for (let y = st.y - 1; y > C.G(x, z); y--) C.put(x, y, z, y === st.y - 1 ? B.CHALK_BRICKS : STONE(x, y, z)); }
      return;
    }
    if (st.role === 'afloor' || st.role === 'finish') return;
    if (st.role === 'roof') { for (const [x, z] of cellsOf(st)) C.put(x, st.y, z, B.CHALK_TILES); return; }
    if (st.role === 'inledge') { for (const [x, z] of cellsOf(st)) { C.put(x, st.y, z, B.PINE_PLANKS); if (Math.max(Math.abs(x - A.x), Math.abs(z - A.z)) === 3) C.deco(x, st.y - 1, z, B.FENCE_PINE); } return; }
    if (st.ring || st.tower) { if (st.role === 'tramp') dress(C, st, k); ledge(C, st, st.tower === 'B' ? Bt : Lm); return; }
    if (st.inside) { dress(C, st, k); return; }
    dress(C, st, k);
  });
  // Room to stand on every landing cell.
  for (const st of S) {
    if (st.role === 'afloor') continue;
    for (const [x, z] of cellsOf(st)) for (let y = st.y + 1; y <= st.y + 2; y++) if (BLOCKS[w.get(x, y, z)]?.solid && !(st.role === 'finish')) w.put(x, y, z, 0);
  }
  for (const [x, y, z, b] of X) C.put(x, y, z, b);
  C.mode = 0;
  // Headroom: clear scenery and decoration (never course blocks) along every
  // jump; trampoline flights go much higher.
  const nodes = out.nodes, own = C.own, SX = w.sx, SZ = w.sz;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 3) + 1;
    const up = a.tramp ? 8 : 3;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = Math.floor(a.x + 0.5 + (b.x - a.x) * t), z = Math.floor(a.z + 0.5 + (b.z - a.z) * t);
      for (let y = Math.floor(Math.min(a.top, b.top)); y <= Math.max(a.top, b.top) + up; y++) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X2 = x + dx, Z2 = z + dz;
        if (X2 < 0 || Z2 < 0 || X2 >= SX || Z2 >= SZ || y < 0 || y >= w.sy) continue;
        if (own[(y * SZ + Z2) * SX + X2] !== 1 && w.get(X2, y, Z2)) w.put(X2, y, Z2, 0);
      }
    }
  }
  out.theme = 'spires';
  out.atmosphere = 'snowBright';
  out.landmark = L;
  return out;
}
