// Parkour courses. COURSES is the list the hub and the mode show. Every
// course runs through its own themed world (scenes.js): the spots you land
// on are parts of structures there (house roofs, sea stacks, mushroom caps,
// castle walls...), not lone blocks in the sky.
//
// This file plans the route: a snake of five lanes joined by turn platforms
// and then a climb round a landmark tower to the finish on its top. The plan
// is a list of stations (rectangles you stand on, with a role such as hop,
// checkpoint, ladder wall or jump pad base), the nodes the race and the bots
// follow, checkpoints, coins and labels. The theme then builds the world
// around the plan and dresses every station.
//
// Same seed = same course on every machine (best times stay comparable).
// No browser imports: the builder also runs in Node for checks.
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { THEMES, makeCtx } from './scenes.js';
import { SPIRES_INFO, buildSpires } from './spires.js';

export const COURSES = [
  { id: 'village', name: 'Rooftop Village', color: '#ff8a4a', sub: 'Over roofs and chimneys to the bell tower' },
  { id: 'castle', name: 'Crumbling Keep', color: '#a8b4c4', sub: 'Broken walls and bridges up the old keep' },
  { id: 'falls', name: 'Waterfall Isles', color: '#4ad8e0', sub: 'Island to island past the falls' },
  { id: 'mesa', name: 'Sunbaked Canyon', color: '#ffb04a', sub: 'Ledges and rope bridges up the red mesa' },
  { id: 'grove', name: 'Elderwood Climb', color: '#7cd64a', sub: 'Mushrooms, logs and branches up the giant tree' },
  { id: 'candy', name: 'Candy Peaks', color: '#ff7ad9', sub: 'Cupcakes and lollipops up the giant cake' },
  { id: 'skyline', name: 'Neon Rooftops', color: '#c45aff', sub: 'Glowing roofs and signs up the city spire' },
  SPIRES_INFO,     // hand-planned (spires.js): towers inside and out, ice and trampolines
];
export const COURSE_IDS = COURSES.map((c) => c.id);

const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];     // heading 0 = +x, 1 = +z, 2 = -x, 3 = -z
const FACE = [0, 2, 1, 3];            // heading -> facing index (+x, -x, +z, -z order)
const yawOf = (h) => Math.atan2(-DIRS[h][0], -DIRS[h][1]);
// A cell f ahead and l to the side (+l = heading turned a quarter clockwise).
const at = (h, c, f, l, dy = 0) => ({ x: c.x + DIRS[h][0] * f + DIRS[(h + 1) % 4][0] * l, y: c.y + dy, z: c.z + DIRS[h][1] * f + DIRS[(h + 1) % 4][1] * l });

// The snake: heading and the coordinate where each lane ends. The turn after
// lane 1 starts stage 2, the turn after lane 3 starts stage 3 (lane 5 leads
// to the landmark).
const LEGS = [{ h: 0, end: 100 }, { h: 1, end: 44 }, { h: 2, end: 30 }, { h: 1, end: 84 }, { h: 0, end: 56 }];
const STAGE_TURN = { 1: 1, 3: 2 };
const RING = 5;                       // landmark: ledges run this far from the tower's middle (tower half-size RING - 1)
const LOOP_LEDGES = 8;                // ledges per lap (two laps)

