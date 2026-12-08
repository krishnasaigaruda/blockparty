// Learned bot control (imitation learning). A tiny neural network (MLP) that
// looks at what a player sees close up (where the target is, how it moves,
// walls and gaps around) and outputs what to press (move, strafe, jump,
// sprint, attack, turn). It is trained on recordings of real play (and a
// starter set recorded from the scripted bots) and runs in plain JS: about
// 3k multiply-adds per bot per tick, a model file of ~20 KB.
//
// Pathfinding stays with the normal bot code: the model only drives the
// close-range fight, where "feel" matters (weaving, timing, aim).

export const F = 26;            // features
export const O = 7;             // outputs: forward, strafe, jump, sprint, attack, turn, pitch
const H = 32;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ang = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

// ------------------------------------------------------------ features

// What actor `a` sees of target `t` right now, in a's own frame (so the
// model learns "target to my left", not world directions).
export function features(g, a, t) {
  const f = new Float32Array(F);
  const p = a.body.pos, q = t.body.pos, w = g.world;
  const yaw = a.yaw, s = Math.sin(yaw), c = Math.cos(yaw);
  // World -> local: forward is -z in yaw space (x right, z back).
  const loc = (x, z) => [x * c - z * s, x * s + z * c];
  const dx = q.x - p.x, dz = q.z - p.z, dist = Math.hypot(dx, dz) || 1e-3;
  const [lx, lz] = loc(dx, dz);
  const want = Math.atan2(-dx, -dz);
  const off = ang(want - yaw);
  f[0] = clamp(lx / 16, -1.5, 1.5);
  f[1] = clamp(lz / 16, -1.5, 1.5);
  f[2] = clamp((q.y - p.y) / 4, -1.5, 1.5);
  f[3] = clamp(dist / 24, 0, 1.5);
  f[4] = Math.sin(off);
  f[5] = Math.cos(off);
  const [tvx, tvz] = loc(t.body.vel.x, t.body.vel.z);
  f[6] = clamp(tvx * 3, -1.5, 1.5);
  f[7] = clamp(tvz * 3, -1.5, 1.5);
  // Is the target looking at us (it may be aiming a gun)?
  const tl = [-Math.sin(t.yaw), -Math.cos(t.yaw)];
  f[8] = (tl[0] * -dx + tl[1] * -dz) / dist;
  const [mvx, mvz] = loc(a.body.vel.x, a.body.vel.z);
  f[9] = clamp(mvx * 3, -1.5, 1.5);
  f[10] = clamp(mvz * 3, -1.5, 1.5);
  f[11] = a.body.onGround ? 1 : 0;
  f[12] = a.body.inWater ? 1 : 0;
  f[13] = clamp(a.hp / (a.maxHp || 20), 0, 1);
  f[14] = clamp(t.hp / (t.maxHp || 20), 0, 1);
  // Walls (feet / head height) one block ahead, ahead-left, ahead-right; a gap ahead.
  const solid = (x, y, z) => w.solidAt(Math.floor(x), Math.floor(y), Math.floor(z));
  let k = 15;
  for (const da of [0, 0.7, -0.7]) {
    const ax = p.x - Math.sin(yaw + da) * 0.9, az = p.z - Math.cos(yaw + da) * 0.9;
    f[k++] = solid(ax, p.y + 0.3, az) ? 1 : 0;
    f[k++] = solid(ax, p.y + 1.3, az) ? 1 : 0;
  }
  {
    const ax = p.x - s * 1.1, az = p.z - c * 1.1;
    let gap = 1;
    for (let y = p.y - 0.5; y > p.y - 3.5; y--) if (solid(ax, y, az)) { gap = 0; break; }
    f[21] = gap;
  }
  f[22] = a.body.sprinting ? 1 : 0;
  f[23] = clamp(((g.tickN - (a.lastHurtAt ?? -999)) / 40), 0, 1);
  f[24] = a.team === t.team ? 1 : 0;   // unused for now (always 0 vs enemies)
  f[25] = 1;                            // bias-like constant
  return f;
}

// What the player pressed this tick, as model targets.
export function labels(a, prevYaw, attacked) {
  const i = a.input;
  return Float32Array.from([
    clamp(i.forward, -1, 1), clamp(i.strafe, -1, 1), i.jump ? 1 : 0, (i.sprint || a.body.sprinting) ? 1 : 0, attacked ? 1 : 0,
    clamp(ang(a.yaw - prevYaw) / 0.6, -1, 1), clamp((a.pitch ?? 0) / 1.2, -1, 1),
  ]);
}

// ------------------------------------------------------------ the network

function randn() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

export class MLP {
  constructor(sizes = [F, H, H, O]) {
    this.sizes = sizes;
    this.W = []; this.b = [];
    for (let l = 0; l < sizes.length - 1; l++) {
      const n = sizes[l], m = sizes[l + 1], sc = Math.sqrt(2 / n);
      this.W.push(Float32Array.from({ length: n * m }, () => randn() * sc));
      this.b.push(new Float32Array(m));
    }
  }