// ------------------------------------------------------------ the plan
function plan(T, r, id) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const Y = T.ystart, YMIN = Y - 2, YMAX = Y + 6;
  const name = COURSES.find((c) => c.id === id).name;
  const S = [], X = [];
  const out = { cps: [], nodes: [], labels: [], gate: [], stages: [], coins: [], fail: T.fail ?? [], stageInfo: T.stages.map((n, i) => ({ name: n, color: T.accent, rgb: T.rgb, i })) };
  let stage = 0, h = 0;
  const node = (p, kind, o = {}) => { out.nodes.push({ x: p.x, y: p.y, z: p.z, top: p.y + 1, kind, ...o }); return out.nodes.length - 1; };
  const coin = (x, y, z) => out.coins.push({ x, y, z });
  // A station: rows f0..f1 ahead of c, columns l0..l1 to the side, dy up.
  const mk = (role, c, f0, f1, l0, l1, dy, o = {}) => {
    const a = at(h, c, f0, l0, dy), b = at(h, c, f1, l1, dy);
    const st = { role, h, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), y: c.y + dy, stage, k: S.length, ...o };
    S.push(st);
    return st;
  };

  // ---- start pad behind a glass gate (heading +x)
  const SZ0 = 20, X1 = 11;
  S.push({ role: 'start', h: 0, x0: 3, x1: X1, z0: SZ0 - 4, z1: SZ0 + 4, y: Y, stage: 0, k: 0 });
  for (let z = SZ0 - 4; z <= SZ0 + 4; z++) X.push([X1, Y, z, B.START]);
  for (const z of [SZ0 - 4, SZ0 + 4]) for (const x of [3, X1]) { X.push([x, Y + 1, z, B.FENCE]); X.push([x, Y + 2, z, B.LANTERN]); }
  for (let z = SZ0 - 3; z <= SZ0 + 3; z++) for (let y = Y + 1; y <= Y + 3; y++) { X.push([X1 - 1, y, z, B.LOBBY_GLASS]); out.gate.push([X1 - 1, y, z]); }
  out.start = { x: 6.5, y: Y + 1, z: SZ0 + 0.5, yaw: yawOf(0) };
  out.spawns = [];
  for (let z = SZ0 - 3; z <= SZ0 + 3; z += 2) for (const x of [5.5, 7.5]) out.spawns.push({ x, y: Y + 1, z: z + 0.5, yaw: yawOf(0) });
  out.line = { axis: 'x', v: X1 - 0.95, dir: 1 };
  out.labels.push({ text: 'START', sub: name, color: '#ffffff', x: 7, y: Y + 5.5, z: SZ0 + 0.5, big: true });
  out.cps.push({ x: 6.5, y: Y + 1, z: SZ0 + 0.5, yaw: yawOf(0), box: [4, Y, SZ0 - 3, X1 + 1, Y + 3, SZ0 + 4], stage: 0, start: true, node: -1 });
  out.stages.push({ name: T.stages[0], cp: 0 });

  // cur: the middle of the front row of the station we stand on. lat: its
  // offset from the lane's line. wl / wr: how far that station reaches left / right of cur.
  let cur = { x: X1, y: Y, z: SZ0 }, lat = 0, wl = 4, wr = 4, sinceCp = 0, last = 'start';
  const coinOver = (gap, dy, l = 0) => { if (gap >= 2 && r() < 0.5) { const m = at(h, cur, (gap + 1) / 2, l, 0); coin(m.x + 0.5, Math.max(cur.y, cur.y + dy) + 2.2, m.z + 0.5); } };

  // A plain station `gap` blocks ahead: the landing node near its back row
  // (a walk node at its front too if it's long). Moves cur onto its front row.
  const hop = (gap, dy, dl, len, a, b, role = 'hop', o = {}) => {
    if (wl + wr === 0 && dy >= 0) gap = Math.min(gap, 2);     // no run-up off a post
    const st = mk(role, cur, gap + 1, gap + len, dl - a, dl + b, dy, o);
    const n = at(h, cur, gap + 1 + Math.min(1, len - 1), dl, dy);
    node(n, 'jump');
    if (len >= 5) node(at(h, cur, gap + len - 1, dl, dy), 'walk');
    coinOver(gap, dy, dl / 2);
    cur = at(h, cur, gap + len, dl, dy); lat += dl; wl = a; wr = b; sinceCp++;
    return st;
  };
  const sizes = () => {
    const len = stage === 0 ? pick([3, 3, 4, 3]) : stage === 1 ? pick([2, 3, 3]) : pick([2, 2, 3]);
    const w = stage === 0 ? pick([[1, 1], [1, 1], [1, 1], [2, 1], [1, 2]]) : stage === 1 ? pick([[1, 1], [1, 1], [0, 1], [1, 0]]) : pick([[1, 1], [0, 1], [1, 0], [1, 1]]);
    return { len, a: w[0], b: w[1] };
  };
  const GAP = [{ flat: [2, 2, 2, 3], up: [1, 2, 2], down: [2, 3] }, { flat: [2, 2, 3, 3], up: [2, 2], down: [2, 3] }, { flat: [2, 3, 3, 3], up: [2, 2], down: [3, 3] }];
  // Side step that keeps the route within 3 of the lane line.
  const drift = (want) => (Math.abs(lat + want) <= 3 ? want : 0);
  const clampDy = (dy) => (cur.y + dy < YMIN ? 1 : cur.y + dy > YMAX ? -1 : dy);

  // ---- moves (each returns false if it does not fit)
  const M = {
    hop(room) {
      const { len, a, b } = sizes();
      const gap = pick(GAP[stage].flat);
      if (gap + len > room) return false;
      hop(gap, 0, drift(pick([-1, 0, 0, 1])), len, a, b);
      return true;
    },
    up(room) {
      const { len, a, b } = sizes();
      const dy = clampDy(1), gap = pick(dy > 0 ? GAP[stage].up : GAP[stage].down);
      if (gap + len > room) return false;
      hop(gap, dy, drift(pick([-1, 0, 1])), len, a, b);
      return true;
    },
    down(room) {
      const { len, a, b } = sizes();
      const dy = clampDy(r() < 0.35 ? -2 : -1), gap = pick(dy > 0 ? GAP[stage].up : GAP[stage].down);
      if (gap + len > room) return false;
      hop(gap, dy, drift(pick([-1, 0, 1])), len, a, b);
      return true;
    },
    // A wide rest roof / plaza.
    wide(room) {
      if (room < 8) return false;
      hop(2, 0, 0, 5, 2, 2, 'hop', { wide: true });
      return true;
    },
    // Little steps up: three short stations, each a block higher.
    steps(room) {
      if (room < 10 || cur.y + 3 > YMAX) return false;
      for (let k = 0; k < 3; k++) hop(k ? 1 : 2, 1, 0, 2, 1, 1, 'step', { flight: k });
      return true;
    },
    // A one-wide bridge / beam to walk along.
    beam(room) {
      const n = 4 + Math.floor(r() * 3);
      if (room < n + 6) return false;
      const st = mk('beam', cur, 3, 2 + n, 0, 0, 0);
      node(at(h, cur, 3, 0, 0), 'jump');
      node(at(h, cur, 2 + n, 0, 0), 'walk');
      if (r() < 0.7) { const m = at(h, cur, 3 + (n >> 1), 0, 0); coin(m.x + 0.5, m.y + 1.8, m.z + 0.5); }
      st.len = n;
      cur = at(h, cur, 2 + n, 0, 0); wl = wr = 0; sinceCp++;
      return true;
    },
    // Climb: a short foot station, a ladder up the front wall of a taller one.
    ladder(room) {
      const H = 4 + Math.floor(r() * 2);
      if (room < 10 || cur.y + H > YMAX + 1) return false;
      const gap = 2;
      mk('foot', cur, gap + 1, gap + 2, -1, 1, 0);
      node(at(h, cur, gap + 2, 0, 0), 'jump');
      for (let y = 1; y <= H; y++) { const q = at(h, cur, gap + 2, 0, y); X.push([q.x, q.y, q.z, T.climb === 'vine' ? B.VINE : B.LADDER + FACE[(h + 2) % 4]]); }
      for (let y = 1; y <= H; y++) { const q = at(h, cur, gap + 3, 0, y); X.push([q.x, q.y, q.z, -1]); }   // the wall behind it (theme block)
      mk('tall', cur, gap + 3, gap + 5, -1, 1, H, { climbH: H });
      const top = at(h, cur, gap + 4, 0, H);
      node(top, 'ladder');
      coin(top.x + 0.5, top.y + 1.6, top.z + 0.5);
      cur = at(h, cur, gap + 5, 0, H); wl = wr = 1; sinceCp++;
      return true;
    },
    // Jump pad: bounce up onto a station six blocks higher.
    pad(room) {
      if (room < 14 || cur.y + 6 > YMAX + 1) return false;
      const gap = 2;
      mk('padbase', cur, gap + 1, gap + 2, -1, 1, 0);
      const pd = at(h, cur, gap + 2, 0, 0);
      X.push([pd.x, pd.y, pd.z, B.JUMP_PAD]);
      node(pd, 'jump');
      mk('high', cur, gap + 5, gap + 9, -1, 1, 6);
      const mid = at(h, cur, gap + 7, 0, 6);
      node(mid, 'pad');
      coin(pd.x + 0.5, pd.y + 4, pd.z + 0.5);
      cur = at(h, cur, gap + 9, 0, 6); wl = wr = 1; sinceCp++;
      return true;
    },
    // Neo: a wall right in front of you; step out onto the corner stone and
    // jump past the wall's end onto the station behind it.
    neo(room) {
      const sd = lat > 0 ? -1 : lat < 0 ? 1 : (r() < 0.5 ? -1 : 1);
      const ln = sd > 0 ? wr + 1 : -(wl + 1);
      if (room < 8 || Math.abs(lat + ln) > 4) return false;
      const g = stage === 0 ? 1 : pick([1, 2]);
      S[S.length - 1].neo = true;          // the station we leave from: keep its sides clear
      mk('stub', cur, 0, 0, ln, ln, 0);
      node(at(h, cur, 0, ln, 0), 'walk');
      const [w0, w1] = sd > 0 ? [ln - 4, ln - 1] : [ln + 1, ln + 4];
      mk('wall', cur, 1, g, w0, w1, 4, { side: sd });
      const len = pick([2, 3]);
      const [b0, b1] = sd > 0 ? [ln - 2, ln] : [ln, ln + 2];
      mk('hop', cur, g + 1, g + len, b0, b1, 0, { behind: true });
      const via = at(h, cur, 1, ln, 0);
      node(at(h, cur, g + 1, ln, 0), 'jump', { via: { x: via.x + 0.5, z: via.z + 0.5 } });
      cur = at(h, cur, g + len, ln - sd, 0); lat += ln - sd; wl = wr = 1; sinceCp++;
      return true;
    },
    // A few one-block chimney pots / posts in a row (precision jumps).
    posts(room) {
      if (room < 13) return false;
      const n = stage === 2 ? 3 : 2;
      const span = 3 * n;
      mk('under', cur, 2, 1 + span, -1, 1, -7, { len: span });
      for (let k = 1; k <= n; k++) {
        const p = at(h, cur, 3 * k, 0, 0);
        mk('post', cur, 3 * k, 3 * k, 0, 0, 0);
        node(p, 'jump');
      }
      cur = at(h, cur, 3 * n, 0, 0); wl = wr = 0; sinceCp++;
      return true;
    },
    // A runway, then a long jump.
    sprint(room) {
      const L = 5, gap2 = stage === 2 ? 3 : 3, dy2 = stage === 2 ? -1 : 0;
      if (room < L + gap2 + 8) return false;
      hop(2, 0, 0, L, 1, 1, 'run');
      const { a, b } = sizes();
      hop(gap2, clampDy(dy2) < 0 ? dy2 : 0, 0, 3, Math.max(1, a), Math.max(1, b));
      return true;
    },
  };
  const WEIGHTS = [
    { hop: 5, up: 3, down: 2, wide: 0.8, steps: 1.2, beam: 1, ladder: 1, neo: 0.8, pad: 0.8 },
    { hop: 4, up: 3, down: 2, steps: 0.8, beam: 1.2, ladder: 1, neo: 1.4, pad: 1, posts: 0.8, sprint: 1 },
    { hop: 3, up: 2.5, down: 1.2, neo: 1.4, posts: 1.2, sprint: 1, beam: 1, ladder: 0.6 },
  ];
  const SPECIAL = new Set(['steps', 'beam', 'ladder', 'neo', 'pad', 'posts', 'sprint', 'wide']);
  const choose = () => {
    const W = { ...WEIGHTS[stage] };
    if (SPECIAL.has(last)) for (const k of SPECIAL) delete W[k];
    if (cur.y > Y + 3) { W.down = (W.down ?? 0) * 2.5; W.up = 0.3; delete W.ladder; delete W.pad; }
    if (cur.y < Y) { W.up = (W.up ?? 0) * 2; W.down = 0.2; }
    if (wl === 0 && wr === 0) { delete W.neo; delete W.posts; delete W.beam; }
    let t = r() * Object.values(W).reduce((s, v) => s + v, 0);
    for (const [k, v] of Object.entries(W)) { t -= v; if (t <= 0) return k; }
    return 'hop';
  };

  // Checkpoint station (its middle is the checkpoint block). hs = half size.
  const checkpoint = (gap, hs, role, turnTo = null, dl = 0) => {
    const c = at(h, cur, gap + 1 + hs, dl, 0);
    mk(role, cur, gap + 1, gap + 1 + 2 * hs, dl - hs, dl + hs, 0);
    X.push([c.x, c.y, c.z, B.CHECKPOINT]);
    const i = out.cps.length;
    const ni = node(c, 'cp', { cp: i });
    out.cps.push({ x: c.x + 0.5, y: c.y + 1, z: c.z + 0.5, yaw: yawOf(turnTo ?? h), box: [c.x - hs, c.y, c.z - hs, c.x + hs + 1, c.y + 3, c.z + hs + 1], stage, node: ni });
    sinceCp = 0;
    return { c, i };
  };
  const cpLabel = (c, i) => {
    out.labels.push({ text: `CHECKPOINT ${i}`, color: T.accent, x: c.x + 0.5, y: c.y + 3.4, z: c.z + 0.5 });
    coin(c.x + 0.5, c.y + 1.8, c.z + 0.5);
  };
  const stageLabel = (c, i) => {
    stage++;
    out.cps[i].stage = stage;
    out.stages.push({ name: T.stages[stage], cp: i });
    out.labels.push({ text: T.stages[stage].toUpperCase(), sub: `Stage ${stage + 1}`, color: T.accent, x: c.x + 0.5, y: c.y + 4.6, z: c.z + 0.5, big: true });
  };

  // ---- the snake
  for (let li = 0; li < LEGS.length; li++) {
    const { end } = LEGS[li];
    h = LEGS[li].h;
    lat = 0;
    const remain = () => (h === 0 ? end - cur.x : h === 2 ? cur.x - end : end - cur.z);
    let first = true;
    while (remain() > 9) {
      const room = remain() - 3;
      if (sinceCp >= 6 && room > 9 && !first) {
        const gap = 2, dl = drift(-Math.sign(lat));
        const { c, i } = checkpoint(gap, 1, 'cp', null, dl);
        cpLabel(c, i);
        cur = at(h, c, 1, 0, 0); lat += dl; wl = wr = 1; last = 'cp';
        continue;
      }
      // Nearing the turn: steer back to the lane line.
      if (room < 16 && lat !== 0) { const { len, a, b } = sizes(); hop(2, 0, -Math.sign(lat), Math.min(len, 3), a, b); last = 'hop'; continue; }
      const kind = first ? 'hop' : choose();
      first = false;
      if (M[kind](room)) last = kind;
      else if (M.hop(room)) last = 'hop';
      else { hop(2, 0, -Math.sign(lat), 2, 1, 1); last = 'hop'; }
    }
    if (lat !== 0) { hop(1, 0, -Math.sign(lat) * Math.min(1, Math.abs(lat)), 2, 1, 1); }
    const next = LEGS[li + 1];
    if (next) {
      // Turn platform (5x5) facing the next lane.
      const { c, i } = checkpoint(2, 2, 'turn', next.h, -lat);
      out.cps[i].x = c.x + 0.5; out.cps[i].z = c.z + 0.5;
      S[S.length - 1].turnTo = next.h;
      if (STAGE_TURN[li] != null) stageLabel(c, i); else cpLabel(c, i);
      if (STAGE_TURN[li] != null) coin(c.x + 0.5, c.y + 1.8, c.z + 0.5);
      h = next.h;
      cur = at(h, c, 2, 0, 0); lat = 0; wl = wr = 2; last = 'turn';
    }
  }

  // ---- the landmark climb: ledges round a tower, two laps, up to its top.
  // Corner ledges reach one block round the corner (a short hop after the
  // turn); the hop in from the side before is the longer one.
  const D = RING, R = RING - 1;
  const C0 = at(h, cur, 4, 0, 1);
  const L = { cx: C0.x + DIRS[h][0] * D + DIRS[(h + 1) % 4][0] * D, cz: C0.z + DIRS[h][1] * D + DIRS[(h + 1) % 4][1] * D, R, D, h0: h, ybase: cur.y };
  let corner = { x: C0.x, y: C0.y, z: C0.z };
  let lastLedge = null;
  for (let k = 0; k < LOOP_LEDGES * 2; k++) {
    const j = k >> 1, hj = (h + j) % 4, mid = k % 2 === 1;
    if (!mid && k > 0) corner = at((hj + 3) % 4, corner, 2 * D, 0, 0);
    const y = C0.y + k;
    const c = mid ? at(hj, corner, D, 0, 0) : { x: corner.x, z: corner.z };
    const cells = [];
    for (let a = -1; a <= (mid ? 1 : 2); a++) for (let b = -1; b <= (mid || a === 2 ? 0 : 1); b++) { const q = at(hj, { x: c.x, y, z: c.z }, a, b, 0); cells.push([q.x, q.z]); }
    const xs = cells.map((q) => q[0]), zs = cells.map((q) => q[1]);
    const cp = k === LOOP_LEDGES;
    const st = { role: cp ? 'ledgecp' : 'ledge', h: hj, cells, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y, stage, k: S.length, corner: !mid, out: (hj + 3) % 4, lap: k >= LOOP_LEDGES ? 1 : 0 };
    S.push(st);
    const p = { x: c.x, y, z: c.z };
    if (cp) {
      X.push([p.x, p.y, p.z, B.CHECKPOINT]);
      const i = out.cps.length;
      const ni = node(p, 'cp', { cp: i });
      out.cps.push({ x: p.x + 0.5, y: p.y + 1, z: p.z + 0.5, yaw: yawOf(hj), box: [p.x - 1, p.y, p.z - 1, p.x + 2, p.y + 3, p.z + 2], stage, node: ni });
      cpLabel(p, i);
    } else node(p, 'jump');
    if (k > 0 && r() < 0.45) { const pv = lastLedge; coin((pv.x + p.x) / 2 + 0.5, p.y + 2.1, (pv.z + p.z) / 2 + 0.5); }
    lastLedge = { ...p, hj };
  }
  L.ytop = lastLedge.y + 1;
  // The rim cell next to the last ledge: the way onto the top.
  const ent = at(lastLedge.hj, lastLedge, 0, 1, 0);
  L.entry = { x: ent.x, z: ent.z };
  S.push({ role: 'finish', h: lastLedge.hj, x0: L.cx - R, x1: L.cx + R, z0: L.cz - R, z1: L.cz + R, y: L.ytop, stage, k: S.length });
  {
    const y = L.ytop;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) X.push([L.cx + dx, y, L.cz + dz, B.FINISH]);
    out.finish = { x: L.cx + 0.5, y: y + 1, z: L.cz + 0.5, box: [L.cx - 2, y, L.cz - 2, L.cx + 3, y + 4, L.cz + 3] };
    node({ x: L.cx, y, z: L.cz }, 'pad');
    out.labels.push({ text: 'FINISH', sub: name, color: '#ffe14a', x: L.cx + 0.5, y: y + 7, z: L.cz + 0.5, big: true });
  }
  out.landmark = L;
  return { S, X, out, L };
}