  // Raw outputs (pre-activation of the last layer); hidden layers use ReLU.
  forward(x, keep = null) {
    let h = x;
    for (let l = 0; l < this.W.length; l++) {
      const n = this.sizes[l], m = this.sizes[l + 1], W = this.W[l], b = this.b[l];
      const o = new Float32Array(m);
      for (let j = 0; j < m; j++) {
        let s = b[j];
        for (let i = 0; i < n; i++) s += h[i] * W[i * m + j];
        o[j] = l < this.W.length - 1 ? (s > 0 ? s : 0) : s;
      }
      if (keep) keep.push(o);
      h = o;
    }
    return h;
  }

  toJSON() { return { sizes: this.sizes, W: this.W.map((a) => Array.from(a, (v) => +v.toFixed(5))), b: this.b.map((a) => Array.from(a, (v) => +v.toFixed(5))) }; }
  static fromJSON(j) {
    const m = new MLP(j.sizes);
    m.W = j.W.map((a) => Float32Array.from(a));
    m.b = j.b.map((a) => Float32Array.from(a));
    return m;
  }
}

// Output heads: tanh for move/strafe/turn/pitch, sigmoid for buttons.
const TANH = [0, 1, 5, 6], SIG = [2, 3, 4];
const sig = (v) => 1 / (1 + Math.exp(-v));
export function decode(raw) {
  const o = new Float32Array(O);
  for (const i of TANH) o[i] = Math.tanh(raw[i]);
  for (const i of SIG) o[i] = sig(raw[i]);
  return o;
}

// One epoch of Adam over the samples (x: Float32Array N*F, y: N*O).
// Loss: squared error on tanh heads, cross-entropy on button heads.
export function trainEpoch(net, x, y, n, opt) {
  opt.lr ??= 0.003; opt.t ??= 0;
  if (!opt.m) { opt.m = net.W.map((W) => new Float32Array(W.length)); opt.v = net.W.map((W) => new Float32Array(W.length)); opt.mb = net.b.map((b) => new Float32Array(b.length)); opt.vb = net.b.map((b) => new Float32Array(b.length)); }
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const B = 64, L = net.W.length;
  let loss = 0;
  for (let s0 = 0; s0 < n; s0 += B) {
    const gW = net.W.map((W) => new Float32Array(W.length)), gb = net.b.map((b) => new Float32Array(b.length));
    const bs = Math.min(B, n - s0);
    for (let k = 0; k < bs; k++) {
      const idx = order[s0 + k];
      const xi = x.subarray(idx * F, idx * F + F), yi = y.subarray(idx * O, idx * O + O);
      const acts = [];
      const raw = net.forward(xi, acts);
      // dLoss/draw for each head.
      let d = new Float32Array(O);
      for (const i of TANH) { const t = Math.tanh(raw[i]); const e = t - yi[i]; loss += e * e; d[i] = 2 * e * (1 - t * t); }
      for (const i of SIG) { const p = sig(raw[i]); loss += -(yi[i] * Math.log(p + 1e-6) + (1 - yi[i]) * Math.log(1 - p + 1e-6)); d[i] = p - yi[i]; }
      for (let l = L - 1; l >= 0; l--) {
        const n0 = net.sizes[l], m0 = net.sizes[l + 1], W = net.W[l];
        const inp = l === 0 ? xi : acts[l - 1];
        const dIn = new Float32Array(n0);
        for (let j = 0; j < m0; j++) {
          const dj = d[j];
          if (!dj) continue;
          gb[l][j] += dj;
          for (let i = 0; i < n0; i++) { gW[l][i * m0 + j] += inp[i] * dj; dIn[i] += W[i * m0 + j] * dj; }
        }
        if (l > 0) for (let i = 0; i < n0; i++) if (acts[l - 1][i] <= 0) dIn[i] = 0;
        d = dIn;
      }
    }
    opt.t++;
    const b1 = 0.9, b2 = 0.999, lr = opt.lr * Math.sqrt(1 - b2 ** opt.t) / (1 - b1 ** opt.t);
    for (let l = 0; l < L; l++) {
      const upd = (P, G, M, V) => { for (let i = 0; i < P.length; i++) { const gg = G[i] / bs; M[i] = b1 * M[i] + (1 - b1) * gg; V[i] = b2 * V[i] + (1 - b2) * gg * gg; P[i] -= lr * M[i] / (Math.sqrt(V[i]) + 1e-8); } };
      upd(net.W[l], gW[l], opt.m[l], opt.v[l]);
      upd(net.b[l], gb[l], opt.mb[l], opt.vb[l]);
    }
  }
  return loss / Math.max(1, n);
}