// ------------------------------------------------------------ builder

// Builds course `id` into world w. Returns the layout the mode needs.
export function buildThemed(w, id) {
  if (id === 'spires') return buildSpires(w, mulberry);
  const T = THEMES[id];
  const r = mulberry(T.seed);
  const { S, X, out, L } = plan(T, r, id);
  const C = makeCtx(w, mulberry(T.seed * 7 + 1));
  C.route(S, out.nodes, L);
  // Ground and background first, then the stations, then the special blocks.
  T.terrain(C, { S, L, out });
  C.mode = 1;
  for (const st of S) if (st.role !== 'finish') T.dress(C, st);
  T.landmark(C, L, S.find((s) => s.role === 'finish'));
  // Room to stand on every landing cell (a neighbour's merlon or roof trim
  // may have ended up on top of a corner stone).
  for (const st of S) {
    if (st.role === 'wall' || st.role === 'under' || st.role === 'finish') continue;
    const cells = st.cells ?? [];
    if (!st.cells) for (let z = st.z0; z <= st.z1; z++) for (let x = st.x0; x <= st.x1; x++) cells.push([x, z]);
    for (const [x, z] of cells) for (let y = st.y + 1; y <= st.y + 2; y++) if (BLOCKS[w.get(x, y, z)]?.solid) w.put(x, y, z, 0);
  }
  for (const [x, y, z, b] of X) C.put(x, y, z, b < 0 ? (T.ladderWall ?? B.PLANKS) : b);
  C.mode = 0;
  // Headroom: clear scenery and decoration (never course blocks) along every jump.
  const nodes = out.nodes, own = C.own, SX = w.sx, SZ = w.sz;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 3) + 1;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = Math.floor(a.x + 0.5 + (b.x - a.x) * t), z = Math.floor(a.z + 0.5 + (b.z - a.z) * t);
      for (let y = Math.floor(Math.min(a.top, b.top)); y <= Math.max(a.top, b.top) + 3; y++) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X2 = x + dx, Z2 = z + dz;
        if (X2 < 0 || Z2 < 0 || X2 >= SX || Z2 >= SZ || y < 0 || y >= w.sy) continue;
        if (own[(y * SZ + Z2) * SX + X2] !== 1 && w.get(X2, y, Z2)) w.put(X2, y, Z2, 0);
      }
    }
  }
  out.theme = id;
  out.atmosphere = T.atmosphere;
  return out;
}
