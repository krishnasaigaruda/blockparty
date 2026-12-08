// HD block textures (64x64). Painterly, high-detail tiles for the common
// blocks: layered value noise, Voronoi stones, wood grain with knots, grass
// blades, mortar depth, ore crystals with glints. Everything tiles seamlessly.
// The hand-painted section below covers every other tile (building blocks,
// shaped-block parts, props, plants, break stages).

import { buildingPainters } from './buildset.js';

export const HD = 64;
const N = HD;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (t) => t * t * (3 - 2 * t);

// Seamless value noise with period N/cell.
function noise(seed, cell) {
  const n = Math.max(1, Math.round(N / cell));
  const r = rng(seed);
  const g = Float32Array.from({ length: n * n }, r);
  return (x, y) => {
    const fx = (x / N) * n, fy = (y / N) * n;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = smooth(fx - x0), ty = smooth(fy - y0);
    const at = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), tx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
  };
}
function fbm(seed, cell = 16, oct = 4) {
  const layers = Array.from({ length: oct }, (_, i) => noise(seed + i * 101, Math.max(1, cell / 2 ** i)));
  return (x, y) => { let s = 0, a = 0.5, t = 0; for (const l of layers) { s += l(x, y) * a; t += a; a *= 0.5; } return s / t; };
}
// Seamless Voronoi: returns { d1, d2, id, cx, cy } for the nearest feature points.
function voronoi(seed, count) {
  const r = rng(seed);
  const pts = Array.from({ length: count }, () => [r() * N, r() * N, r()]);
  return (x, y) => {
    let d1 = 1e9, d2 = 1e9, best = null;
    for (const p of pts) for (let ox = -N; ox <= N; ox += N) for (let oy = -N; oy <= N; oy += N) {
      const d = Math.hypot(x - p[0] - ox, y - p[1] - oy);
      if (d < d1) { d2 = d1; d1 = d; best = [p[0] + ox, p[1] + oy, p[2]]; } else if (d < d2) d2 = d;
    }
    return { d1, d2, cx: best[0], cy: best[1], id: best[2] };
  };
}

class P {
  constructor(seed) { this.d = new Uint8ClampedArray(N * N * 4); this.r = rng(seed); this.seed = seed; }
  set(x, y, c, a = 255) { x = ((x % N) + N) % N; y = ((y % N) + N) % N; const i = (y * N + x) * 4; this.d[i] = clamp(c[0]); this.d[i + 1] = clamp(c[1]); this.d[i + 2] = clamp(c[2]); this.d[i + 3] = a; }
  get(x, y) { x = ((x % N) + N) % N; y = ((y % N) + N) % N; const i = (y * N + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2]]; }
  alpha(x, y) { return this.d[(((y % N) + N) % N * N + (((x % N) + N) % N)) * 4 + 3]; }
  mul(x, y, f) { const c = this.get(x, y); this.set(x, y, [c[0] * f, c[1] * f, c[2] * f], this.alpha(x, y)); }
  each(fn) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) fn(x, y); }
  // Soft bevel so each block reads as a block.
  bevel(l = 1.1, d = 0.82, w = 2) {
    for (let i = 0; i < N; i++) for (let k = 0; k < w; k++) {
      const f1 = lerp(l, 1, k / w), f2 = lerp(d, 1, k / w);
      this.mul(i, k, f1); this.mul(k, i, f1); this.mul(i, N - 1 - k, f2); this.mul(N - 1 - k, i, f2);
    }
  }
  canvas() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    cv.getContext('2d').putImageData(new ImageData(this.d, N, N), 0, 0);
    return cv;
  }
}

// ------------------------------------------------------------ material recipes

function grassTop(p, base = '#5fbf3e', light = '#8ee05a', dark = '#3a8a2a') {
  const n = fbm(p.seed, 16), m = fbm(p.seed + 7, 6, 2);
  const B = hex(base), L = hex(light), D = hex(dark);
  p.each((x, y) => {
    const v = n(x, y) * 0.7 + m(x, y) * 0.3;
    p.set(x, y, v > 0.55 ? mixc(B, L, (v - 0.55) * 2.2) : mixc(D, B, v / 0.55));
  });
  // Blades: little strokes with a light tip and a dark root.
  for (let k = 0; k < 520; k++) {
    const x = Math.floor(p.r() * N), y = Math.floor(p.r() * N), len = 2 + Math.floor(p.r() * 3);
    const c = p.r() < 0.5 ? L : B;
    for (let i = 0; i < len; i++) p.set(x + (i === len - 1 && p.r() < 0.5 ? 1 : 0), y - i, i === 0 ? mixc(c, D, 0.5) : i === len - 1 ? mixc(c, [255, 255, 220], 0.25) : c);
  }
  // Tiny clover / flower dots.
  for (let k = 0; k < 6; k++) {
    const x = Math.floor(p.r() * N), y = Math.floor(p.r() * N);
    const pc = [[255, 255, 255], [255, 180, 220], [255, 230, 120], [170, 210, 255]][Math.floor(p.r() * 4)];
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) p.set(x + dx, y + dy, dx || dy ? pc : [255, 210, 60]);
  }
  p.bevel(1.06, 0.88);
}

function dirt(p, base = '#8a5a34') {
  const n = fbm(p.seed, 12), v = voronoi(p.seed + 3, 40);
  const B = hex(base);
  p.each((x, y) => {
    const s = n(x, y);
    let c = mixc(B.map((k) => k * 0.72), B.map((k) => k * 1.18), s);
    const q = v(x, y);
    if (q.d1 < 2.2 && q.id < 0.35) c = mixc(c, q.id < 0.15 ? [150, 140, 130] : [70, 45, 28], 0.65);   // pebbles and clumps
    if (q.d1 < 1.2 && q.id < 0.15) c = mixc(c, [200, 190, 175], 0.5);
    p.set(x, y, c);
  });
  p.bevel(1.08, 0.82);
}

function grassSide(p) {
  dirt(p);
  const B = hex('#5fbf3e'), L = hex('#8ee05a'), D = hex('#3a8a2a');
  const edge = fbm(p.seed + 9, 8, 2);
  for (let x = 0; x < N; x++) {
    const h = 12 + Math.floor(edge(x, 0) * 10) + (p.r() < 0.15 ? 5 : 0);
    for (let y = 0; y < h; y++) {
      const t = y / h;
      p.set(x, y, mixc(mixc(L, B, Math.min(1, t * 1.4)), D, t > 0.8 ? (t - 0.8) * 3 : 0).map((c) => c * (0.94 + p.r() * 0.12)));
    }
    p.mul(x, h, 0.7); p.mul(x, h + 1, 0.85);
    if (p.r() < 0.3) { p.set(x, h, D); p.set(x, h + 1, mixc(D, hex('#8a5a34'), 0.5)); }   // roots
  }
  p.bevel(1.06, 0.84);
}

function stone(p, base = '#9a9fa8', cracks = true) {
  const n = fbm(p.seed, 20), d = fbm(p.seed + 5, 6, 3);
  const B = hex(base);
  p.each((x, y) => {
    const v = n(x, y) * 0.65 + d(x, y) * 0.35;
    p.set(x, y, mixc(B.map((k) => k * 0.78), B.map((k) => k * 1.15), v));
  });
  if (cracks) {
    for (let k = 0; k < 5; k++) {
      let x = p.r() * N, y = p.r() * N, a = p.r() * 6.28;
      for (let s = 0; s < 14 + p.r() * 10; s++) {
        a += (p.r() - 0.5) * 0.8;
        x += Math.cos(a); y += Math.sin(a);
        p.mul(Math.floor(x), Math.floor(y), 0.72);
        p.mul(Math.floor(x) + 1, Math.floor(y) - 1, 1.12);
      }
    }
  }
  for (let k = 0; k < 90; k++) { const f = p.r() < 0.5 ? 0.82 : 1.14; p.set(Math.floor(p.r() * N), Math.floor(p.r() * N), B.map((c) => c * f)); }
  p.bevel(1.08, 0.82);
}

function cobble(p, base = '#9aa0ac', moss = false) {
  const v = voronoi(p.seed, 18), n = fbm(p.seed + 2, 8, 3);
  const B = hex(base), mortar = B.map((c) => c * 0.45);
  const tint = {};
  p.each((x, y) => {
    const q = v(x, y);
    const edge = q.d2 - q.d1;
    if (edge < 1.6) { p.set(x, y, mortar.map((c) => c * (0.9 + n(x, y) * 0.3))); return; }
    tint[q.id] ??= 0.82 + q.id * 0.32;
    // Rounded stones: lit from the top-left, darker toward their edges.
    const lx = (x - q.cx) / 8, ly = (y - q.cy) / 8;
    const light = 1.08 - (lx + ly) * 0.12 - Math.min(1, 1.6 / edge) * 0.18;
    let c = B.map((k) => k * tint[q.id] * light * (0.92 + n(x, y) * 0.16));
    if (moss && n(x, y) > 0.62 && edge < 4) c = mixc(c, hex('#5aa03a'), 0.7);
    p.set(x, y, c);
  });
  p.bevel(1.06, 0.84);
}

function planks(p, base = '#c99a5b', grain = '#8a5e30', rows = 4) {
  const n = fbm(p.seed, 32, 3), w = noise(p.seed + 4, 4);
  const B = hex(base), G = hex(grain);
  const H = N / rows;
  for (let row = 0; row < rows; row++) {
    const off = Math.floor(p.r() * N), tone = 0.9 + p.r() * 0.2, seam = Math.floor(p.r() * N);
    for (let y = row * H; y < (row + 1) * H; y++) for (let x = 0; x < N; x++) {
      const gx = (x + off) % N;
      const g = Math.sin((gx * 0.08 + Math.sin(y * 0.4 + row) * 0.6 + n(gx, y) * 3) * 6) * 0.5 + 0.5;
      let c = mixc(B, G, g * 0.35 + w(gx, y) * 0.15).map((k) => k * tone);
      const ly = y - row * H;
      if (ly === 0) c = c.map((k) => k * 1.15);
      if (ly >= H - 2) c = c.map((k) => k * (ly === H - 1 ? 0.55 : 0.78));
      if (x === seam || x === (seam + N / 2) % N && row % 2) c = c.map((k) => k * 0.6);
      p.set(x, y, c);
    }
    // A knot and two nails per board.
    if (p.r() < 0.6) {
      const kx = Math.floor(p.r() * N), ky = row * H + 3 + Math.floor(p.r() * (H - 6));
      for (let a = 0; a < 3; a++) for (let t = 0; t < 6.28; t += 0.3) p.mul(Math.round(kx + Math.cos(t) * (a + 1)), Math.round(ky + Math.sin(t) * (a + 1) * 0.6), 0.85);
      p.set(kx, ky, G.map((c) => c * 0.6));
    }
    for (const nx of [(seam + 3) % N, (seam + N - 4) % N]) { p.set(nx, row * H + 3, [70, 60, 55]); p.set(nx, row * H + H - 5, [70, 60, 55]); p.set(nx + 1, row * H + 3, [150, 140, 130]); }
  }
  p.bevel(1.08, 0.8);
}

function logSide(p, bark = '#6a4a2a', light = '#8a6a42') {
  const n = fbm(p.seed, 16, 3);
  const B = hex(bark), L = hex(light);
  p.each((x, y) => {
    const ridge = Math.abs(Math.sin((x + n(x, y) * 14) * 0.38));
    let c = mixc(B.map((k) => k * 0.7), L, ridge * 0.8 + n(x, y) * 0.2);
    if (ridge < 0.12) c = c.map((k) => k * 0.6);
    p.set(x, y, c);
  });
  for (let k = 0; k < 4; k++) {   // knots / moss
    const x = Math.floor(p.r() * N), y = Math.floor(p.r() * N);
    for (let a = 0; a < 6.28; a += 0.25) { p.mul(Math.round(x + Math.cos(a) * 2.5), Math.round(y + Math.sin(a) * 3.5), 0.65); }
  }
}

function birchSide(p) {
  const n = fbm(p.seed, 16, 3);
  p.each((x, y) => p.set(x, y, mixc([228, 220, 205], [250, 246, 238], n(x, y))));
  for (let k = 0; k < 26; k++) {
    const x = Math.floor(p.r() * N), y = Math.floor(p.r() * N), len = 4 + Math.floor(p.r() * 12);
    for (let i = 0; i < len; i++) { p.set(x + i, y, [50, 45, 42]); if (p.r() < 0.5) p.set(x + i, y + 1, [90, 82, 76]); }
  }
}

function logTop(p, ring = '#d8b273', ringDark = '#b48a52', bark = '#6a4a2a') {
  const n = fbm(p.seed, 16, 2);
  const R = hex(ring), D = hex(ringDark), K = hex(bark);
  p.each((x, y) => {
    const d = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2);
    if (d > N / 2 - 4 || x < 3 || y < 3 || x > N - 4 || y > N - 4) { p.set(x, y, K.map((c) => c * (0.8 + n(x, y) * 0.35))); return; }
    const r = Math.sin((d + n(x, y) * 4) * 0.9) * 0.5 + 0.5;
    p.set(x, y, mixc(D, R, r).map((c) => c * (d < 3 ? 0.8 : 1)));
  });
  p.bevel(1.06, 0.8);
}

function leaves(p, base = '#4cb84a', light = '#8ee86a', dark = '#2a7a2e') {
  const B = hex(base), L = hex(light), D = hex(dark);
  p.each((x, y) => p.set(x, y, D.map((c) => c * 0.75), 255));
  for (let k = 0; k < 230; k++) {       // overlapping leaf clusters
    const cx = p.r() * N, cy = p.r() * N, s = 2 + p.r() * 3;
    const c = p.r() < 0.35 ? L : p.r() < 0.6 ? B : mixc(B, D, 0.5);
    for (let y = -s; y <= s; y++) for (let x = -s; x <= s; x++) {
      const d = Math.hypot(x, y * 1.3) / s;
      if (d < 1) p.set(Math.floor(cx + x), Math.floor(cy + y), mixc(c, [255, 255, 230], (1 - d) * (x + y < 0 ? 0.25 : 0)).map((k) => k * (1.05 - d * 0.25)));
    }
  }
  for (let k = 0; k < 140; k++) p.set(Math.floor(p.r() * N), Math.floor(p.r() * N), [0, 0, 0], 0);   // see-through gaps
}

function sand(p, base = '#f0d48e') {
  const n = fbm(p.seed, 24, 3);
  const B = hex(base);
  p.each((x, y) => {
    const ripple = Math.sin((x * 0.35 + y + n(x, y) * 8) * 0.5) * 0.06;
    p.set(x, y, B.map((c) => c * (0.9 + n(x, y) * 0.16 + ripple + (p.r() - 0.5) * 0.08)));
  });
  for (let k = 0; k < 40; k++) p.set(Math.floor(p.r() * N), Math.floor(p.r() * N), p.r() < 0.5 ? [255, 250, 220] : [200, 160, 100]);
  p.bevel(1.05, 0.86);
}

function bricks(p, brick = '#b6503a', mortar = '#d4c8b4', rowsN = 8) {
  const n = fbm(p.seed, 8, 3);
  const B = hex(brick), M = hex(mortar);
  const H = N / rowsN, W = N / 4;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const row = Math.floor(y / H), off = row % 2 ? W / 2 : 0;
    const bx = Math.floor((x + off) / W), lx = (x + off) % W, ly = y % H;
    if (ly < 1 || lx < 1) { p.set(x, y, M.map((c) => c * (0.85 + n(x, y) * 0.25))); continue; }
    const tone = 0.86 + ((bx * 7 + row * 13) % 5) * 0.06;
    let c = B.map((k) => k * tone * (0.9 + n(x, y) * 0.2));
    if (ly === 1) c = c.map((k) => k * 1.15);
    if (ly === H - 1 || lx === W - 1) c = c.map((k) => k * 0.72);
    p.set(x, y, c);
  }
  p.bevel(1.06, 0.84);
}

function stoneBricks(p, base = '#9aa3b6') {
  const n = fbm(p.seed, 10, 3);
  const B = hex(base), M = B.map((c) => c * 0.45);
  const H = N / 4, W = N / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const row = Math.floor(y / H), off = row % 2 ? W / 2 : 0;
    const lx = (x + off) % W, ly = y % H;
    if (ly < 2 || lx < 2) { p.set(x, y, M); continue; }
    let c = B.map((k) => k * (0.88 + n(x, y) * 0.22));
    if (ly < 4 || lx < 4) c = c.map((k) => k * 1.1);
    if (ly > H - 3 || lx > W - 3) c = c.map((k) => k * 0.8);
    p.set(x, y, c);
  }
  stoneSpeck(p, B);
  p.bevel(1.06, 0.84);
}
function stoneSpeck(p, B) { for (let k = 0; k < 70; k++) { const f = p.r() < 0.5 ? 0.84 : 1.12; p.set(Math.floor(p.r() * N), Math.floor(p.r() * N), B.map((c) => c * f)); } }

function ore(p, fleck, glint) {
  stone(p, '#9a9fa8', false);
  const F = hex(fleck), G = hex(glint);
  const v = voronoi(p.seed + 11, 7);
  p.each((x, y) => {
    const q = v(x, y);
    if (q.d1 < 4.5 && q.id < 0.85) {
      const t = q.d1 / 4.5;
      const facet = (x - q.cx) + (y - q.cy) < 0 ? 1.25 : 0.85;
      p.set(x, y, mixc(F.map((c) => c * facet), F.map((c) => c * 0.55), t * t));
      if (q.d1 < 1.2) p.set(x, y, G);
    } else if (q.d1 < 5.5 && q.id < 0.85) p.mul(x, y, 0.7);   // dark rim around crystals
  });
}

function wool(p, rgb) {
  const n = fbm(p.seed, 8, 3);
  p.each((x, y) => {
    const curl = Math.sin(x * 0.7 + Math.sin(y * 0.5) * 2) * Math.sin(y * 0.7 + Math.sin(x * 0.5) * 2);
    p.set(x, y, rgb.map((c) => c * (0.86 + curl * 0.07 + n(x, y) * 0.16)));
  });
  p.bevel(1.06, 0.86);
}

// Calm water: soft, seamless (tiling) ripples and a few gentle caustic
// highlights; no streaks. The renderer scrolls it so it flows.
function water(p) {
  const T = Math.PI * 2 / N;
  p.each((x, y) => {
    const a = Math.sin(x * T * 2 + Math.sin(y * T) * 1.6) + Math.sin(y * T * 3 + Math.sin(x * T * 2) * 1.2) * 0.7 + Math.sin((x + y) * T * 1) * 0.5;
    const c = Math.max(0, Math.sin(x * T * 3 + Math.cos(y * T * 2) * 2) * Math.sin(y * T * 3 + Math.cos(x * T * 3) * 2));
    const base = mixc([38, 112, 210], [86, 170, 240], 0.45 + a * 0.12);
    p.set(x, y, mixc(base, [190, 230, 255], Math.pow(c, 3) * 0.55), 175);
  });
}

function glass(p) {
  p.each((x, y) => p.set(x, y, [235, 250, 255], 26));
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
    p.set(i, k, [240, 252, 255], 230 - k * 50); p.set(k, i, [240, 252, 255], 230 - k * 50);
    p.set(i, N - 1 - k, [150, 190, 210], 230 - k * 50); p.set(N - 1 - k, i, [150, 190, 210], 230 - k * 50);
  }
  for (let i = 8; i < 28; i++) { p.set(i, 36 - i, [255, 255, 255], 200); p.set(i + 1, 36 - i, [255, 255, 255], 200); p.set(i + 4, 36 - i, [255, 255, 255], 110); }
  for (let i = 38; i < 48; i++) p.set(i, 88 - i, [255, 255, 255], 150);
}

function snowTop(p) {
  const n = fbm(p.seed, 16, 3);
  p.each((x, y) => p.set(x, y, mixc([214, 228, 246], [252, 254, 255], n(x, y) * 1.2)));
  for (let k = 0; k < 60; k++) p.set(Math.floor(p.r() * N), Math.floor(p.r() * N), [255, 255, 255]);
  p.bevel(1.03, 0.9);
}

function snowSide(p) {
  dirt(p);
  const edge = fbm(p.seed + 9, 8, 2);
  for (let x = 0; x < N; x++) {
    const h = 14 + Math.floor(edge(x, 0) * 10);
    for (let y = 0; y < h; y++) p.set(x, y, mixc([252, 254, 255], [200, 216, 236], y / h));
    p.mul(x, h, 0.75);
  }
  p.bevel(1.04, 0.84);
}

function polished(p, base = '#aab1be') {
  const n = fbm(p.seed, 24, 3);
  const B = hex(base);
  p.each((x, y) => p.set(x, y, B.map((c) => c * (0.95 + n(x, y) * 0.1))));
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const f = k === 0 ? 1.18 : k === 3 ? 0.85 : 1.05;
    p.mul(i, 4 + k, k === 3 ? 0.85 : 1); p.mul(4 + k, i, k === 3 ? 0.85 : 1);
    void f;
  }
  for (let i = 6; i < N - 6; i++) { p.mul(i, 6, 1.12); p.mul(6, i, 1.12); p.mul(i, N - 7, 0.82); p.mul(N - 7, i, 0.82); }
  p.bevel(1.12, 0.78, 3);
}

function quartz(p) {
  const n = fbm(p.seed, 20, 3);
  p.each((x, y) => {
    const vein = Math.abs(Math.sin((x * 0.15 + y * 0.32 + n(x, y) * 6)));
    p.set(x, y, mixc([236, 230, 222], [250, 248, 244], n(x, y)).map((c) => c * (vein < 0.06 ? 0.9 : 1)));
  });
  p.bevel(1.06, 0.86, 3);
}

function clayTile(p, rgb) {
  const n = fbm(p.seed, 12, 3);
  p.each((x, y) => p.set(x, y, rgb.map((c) => c * (0.88 + n(x, y) * 0.2))));
  for (let i = 0; i < N; i++) { p.mul(i, 31, 0.8); p.mul(i, 32, 1.1); p.mul(31, i, 0.8); p.mul(32, i, 1.1); }
  p.bevel(1.08, 0.82, 3);
}

function lava(p) {
  const n = fbm(p.seed, 16, 4);
  p.each((x, y) => {
    const v = n(x, y);
    p.set(x, y, v > 0.62 ? mixc([255, 200, 60], [255, 250, 180], (v - 0.62) * 3) : v > 0.45 ? mixc([230, 90, 20], [255, 160, 30], (v - 0.45) * 6) : mixc([120, 20, 10], [210, 60, 20], v * 2));
  });
}

function gravel(p) {
  const v = voronoi(p.seed, 60);
  p.each((x, y) => {
    const q = v(x, y);
    const edge = q.d2 - q.d1;
    const tone = [0.65, 0.8, 0.95, 1.1][Math.floor(q.id * 4)];
    p.set(x, y, [140, 132, 128].map((c) => c * tone * (edge < 1 ? 0.6 : 1) * (1.05 - q.d1 * 0.03)));
  });
  p.bevel(1.05, 0.86);
}

// name -> painter. Team-coloured fluff/clay are added by the atlas.
export const HD_PAINTERS = {
  turf_top: (p) => grassTop(p),
  turf_side: grassSide,
  loam: (p) => dirt(p),
  stone: (p) => stone(p),
  slate: (p) => stone(p, '#8b93a7'),
  cobble: (p) => cobble(p),
  bricks: (p) => stoneBricks(p),
  bricks_mossy: (p) => { stoneBricks(p); const n = fbm(p.seed + 1, 12, 3); p.each((x, y) => { if (n(x, y) > 0.6) p.set(x, y, mixc(p.get(x, y), hex('#5a9a3a'), 0.75)); }); },
  red_brick: (p) => bricks(p),
  planks_oak: (p) => planks(p),
  timber: (p) => planks(p, '#dd9450', '#9a5a20'),
  planks_dark: (p) => planks(p, '#7c5132', '#4a2a14'),
  oak_log_side: (p) => logSide(p),
  oak_log_top: (p) => logTop(p),
  log_side: birchSide,
  log_top: (p) => logTop(p, '#e6c38c', '#cfa168', '#efe6d1'),
  log_dark_side: (p) => logSide(p, '#4a3020', '#6a4a2a'),
  log_dark_top: (p) => logTop(p, '#956a3e', '#7a5430', '#4f3420'),
  jungle_log_side: (p) => logSide(p, '#5a4224', '#7a5a2e'),
  leaf: (p) => leaves(p, '#3fae4f', '#6bd47a', '#2c843a'),
  oak_leaf: (p) => leaves(p),
  jungle_leaf: (p) => leaves(p, '#2e9a3a', '#6ed85a', '#1d6a28'),
  leaf_autumn: (p) => leaves(p, '#e8862e', '#ffbb55', '#b2571b'),
  cherry_log_side: (p) => logSide(p, '#5a2e34', '#7a4048'),
  cherry_log_top: (p) => logTop(p, '#e8a0a8', '#c97a86', '#5a2e34'),
  cherry_planks: (p) => planks(p, '#f2b6b8', '#c4808a'),
  cherry_leaf: (p) => leaves(p, '#f39ac0', '#ffd0e4', '#d0689a'),
  acacia_log_side: (p) => logSide(p, '#6e6a62', '#8e8a80'),
  acacia_log_top: (p) => logTop(p, '#e0823a', '#b9602a', '#6e6a62'),
  acacia_planks: (p) => planks(p, '#e0823a', '#a85020'),
  acacia_leaf: (p) => leaves(p, '#7aa63a', '#a8cc5a', '#56802a'),
  mangrove_log_side: (p) => logSide(p, '#4a2a22', '#6a3a2e'),
  mangrove_log_top: (p) => logTop(p, '#a8463a', '#86342a', '#4a2a22'),
  mangrove_planks: (p) => planks(p, '#a8463a', '#6e2a20'),
  mangrove_leaf: (p) => leaves(p, '#3e8a32', '#62b04e', '#285e20'),
  bamboo_block: (p) => logSide(p, '#a8b83a', '#c8d85a'),
  bamboo_planks: (p) => planks(p, '#e6d06a', '#b0982e'),
  ore_copper: (p) => ore(p, '#d8744a', '#7ad6b0'),
  ore_ruby: (p) => ore(p, '#e8304a', '#ffc0c8'),
  ore_sapphire: (p) => ore(p, '#2f6ae8', '#c0d8ff'),
  ore_quartz: (p) => ore(p, '#f2eee6', '#ffffff'),
  amethyst: (p) => ore(p, '#9a5ae8', '#e8d0ff'),
  sand: (p) => sand(p),
  gravel,
  ore_coal: (p) => ore(p, '#2a2a30', '#5a5a66'),
  ore_iron: (p) => ore(p, '#d8a684', '#fff0e0'),
  ore_gold: (p) => ore(p, '#ffcf3a', '#fffbd0'),
  ore_diamond: (p) => ore(p, '#4fe6f6', '#ffffff'),
  ore_emerald: (p) => ore(p, '#33d66b', '#e0ffe8'),
  water, lava, glass,
  snow_top: snowTop,
  snow_side: snowSide,
  polished: (p) => polished(p),
  quartz,
  mud: (p) => dirt(p, '#5e4636'),
  moss: (p) => grassTop(p, '#5a9a35', '#7ab84a', '#3e7a25'),
  path_top: (p) => dirt(p, '#b48a52'),
  sandstone_top: (p) => sand(p, '#e8cc8a'),
};


// ============================================================ hand-painted tiles
// Deliberate palettes (5-7 shades per material, dark -> light), light from the
// top-left, crisp rims, ordered dithering instead of soft gradients, and noise
// only where the material needs it. Shapes are cropped from these by position,
// so a tile's layout lines up with the boxes that use it.

const R = (...h) => h.map(hex);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;
function h2(x, y, s = 0) {
  let h = Math.imul((x | 0) ^ Math.imul(y | 0, 0x27d4eb2d) ^ Math.imul(s | 0, 0x165667b1), 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
// Ramp colour for a fractional index, ordered-dithered between neighbours.
function rc(ramp, i, x, y, dith = 0.5) {
  const k = Math.round(i + bay(x, y) * dith);
  return ramp[k < 0 ? 0 : k >= ramp.length ? ramp.length - 1 : k];
}
// Seamless value noise with nx by ny cells over the tile (anisotropic streaks).
function vnoise(seed, nx, ny) {
  const r = rng(seed);
  const g = Float32Array.from({ length: nx * ny }, r);
  return (x, y) => {
    const fx = (x / N) * nx, fy = (y / N) * ny;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = smooth(fx - x0), ty = smooth(fy - y0);
    const at = (i, j) => g[(((j % ny) + ny) % ny) * nx + (((i % nx) + nx) % nx)];
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), tx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
  };
}
const fillc = (p, c, a = 255) => p.each((x, y) => p.set(x, y, c, a));
function rect(p, x0, y0, w, h, c, a = 255) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) p.set(x, y, c, a); }
function line(p, x0, y0, x1, y1, c, a = 255) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  for (;;) {
    p.set(x0, y0, c, a);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
function transpose(p) {
  const d = p.d.slice();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, j = (x * N + y) * 4;
    p.d[i] = d[j]; p.d[i + 1] = d[j + 1]; p.d[i + 2] = d[j + 2]; p.d[i + 3] = d[j + 3];
  }
}
// A raised block of material lit from the top-left: lit rim, shadow rim and a
// mottled body. `tone(x, y)` (0..1) adds low-frequency variation. Wraps.
function panel(p, x0, y0, w, h, ramp, o = {}) {
  const { base = 2.5, lit = 1.2, dark = 1.2, rim = 1, rim2 = true, tone = null, amp = 0.5, dith = 0.7 } = o;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    let i = base + (tone ? (tone(((X % N) + N) % N, ((Y % N) + N) % N) - 0.5) * amp * 2 : 0);
    const top = y < rim, left = x < rim, bot = y >= h - rim, right = x >= w - rim;
    if (top || left) i = base + lit;
    if (bot || right) i = base - dark;
    if ((top && right) || (left && bot)) i = base;
    else if (rim2 && !(top || left || bot || right)) {
      if (y === rim || x === rim) i += lit * 0.45;
      if (y === h - rim - 1 || x === w - rim - 1) i -= dark * 0.4;
    }
    p.set(X, Y, rc(ramp, i, X, Y, dith));
  }
}
// Rows of bricks with mortar on their top/left: rows = [{ h, ws: [widths], off }].
function brickRows(p, rows, ramp, mortar, o = {}) {
  const { mw = 2, seed = p.seed, vary = 0.7, base = 2.5, shadow = null, each = null, ...po } = o;
  let y = 0;
  rows.forEach((row, ri) => {
    let x = row.off ?? 0;
    row.ws.forEach((w, bi) => {
      for (let yy = 0; yy < row.h; yy++) for (let xx = 0; xx < w; xx++) {
        const m = yy < mw || xx < mw;
        if (!m) continue;
        const sh = shadow && (yy === 0 || xx === 0);
        p.set(x + xx, y + yy, sh ? shadow : mortar);
      }
      const b = base + (h2(ri, bi, seed) - 0.5) * vary * 2;
      panel(p, x + mw, y + mw, w - mw, row.h - mw, ramp, { base: b, ...po });
      each?.(x + mw, y + mw, w - mw, row.h - mw, ri, bi);
      x += w;
    });
    y += row.h;
  });
}
// A chip knocked out of a brick corner and a hairline crack, for wear.
function chip(p, x, y, ramp, dir = 1) {
  p.set(x, y, ramp[1]); p.set(x + dir, y, ramp[1]); p.set(x, y + 1, ramp[1]); p.set(x + dir, y + 1, ramp[2]);
}
function crack(p, x, y, len, ramp, seed) {
  let a = h2(x, y, seed) * 6.28;
  for (let s = 0; s < len; s++) {
    a += (h2(s, x, seed) - 0.5) * 1.2;
    x += Math.cos(a); y += Math.sin(a);
    p.set(Math.round(x), Math.round(y), ramp[1]);
    p.set(Math.round(x) + 1, Math.round(y) + 1, ramp[ramp.length - 2]);
  }
}
// Wood grain along x (horizontal boards). Paint vertical by transposing.
function grainH(p, x0, y0, w, h, ramp, o = {}) {
  const { base = 2.7, amp = 0.8, seed = p.seed, dith = 0.65, lines = 0.2 } = o;
  const s = vnoise(seed + 31, 3, 20), wv = vnoise(seed + 47, 4, 4);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const X = ((x % N) + N) % N, Y = ((y % N) + N) % N;
    const g = s(X, Y + (wv(X, Y) - 0.5) * 7);
    let i = base + (g - 0.5) * amp * 2;
    if (g < lines) i = base - 1.3;
    p.set(x, y, rc(ramp, i, x, y, dith));
  }
}
function knot(p, cx, cy, ramp) {
  for (let y = -3; y <= 3; y++) for (let x = -5; x <= 5; x++) {
    const d = Math.hypot(x / 1.7, y);
    if (d < 1.2) p.set(cx + x, cy + y, ramp[0]);
    else if (d < 2.2) p.set(cx + x, cy + y, ramp[1]);
    else if (d < 3.2 && (x + y) % 2) p.set(cx + x, cy + y, ramp[2]);
  }
}
function nail(p, x, y, dark = hex('#3a3236'), light = hex('#b9b2ad')) { p.set(x, y, dark); p.set(x + 1, y, dark); p.set(x, y + 1, dark); p.set(x + 1, y + 1, hex('#5a5258')); p.set(x, y, light); }
function rivet(p, x, y, ramp) { p.set(x, y, ramp[ramp.length - 1]); p.set(x + 1, y, ramp[ramp.length - 2]); p.set(x, y + 1, ramp[ramp.length - 2]); p.set(x + 1, y + 1, ramp[1]); p.set(x + 2, y + 1, ramp[0]); p.set(x + 1, y + 2, ramp[0]); p.set(x + 2, y + 2, ramp[0]); }
// Dark outline around opaque pixels of a cutout tile (plants, webs).
function outlineCut(p, k = 0.5) {
  const a = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : p.d[(y * N + x) * 4 + 3]);
  const add = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (a(x, y)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (a(x + dx, y + dy) > 200) { const c = p.get(x + dx, y + dy); add.push([x, y, c.map((v) => v * k)]); break; }
  }
  for (const [x, y, c] of add) p.set(x, y, c, 255);
}

// ------------------------------------------------------------ palettes
const PAL = {
  white: R('#8a919e', '#a7aeb9', '#c0c6cf', '#d6dbe2', '#eaedf1', '#fbfcfd'),
  lavender: R('#5a5274', '#776f96', '#9089b0', '#a8a1c6', '#bfb9d9', '#d6d1ea'),
  grey: R('#6b717f', '#878d9a', '#9fa5b1', '#b5bac4', '#cacfd7', '#dfe2e8'),
  dark: R('#202229', '#2a2d35', '#353842', '#41454f', '#4f5461', '#626876'),
  terra: R('#7a3221', '#9a4028', '#b65133', '#cd6741', '#df8253', '#eca070'),
  green: R('#163a22', '#225532', '#2f7240', '#3f8e4d', '#56a95f', '#7cc479'),
  leaf: R('#163c17', '#21541e', '#2d6f27', '#3d8b30', '#53a63c', '#70c04c', '#98da64'),
  marble: R('#8c8983', '#aba8a1', '#c6c3bc', '#dcd9d3', '#edebe6', '#fbfaf7'),
  yellow: R('#74480a', '#a86d0e', '#d69515', '#f2b723', '#ffd44a', '#ffeea0'),
  wood: R('#55301a', '#784322', '#97572b', '#b46c37', '#cc8746', '#e2a663'),
  oak: R('#3b2213', '#52301a', '#6a4022', '#83532c', '#9c6a3a', '#b5844f'),
  plank: R('#6a4425', '#8a5a31', '#a8713e', '#c38a4d', '#d9a462', '#ebc07e'),
  iron: R('#1b1e25', '#2b3039', '#40464f', '#5b6370', '#808a99', '#b3bccb'),
  steel: R('#1d2a33', '#2c414f', '#3e5c6b', '#56808f', '#7ea9b6', '#b8dbe3'),
  brass: R('#5a3a10', '#8a5c18', '#b78124', '#daa53b', '#f2ca66', '#fff0b0'),
  rope: R('#563a1c', '#785629', '#997435', '#b89146', '#d2ad60', '#e8cb88'),
  red: R('#4c0e18', '#6b1524', '#8b1f31', '#aa2c3e', '#c6414d', '#dd6468'),
  gold: R('#7a4a08', '#a96d10', '#d8971a', '#f5bd2c', '#ffdc5c', '#fff3b0'),
  glow: R('#c4561c', '#ea8a2c', '#fbb646', '#ffd770', '#ffef9e', '#fffbe0'),
  stone: R('#6d7380', '#868c98', '#9ea4b0', '#b4b9c3', '#c9cdd5', '#dfe2e7'),
  graphite: R('#121419', '#1b1e26', '#252933', '#313643', '#404757', '#596276'),
  clay: R('#83412a', '#9c4f33', '#b5603f', '#c9714b', '#d98659', '#e8a072'),
};

// ------------------------------------------------------------ building blocks

function whiteBricks(p, ramp = PAL.white, mortar = '#3a3f4b', shadow = '#2c303a') {
  const t = fbm(p.seed, 16, 3);
  const rows = [0, 1, 2, 3].map((r) => ({ h: 16, ws: [32, 32], off: r % 2 ? 16 : 0 }));
  brickRows(p, rows, ramp, hex(mortar), { shadow: hex(shadow), base: 2.8, vary: 0.45, lit: 1.4, dark: 1.4, tone: t, amp: 0.4, dith: 0.45,
    each: (x, y, w, h, ri, bi) => {
      const s = h2(ri, bi, p.seed + 5);
      if (s < 0.35) chip(p, x + w - 3, y + h - 3, ramp, 1);
      if (s > 0.8) chip(p, x + 1, y + 1, ramp, 1);
      for (let k = 0; k < 3; k++) p.set(x + 3 + Math.floor(h2(k, ri * 7 + bi, p.seed) * (w - 6)), y + 3 + Math.floor(h2(bi, k * 3 + ri, p.seed) * (h - 6)), ramp[h2(k, bi, ri) < 0.6 ? 2 : 5]);
    } });
  crack(p, 40, 37, 7, ramp, p.seed);
}

function lavenderBricks(p) {
  const t = fbm(p.seed + 3, 20, 2);
  const rows = [0, 1, 2, 3].map((r) => ({ h: 16, ws: [32, 32], off: r % 2 ? 16 : 0 }));
  brickRows(p, rows, PAL.lavender, hex('#423b58'), { shadow: hex('#352f48'), base: 2.6, vary: 0.55, lit: 1.3, dark: 1.3, tone: t, amp: 0.45,
    each: (x, y, w, h, ri, bi) => { if (h2(ri, bi, 9) < 0.4) chip(p, x + w - 3, y + 1, PAL.lavender, -1); } });
}

function stoneTiles(p) {
  const t = fbm(p.seed, 24, 2), ramp = PAL.grey;
  fillc(p, hex('#4b505c'));
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const x0 = tx * 32, y0 = ty * 32;
    for (let i = 0; i < 32; i++) { p.set(x0 + i, y0, hex('#3d414c')); p.set(x0, y0 + i, hex('#3d414c')); }
    const b = 2.5 + (h2(tx, ty, p.seed) - 0.5) * 0.9;
    panel(p, x0 + 2, y0 + 2, 30, 30, ramp, { base: b, lit: 1.5, dark: 1.3, rim: 1, tone: t, amp: 0.5 });
    if (h2(tx, ty, 3) < 0.5) chip(p, x0 + 29, y0 + 29, ramp, -1);
  }
  crack(p, 12, 48, 6, ramp, p.seed + 1);
  for (let k = 0; k < 24; k++) { const x = Math.floor(h2(k, 1, p.seed) * 64), y = Math.floor(h2(k, 2, p.seed) * 64); if (p.get(x, y)[0] > 120) p.set(x, y, ramp[h2(k, 3) < 0.5 ? 1 : 5]); }
}

function darkStone(p) {
  const t = fbm(p.seed, 12, 3);
  brickRows(p, [{ h: 32, ws: [40, 24], off: 0 }, { h: 32, ws: [24, 40], off: 12 }], PAL.dark, hex('#14151a'), { mw: 1, base: 2.4, vary: 0.5, lit: 1.3, dark: 1.2, tone: t, amp: 0.7, dith: 0.9 });
  for (let k = 0; k < 40; k++) p.set(Math.floor(h2(k, 5, p.seed) * 64), Math.floor(h2(k, 6, p.seed) * 64), PAL.dark[h2(k, 7) < 0.7 ? 5 : 0]);
  crack(p, 20, 18, 9, PAL.dark, p.seed);
}

function terracottaBricks(p) {
  const t = fbm(p.seed, 10, 2), rows = [];
  for (let r = 0; r < 8; r++) rows.push({ h: 8, ws: r % 2 ? [16, 24, 24] : [24, 20, 20], off: (r * 13) % 64 });
  brickRows(p, rows, PAL.terra, hex('#e2ccb0'), { mw: 1, shadow: hex('#b4967a'), base: 2.6, vary: 0.6, lit: 1.2, dark: 1.3, tone: t, amp: 0.45, rim2: false,
    each: (x, y, w, h, ri, bi) => { if (h2(ri, bi, 4) < 0.25) p.set(x + 3 + Math.floor(h2(bi, ri) * (w - 6)), y + 3, PAL.terra[1]); } });
}

function greenPlanks(p, ramp = PAL.green) {
  const g = vnoise(p.seed + 2, 3, 16), w = vnoise(p.seed + 3, 6, 6);
  for (let b = 0; b < 4; b++) {
    const y0 = b * 16, tone = (h2(b, 0, p.seed) - 0.5) * 0.5;
    for (let r = 0; r < 16; r++) for (let x = 0; x < N; x++) {
      const y = y0 + r;
      let i;
      if (r <= 1) i = 1.2 + r * 0.6;             // in the shadow of the board above
      else if (r === 13) i = 4.4;                 // lip catches the light
      else if (r === 14) i = 2;
      else if (r === 15) i = 0;                   // gap
      else i = 3.3 - (r - 2) * 0.06 + (g(x, y + (w(x, y) - 0.5) * 6) - 0.5) * 0.9;
      p.set(x, y, rc(ramp, i + tone, x, y, 0.45));
    }
    const seam = Math.floor(h2(b, 1, p.seed) * 56) + 4;
    for (let r = 2; r < 15; r++) { p.set(seam, y0 + r, ramp[0]); p.set(seam + 1, y0 + r, ramp[4]); }
    nail(p, seam - 3, y0 + 6); nail(p, seam + 3, y0 + 6);
    // A chip of paint showing the wood underneath.
    if (h2(b, 2, p.seed) < 0.6) { const cx = Math.floor(h2(b, 3, p.seed) * 50) + 6; rect(p, cx, y0 + 8, 3, 2, hex('#a4774a')); p.set(cx + 3, y0 + 8, hex('#7a5532')); p.set(cx, y0 + 10, hex('#7a5532')); }
  }
}

function hedgeTile(p) {
  const ramp = PAL.leaf, v = voronoi(p.seed, 30), t = fbm(p.seed + 1, 16, 2);
  p.each((x, y) => {
    const q = v(x, y), e = q.d2 - q.d1;
    const lx = (x - q.cx) / 7, ly = (y - q.cy) / 7;
    let i = 3.3 - (lx + ly) * 1.15 + (q.id - 0.5) * 0.9 + (t(x, y) - 0.5) * 0.8;
    if (e < 1.2) i = 0.7; else if (e < 2.4) i = Math.min(i, 1.8);
    p.set(x, y, rc(ramp, i, x, y, 0.55));
  });
  // Single leaves catching the light.
  for (let k = 0; k < 120; k++) {
    const x = Math.floor(h2(k, 1, p.seed) * 64), y = Math.floor(h2(k, 2, p.seed) * 64);
    const c = p.get(x, y);
    if (c[1] < 110) continue;
    p.set(x, y, ramp[6]); p.set(x + 1, y, ramp[5]); p.set(x, y + 1, ramp[4]); p.set(x + 1, y + 1, ramp[3]);
  }
  for (let k = 0; k < 50; k++) p.set(Math.floor(h2(k, 4, p.seed) * 64), Math.floor(h2(k, 5, p.seed) * 64), ramp[0]);
}

function pillarSide(p) {
  const ramp = PAL.marble, prof = [4.4, 3.4, 1.2, 1.5, 2.2, 2.7, 3.2, 3.8];
  const vein = vnoise(p.seed, 8, 2);
  p.each((x, y) => {
    let i = prof[x % 8] + (vein(x, y) - 0.5) * 0.5;
    if (y === 0) i = 5; else if (y === 1) i = Math.max(i, 4); else if (y === 63) i = 0.6; else if (y === 62) i = Math.min(i, 2);
    p.set(x, y, rc(ramp, i, x, y, 0.6));
  });
  for (let y = 4; y < 60; y++) { const x = Math.round(20 + y * 0.35 + Math.sin(y * 0.2) * 2); if (x % 8 > 3) p.set(x, y, ramp[2]); }
}
function pillarTop(p) {
  const ramp = PAL.marble;
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const edge = 28 + Math.cos(a * 16) * 1.2;
    let i;
    if (d > edge + 1) i = 1.3;
    else if (d > edge - 1) i = (dx + dy) < 0 ? 4.6 : 0.8;
    else i = 3.4 - (dx + dy) / 48 - (d < 9 ? 0.6 : 0) + (Math.abs(d - 19) < 0.8 ? -1 : 0);
    p.set(x, y, rc(ramp, i, x, y, 0.7));
  });
  for (let i = 0; i < N; i++) { p.mul(i, 0, 1.1); p.mul(0, i, 1.1); p.mul(i, 63, 0.75); p.mul(63, i, 0.75); }
}

function yellowTrim(p) {
  const ramp = PAL.yellow, t = vnoise(p.seed, 2, 24);
  panel(p, 0, 0, 64, 64, ramp, { base: 3, lit: 1.6, dark: 1.8, rim: 2, tone: t, amp: 0.25 });
  for (const y of [21, 42]) for (let x = 3; x < 61; x++) { p.set(x, y, ramp[1]); p.set(x, y + 1, ramp[2]); p.set(x, y + 2, ramp[4]); }
  for (const [x, y] of [[5, 5], [56, 5], [5, 56], [56, 56], [5, 30], [56, 30]]) rivet(p, x, y, PAL.yellow);
}

function slabTop(p) {
  const ramp = PAL.stone, t = fbm(p.seed, 24, 2);
  panel(p, 0, 0, 64, 64, ramp, { base: 2.8, lit: 1.6, dark: 1.6, rim: 1, tone: t, amp: 0.3, dith: 0.35 });
  for (let i = 6; i < 58; i++) { p.set(i, 6, ramp[1]); p.set(6, i, ramp[1]); p.set(i, 7, ramp[4]); p.set(7, i, ramp[4]); p.set(i, 57, ramp[5]); p.set(57, i, ramp[5]); }
}
function slabSide(p) {
  const ramp = PAL.stone, t = fbm(p.seed, 24, 2);
  panel(p, 0, 0, 64, 32, ramp, { base: 2.7, lit: 1.6, dark: 1.8, tone: t, amp: 0.3, dith: 0.35 });
  panel(p, 0, 32, 64, 32, ramp, { base: 2.5, lit: 1.6, dark: 1.8, tone: t, amp: 0.3, dith: 0.35 });
}

function windowTile(p) {
  const fr = R('#1d140f', '#2c1f17', '#3e2c20', '#56402e', '#70543c');
  p.each((x, y) => {
    const g = 0.75 - y / 160;
    p.set(x, y, mixc(hex('#a8d8ec'), hex('#e6f7ff'), g), 70 + Math.round(y / 4));
  });
  for (const [sx, sy] of [[6, 6], [36, 6], [6, 36], [36, 36]]) {
    for (let k = 0; k < 14; k++) { p.set(sx + 4 + k, sy + 18 - k, [255, 255, 255], 150); p.set(sx + 5 + k, sy + 18 - k, [255, 255, 255], 90); }
    for (let k = 0; k < 6; k++) p.set(sx + 12 + k, sy + 20 - k, [255, 255, 255], 110);
  }
  const frame = (x, y, w, h) => panel(p, x, y, w, h, fr, { base: 2.2, lit: 1.4, dark: 1.2, rim: 1, rim2: false });
  frame(0, 0, 64, 5); frame(0, 59, 64, 5); frame(0, 0, 5, 64); frame(59, 0, 5, 64);
  frame(30, 0, 4, 64); frame(0, 30, 64, 4);
}

function pane(p) {
  p.each((x, y) => p.set(x, y, mixc(hex('#b4e4f6'), hex('#eefbff'), 0.6 - y / 128), 62));
  for (let k = 0; k < 22; k++) { p.set(12 + k, 40 - k, [255, 255, 255], 150); p.set(13 + k, 40 - k, [255, 255, 255], 90); p.set(17 + k, 40 - k, [255, 255, 255], 60); }
  for (let k = 0; k < 8; k++) p.set(40 + k, 52 - k, [255, 255, 255], 120);
  const fr = R('#55606d', '#8c99a7', '#b9c4cf', '#dbe3ea', '#f3f6f9');
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
    const c = k === 0 ? 3 : k === 1 ? 2 : 1;
    p.set(i, k, fr[k === 0 ? 4 : c]); p.set(k, i, fr[k === 0 ? 4 : c]);
    p.set(i, 63 - k, fr[k === 0 ? 0 : 1]); p.set(63 - k, i, fr[k === 0 ? 0 : 1]);
  }
}
function paneEdge(p) { const fr = R('#55606d', '#8c99a7', '#b9c4cf', '#dbe3ea', '#f3f6f9'); p.each((x, y) => p.set(x, y, rc(fr, 2.6 + (x % 8 === 0 ? 0.8 : 0), x, y, 0.4))); }

function bars(p) {
  const ramp = PAL.iron, prof = [3, 4.4, 3.6, 2.2, 1];
  for (let b = 0; b < 4; b++) for (let y = 0; y < N; y++) for (let k = 0; k < 5; k++) p.set(b * 16 + 6 + k, y, rc(ramp, prof[k] - (y % 16 === 15 ? 0.5 : 0), b * 16 + 6 + k, y, 0.4));
  for (const y0 of [1, 59]) for (let x = 0; x < N; x++) { p.set(x, y0, ramp[5]); p.set(x, y0 + 1, ramp[3]); p.set(x, y0 + 2, ramp[2]); p.set(x, y0 + 3, ramp[0]); }
  for (let b = 0; b < 4; b++) for (const y0 of [1, 59]) { p.set(b * 16 + 7, y0 + 1, ramp[5]); p.set(b * 16 + 8, y0 + 2, ramp[4]); }
}
function barsEdge(p) { const ramp = PAL.iron; p.each((x, y) => p.set(x, y, rc(ramp, 2.6 + (y % 16 === 0 ? 1 : 0), x, y, 0.5))); }

function woodRail(p, ramp = PAL.wood) {
  grainH(p, 0, 0, 64, 64, ramp, { base: 2.8, amp: 0.7, lines: 0.16 });
  knot(p, 44, 22, ramp);
}
function woodPost(p) { woodRail(p); transpose(p); }

function tableTop(p, ramp = PAL.wood) {
  for (let b = 0; b < 4; b++) {
    grainH(p, 0, b * 16, 64, 16, ramp, { base: 2.9 + (h2(b, 0, p.seed) - 0.5) * 0.6, seed: p.seed + b, amp: 0.7 });
    for (let x = 0; x < N; x++) { p.set(x, b * 16, ramp[4]); p.set(x, b * 16 + 15, ramp[0]); p.set(x, b * 16 + 14, ramp[2]); }
    const j = Math.floor(h2(b, 1, p.seed) * 50) + 7;
    for (let y = 1; y < 15; y++) { p.set(j, b * 16 + y, ramp[0]); p.set(j + 1, b * 16 + y, ramp[4]); }
    nail(p, j - 3, b * 16 + 4); nail(p, j - 3, b * 16 + 10); nail(p, j + 3, b * 16 + 4); nail(p, j + 3, b * 16 + 10);
  }
}

function railMetal(p) {
  const ramp = PAL.steel, s = vnoise(p.seed, 3, 32);
  p.each((x, y) => p.set(x, y, rc(ramp, 3 + (s(x, y) - 0.5) * 1.0 + (y % 8 === 0 ? 0.9 : y % 8 === 7 ? -0.8 : 0), x, y, 0.3)));
}

function cobweb(p) {
  const c1 = hex('#f4f7fa'), c2 = hex('#c9d0d8');
  const spokes = [];
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4 + (h2(k, 0, 3) - 0.5) * 0.3;
    const L = 31 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    spokes.push(a);
    line(p, 32, 32, 32 + Math.cos(a) * L, 32 + Math.sin(a) * L, c1, 255);
    line(p, 33, 32, 33 + Math.cos(a) * L, 32 + Math.sin(a) * L, c2, 235);
  }
  for (const r of [6, 12, 19, 26]) for (let k = 0; k < 8; k++) {
    const a0 = spokes[k], a1 = spokes[(k + 1) % 8] + (k === 7 ? Math.PI * 2 : 0);
    const steps = 6;
    let px = 32 + Math.cos(a0) * r, py = 32 + Math.sin(a0) * r;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, a = a0 + (a1 - a0) * t, rr = r - Math.sin(t * Math.PI) * r * 0.12;
      const nx = 32 + Math.cos(a) * rr, ny = 32 + Math.sin(a) * rr;
      line(p, px, py, nx, ny, r > 20 ? c2 : c1, 255);
      if (r < 20) line(p, px, py + 1, nx, ny + 1, c2, 200);
      px = nx; py = ny;
    }
  }
  for (const [x, y] of [[20, 14], [44, 40], [26, 46], [47, 21]]) { p.set(x, y, [255, 255, 255], 255); p.set(x + 1, y, [220, 235, 245], 200); }
}

function books(p, seed = 77) {
  const cols = ['#a8323c', '#2f4f9a', '#2f7a4a', '#d4a236', '#7a3f8f', '#2f8a8a', '#e3d6b8', '#c8642c'].map(hex);
  let x = 0, k = 0;
  while (x < N) {
    const w = 4 + Math.floor(h2(k, 0, seed) * 5), c = cols[Math.floor(h2(k, 1, seed) * cols.length)];
    const ramp = [c.map((v) => v * 0.45), c.map((v) => v * 0.7), c, c.map((v) => Math.min(255, v * 1.25 + 20))];
    for (let xx = 0; xx < w && x + xx < N; xx++) for (let y = 0; y < N; y++) {
      let i = xx === 0 ? 3 : xx === w - 1 ? 0 : xx === w - 2 ? 1 : 2;
      if ((y % 32 === 6 || y % 32 === 26) && xx > 0 && xx < w - 1) { p.set(x + xx, y, hex('#f0cc66')); continue; }
      if (y % 32 > 12 && y % 32 < 20 && xx > 0 && xx < w - 2 && w > 5) i = 3;
      p.set(x + xx, y, ramp[i]);
    }
    x += w; k++;
  }
}
function bookTop(p) {
  const pg = R('#b8a888', '#d8cbad', '#efe6d0', '#fbf6ea');
  books(p);
  p.each((x, y) => { const c = p.get(x, y); const sp = (c[0] + c[1] + c[2]) / 3; if (y % 32 > 3 && y % 32 < 28 && sp < 250) p.set(x, y, pg[(y % 3 === 0) ? 1 : 2]); });
}

function pot(p) {
  const ramp = PAL.clay;
  p.each((x, y) => {
    let i = 3.2 - x / 40;
    if (y < 14) i = y < 2 ? 5 : y > 11 ? 1.2 : 4 - x / 50;
    if (y >= 30 && y < 36) i = 1.8;
    if (y >= 32 && y < 34 && x % 8 < 4) i = 5;
    p.set(x, y, rc(ramp, i, x, y, 0.7));
  });
}
function potTop(p) {
  const ramp = PAL.clay, soil = R('#2a1a10', '#3d2716', '#55381f');
  p.each((x, y) => {
    const e = Math.min(x, y, 63 - x, 63 - y);
    if (e < 8) p.set(x, y, rc(ramp, e < 2 ? 4.5 : 3.2 - (x + y) / 80, x, y, 0.6));
    else p.set(x, y, rc(soil, 1 + (h2(x, y, 4) - 0.5) * 1.5, x, y, 0.8));
  });
  const lf = PAL.leaf;
  rect(p, 30, 26, 4, 14, lf[3]); rect(p, 22, 22, 9, 6, lf[4]); rect(p, 33, 18, 10, 6, lf[5]); p.set(23, 22, lf[6]); p.set(34, 18, lf[6]);
}

function lanternGlow(p) {
  const g = PAL.glow, iron = PAL.iron;
  p.each((x, y) => {
    const d = Math.hypot((x + 0.5 - 32) / 1.0, (y + 0.5 - 36) / 1.25);
    p.set(x, y, rc(g, 5.2 - d / 6, x, y, 0.8));
  });
  // Flame
  for (let y = 22; y < 46; y++) for (let x = 24; x < 40; x++) {
    const t = (y - 22) / 24, w = Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.9) * 6;
    if (Math.abs(x + 0.5 - 32) < w) p.set(x, y, t > 0.3 && Math.abs(x + 0.5 - 32) < w - 2.5 ? [255, 255, 245] : g[5]);
  }
  const fr = (x, y, w, h) => panel(p, x, y, w, h, iron, { base: 2, lit: 1.6, dark: 1.2, rim: 1, rim2: false });
  fr(0, 0, 64, 7); fr(0, 57, 64, 7); fr(0, 0, 7, 64); fr(57, 0, 7, 64);
  fr(20, 7, 3, 50); fr(41, 7, 3, 50);
}
function lanternMetal(p) {
  panel(p, 0, 0, 64, 64, PAL.iron, { base: 2.3, lit: 1.6, dark: 1.3, rim: 3, tone: fbm(p.seed, 16, 2), amp: 0.35 });
  for (const [x, y] of [[6, 6], [55, 6], [6, 55], [55, 55]]) rivet(p, x, y, PAL.iron);
}
function chain(p) {
  const ramp = PAL.iron;
  for (let y = 0; y < N; y++) {
    const k = y % 16;
    if (k < 10) { // ring seen face on
      for (let x = 27; x <= 36; x++) {
        const dx = (x + 0.5 - 32) / 4.6, dy = (k + 0.5 - 5) / 5;
        const d = Math.hypot(dx, dy);
        if (d < 1 && d > 0.45) p.set(x, y, ramp[dx + dy < 0 ? 5 : d > 0.8 ? 1 : 3]);
      }
    } else for (let x = 30; x <= 33; x++) p.set(x, y, ramp[x === 30 ? 4 : x === 33 ? 1 : 3]);
  }
}

function crateTile(p, x0, y0, s, top = false) {
  const ramp = PAL.plank, fr = R('#4a2c16', '#6a3f1f', '#8a5429', '#a86a34', '#c28343', '#d89c58');
  for (let b = 0; b < 4; b++) grainH(p, 0, b * 16, 64, 16, ramp, { base: 2.8 + (h2(b, 2, p.seed) - 0.5) * 0.5, seed: p.seed + b * 3, amp: 0.6 });
  const bh = s / 4;
  for (let b = 1; b < 4; b++) for (let x = x0; x < x0 + s; x++) { p.set(x, y0 + Math.round(b * bh) - 1, ramp[0]); p.set(x, y0 + Math.round(b * bh), ramp[4]); }
  const fw = Math.max(4, Math.round(s / 9));
  const bar = (x, y, w, h) => { grainH(p, x, y, w, h, fr, { base: 3, seed: p.seed + 9, amp: 0.5 }); for (let i = 0; i < w; i++) { p.set(x + i, y, fr[5]); p.set(x + i, y + h - 1, fr[0]); } for (let i = 0; i < h; i++) { p.set(x, y + i, fr[4]); p.set(x + w - 1, y + i, fr[1]); } };
  bar(x0, y0, s, fw); bar(x0, y0 + s - fw, s, fw); bar(x0, y0, fw, s); bar(x0 + s - fw, y0, fw, s);
  if (!top) {
    // Diagonal brace from bottom-left to top-right, lit along its upper edge.
    for (let t = fw; t < s - fw; t++) for (let k = -Math.floor(fw / 2) - 1; k <= Math.floor(fw / 2) + 1; k++) {
      const x = x0 + t + k, y = y0 + s - 1 - t;
      if (x < x0 + fw || x >= x0 + s - fw) continue;
      const edge = k === -Math.floor(fw / 2) - 1 ? 5 : k === Math.floor(fw / 2) + 1 ? 0 : 3 - k * 0.2;
      p.set(x, y, rc(fr, edge, x, y, 0.5));
    }
  }
  for (const [x, y] of [[x0 + 1, y0 + 1], [x0 + s - fw + 1, y0 + 1], [x0 + 1, y0 + s - fw + 1], [x0 + s - fw + 1, y0 + s - fw + 1]]) nail(p, x + Math.floor(fw / 2) - 1, y + Math.floor(fw / 2) - 1);
}

function barrelSide(p) {
  const ramp = PAL.oak, iron = PAL.iron, g = vnoise(p.seed, 16, 2);
  p.each((x, y) => {
    const st = x % 8, bulge = Math.sin(Math.PI * (y + 0.5) / 64) * 0.6;
    let i = 2.4 + (h2(Math.floor(x / 8), 0, p.seed) - 0.5) * 0.7 + bulge + (g(x, y) - 0.5) * 0.8;
    if (st === 0) i += 1.1; else if (st === 7) i = 0.3;
    if (y < 2) i -= 1;
    p.set(x, y, rc(ramp, i, x, y, 0.7));
  });
  for (const y0 of [8, 50]) for (let x = 0; x < N; x++) for (let k = 0; k < 6; k++) {
    const i = k === 0 ? 5 : k === 1 ? 4 : k === 5 ? 0 : k === 4 ? 1.5 : 3;
    p.set(x, y0 + k, rc(iron, i, x, y0 + k, 0.3));
  }
  for (let x = 4; x < N; x += 16) for (const y0 of [8, 50]) { p.set(x, y0 + 2, iron[5]); p.set(x + 1, y0 + 3, iron[1]); }
}
function barrelTop(p) {
  const ramp = PAL.oak, iron = PAL.iron;
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    let c;
    if (d > 27) c = rc(ramp, 0.6, x, y);
    else if (d > 24.5) c = rc(iron, (dx + dy) < 0 ? 4.5 : 1.5, x, y, 0.3);
    else if (d > 19) c = rc(ramp, 2.2 + ((a + Math.PI) * 8 / Math.PI % 1 < 0.12 ? -1.4 : (24.5 - d) / 6), x, y, 0.6);
    else {
      const bd = Math.floor((y + 3) / 13), ly = (y + 3) % 13;
      c = rc(ramp, ly === 0 ? 0.6 : ly === 1 ? 4 : 3 + (h2(bd, 0, p.seed) - 0.5) * 0.8 + (h2(x >> 2, y, 5) - 0.5) * 0.4, x, y, 0.6);
    }
    p.set(x, y, c);
  });
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (Math.hypot(x - 2, y - 2) < 2.6) p.set(40 + x, 36 + y, ramp[0]);
}

function ropeSide(p, ramp = PAL.rope) {
  p.each((x, y) => {
    const r = (y + 14) % 16;   // band rows 0..13, gap 14..15
    let c;
    if (r >= 14) c = ramp[0];
    else {
      const round = Math.cos(((r + 0.5) / 14 - 0.45) * Math.PI) * 1.3;
      const s = ((x + r * 1.2) % 6 + 6) % 6;
      c = rc(ramp, 1.8 + round + (s < 1 ? -1.3 : s < 3 ? 0.6 : 0), x, y, 0.5);
    }
    p.set(x, y, c);
  });
}
function ropeDark(p) { ropeSide(p, R('#2a1b0c', '#3b2814', '#4f3619', '#634420', '#7a5528', '#8f6632')); }
function ropeTop(p) {
  const ramp = PAL.rope;
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (d > 21.5 || d < 2.5) { p.set(x, y, ramp[0]); return; }
    const sp = (d + (a + Math.PI) / (Math.PI * 2) * 5) / 5;
    const f = sp % 1;
    const s = ((a * 12 + d * 0.8) % 2 + 2) % 2;
    p.set(x, y, rc(ramp, 2.4 + Math.sin(f * Math.PI) * 1.6 - (f < 0.12 ? 1.6 : 0) + (s < 0.5 ? -0.7 : 0) - (dx + dy) / 70, x, y, 0.5));
  });
}

function carpet(p) {
  const r = PAL.red, g = R('#8a5a16', '#c58f2c', '#eec060');
  p.each((x, y) => {
    let c = rc(r, 2.5 + ((x + y) % 2 ? 0.25 : -0.25) + (h2(x >> 1, y >> 1, 7) - 0.5) * 0.4, x, y, 0.5);
    const a = ((x + y) % 32 + 32) % 32, b = ((x - y) % 32 + 32) % 32;
    if (a === 0 || b === 0) c = g[2];
    else if (a === 1 || b === 1) c = g[1];
    else if (a === 31 || b === 31) c = r[0];
    const cx = ((x + 16) % 32) - 16, cy = ((y) % 32) - 16;
    const m = Math.abs(cx) + Math.abs(cy);
    if (m < 3) c = g[2]; else if (m === 4 || (m < 7 && (cx === 0 || cy === 0))) c = hex('#f1e2c2');
    p.set(x, y, c);
  });
}

function cmdSide(p) {
  const cs = PAL.graphite;
  panel(p, 0, 0, 64, 64, cs, { base: 2.6, lit: 1.8, dark: 1.6, rim: 2, tone: fbm(p.seed, 16, 2), amp: 0.3 });
  // Screen
  for (let y = 10; y < 40; y++) for (let x = 9; x < 55; x++) {
    const edge = y === 10 || x === 9 ? cs[0] : y === 39 || x === 54 ? cs[4] : null;
    p.set(x, y, edge ?? (y % 2 ? hex('#0a1322') : hex('#0d1829')));
  }
  const glow = [hex('#3cf0d6'), hex('#1f9e94'), hex('#ff5ad1'), hex('#ffd85a')];
  for (let row = 0; row < 6; row++) {
    let x = 12 + (row % 3) * 3;
    while (x < 50) {
      const w = 2 + Math.floor(h2(row, x, p.seed) * 9), c = glow[h2(x, row, 5) < 0.65 ? 0 : h2(x, row, 6) < 0.7 ? 1 : h2(x, row, 7) < 0.6 ? 2 : 3];
      for (let k = 0; k < w && x + k < 51; k++) p.set(x + k, 13 + row * 4, c);
      x += w + 2;
    }
  }
  for (let x = 12; x < 16; x++) p.set(x, 37, glow[0]);
  // Buttons and vent
  [['#ffb43a', 10], ['#52e06a', 20], ['#3cf0d6', 30], ['#ff4f5e', 40]].forEach(([c, x]) => { rect(p, x + 2, 45, 6, 4, hex(c)); p.set(x + 2, 45, [255, 255, 255]); for (let k = 0; k < 6; k++) p.set(x + 2 + k, 49, cs[0]); });
  for (let y = 53; y < 59; y += 2) for (let x = 10; x < 54; x++) { p.set(x, y, cs[0]); p.set(x, y + 1, cs[4]); }
  for (const [x, y] of [[4, 4], [57, 4], [4, 57], [57, 57]]) rivet(p, x, y, PAL.iron);
}
function cmdTop(p) {
  const cs = PAL.graphite;
  panel(p, 0, 0, 64, 64, cs, { base: 2.6, lit: 1.8, dark: 1.6, rim: 2, tone: fbm(p.seed, 16, 2), amp: 0.3 });
  p.each((x, y) => {
    const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32);
    if (d < 15 && d > 12) p.set(x, y, hex(d > 13.5 ? '#1f9e94' : '#3cf0d6'));
    else if (d <= 12 && d > 10.5) p.set(x, y, cs[0]);
    else if (d <= 10.5) p.set(x, y, rc(cs, 3.5 - (x + y - 64) / 20, x, y));
  });
  for (const [x, y] of [[4, 4], [57, 4], [4, 57], [57, 57]]) rivet(p, x, y, PAL.iron);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 10; i++) { p.set(27 + i, 6 + k * 2, cs[0]); p.set(27 + i, 50 + k * 2, cs[0]); }
}

function chestSide(p) {
  const ramp = PAL.plank, iron = PAL.iron;
  for (let b = 0; b < 6; b++) grainH(p, 0, b * 11, 64, 11, ramp, { base: 2.7 + (h2(b, 4, p.seed) - 0.5) * 0.5, seed: p.seed + b, amp: 0.6 });
  // Board seams: lid boards 8..27, body boards 30..63
  for (const y of [18, 41, 52]) for (let x = 4; x < 60; x++) { p.set(x, y, ramp[0]); p.set(x, y + 1, ramp[4]); }
  // Iron band under the lid and corner straps.
  for (let x = 4; x < 60; x++) for (let k = 0; k < 4; k++) p.set(x, 26 + k, iron[[4, 3, 2, 0][k]]);
  for (const x0 of [4, 56]) for (let y = 8; y < 64; y++) for (let k = 0; k < 4; k++) p.set(x0 + k, y, iron[[4, 3, 2, 1][k] - (y === 63 ? 1 : 0)]);
  for (const x0 of [5, 57]) for (const y of [11, 33, 58]) rivet(p, x0, y, iron);
  for (let x = 4; x < 60; x++) { p.set(x, 8, ramp[5]); p.set(x, 63, ramp[0]); }
}
function chestTop(p) {
  const ramp = PAL.plank, iron = PAL.iron;
  for (let b = 0; b < 6; b++) grainH(p, 0, b * 11, 64, 11, ramp, { base: 2.9 + (h2(b, 5, p.seed) - 0.5) * 0.5, seed: p.seed + b + 20, amp: 0.6 });
  for (const y of [22, 33, 44]) for (let x = 4; x < 60; x++) { p.set(x, y, ramp[0]); p.set(x, y + 1, ramp[4]); }
  for (let i = 4; i < 60; i++) for (let k = 0; k < 4; k++) {
    p.set(i, 4 + k, iron[[5, 3, 2, 1][k]]); p.set(4 + k, i, iron[[4, 3, 2, 1][k]]);
    p.set(i, 59 - k, iron[[0, 1, 2, 3][k]]); p.set(59 - k, i, iron[[0, 1, 2, 3][k]]);
  }
  for (const [x, y] of [[5, 5], [56, 5], [5, 56], [56, 56]]) rivet(p, x, y, iron);
}
function latch(p) {
  const ramp = PAL.brass;
  panel(p, 0, 0, 64, 64, ramp, { base: 3, lit: 1.5, dark: 1.5, rim: 1 });
  panel(p, 28, 20, 8, 16, ramp, { base: 3, lit: 2, dark: 2, rim: 1 });
  for (let y = 26; y < 31; y++) { p.set(31, y, hex('#24180a')); p.set(32, y, hex('#24180a')); }
  p.set(30, 26, hex('#24180a')); p.set(33, 26, hex('#24180a'));
}

// ------------------------------------------------------------ repainted classics

function echestSide(p) {
  const ramp = R('#0a1214', '#111d20', '#18292d', '#21383d', '#2d4a50', '#3d6168'), gem = R('#0e5c52', '#1fa88f', '#43e0b0', '#a6ffe2');
  panel(p, 0, 0, 64, 64, ramp, { base: 2.6, lit: 1.6, dark: 1.6, rim: 2, tone: fbm(p.seed, 12, 3), amp: 0.5 });
  for (let x = 2; x < 62; x++) { p.set(x, 22, ramp[0]); p.set(x, 23, ramp[0]); p.set(x, 24, ramp[4]); }
  for (let k = 0; k < 16; k++) { p.set(6 + k * 3.5 | 0, 12, gem[1]); p.set(6 + k * 3.5 | 0, 44, gem[1]); }
  panel(p, 26, 16, 12, 16, ramp, { base: 1.5, lit: 2, dark: 1.2, rim: 1 });
  for (let y = 19; y < 29; y++) for (let x = 28; x < 36; x++) { const d = Math.hypot(x + 0.5 - 32, (y + 0.5 - 24) * 0.8); if (d < 4) p.set(x, y, gem[d < 1.5 ? 3 : d < 2.8 ? 2 : 1]); }
}
function echestTop(p) {
  const ramp = R('#0a1214', '#111d20', '#18292d', '#21383d', '#2d4a50', '#3d6168'), gem = R('#0e5c52', '#1fa88f', '#43e0b0', '#a6ffe2');
  panel(p, 0, 0, 64, 64, ramp, { base: 2.6, lit: 1.6, dark: 1.6, rim: 2, tone: fbm(p.seed, 12, 3), amp: 0.5 });
  p.each((x, y) => { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); if (Math.abs(d - 18) < 1) p.set(x, y, gem[1]); else if (d < 7) p.set(x, y, gem[d < 3 ? 3 : d < 5 ? 2 : 1]); else if (Math.abs(d - 9) < 0.8) p.set(x, y, ramp[0]); });
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; p.set(Math.round(32 + Math.cos(a) * 18), Math.round(32 + Math.sin(a) * 18), gem[3]); }
}

// Our explosive: a bundle of red charges strapped round a warning plate.
function tntSide(p) {
  const r = R('#4e0b0e', '#7e1719', '#b02623', '#d84236', '#f66b52', '#ffa48a'), prof = [0.3, 1.6, 2.6, 3.4, 4.3, 4.6, 4.1, 3.6, 3.2, 3, 2.8, 2.6, 2.4, 2, 1.5, 0.9];
  p.each((x, y) => p.set(x, y, rc(r, prof[x % 16] + (y % 6 === 0 ? -0.35 : 0) + (y < 3 ? -1 : 0), x, y, 0.5)));
  const st = R('#1d1612', '#2e231b', '#433326', '#5a4533');
  for (let y = 25; y < 39; y++) for (let x = 0; x < N; x++) p.set(x, y, st[y === 25 ? 3 : y === 38 ? 0 : (x + y) % 4 === 0 ? 1 : 2]);
  const yl = R('#7a5208', '#c99213', '#ffcc33', '#ffe680');
  panel(p, 20, 20, 24, 24, yl, { base: 2.2, lit: 1.2, dark: 1.2, rim: 1 });
  for (let i = 20; i < 44; i++) { p.set(i, 20, hex('#1b1410')); p.set(20, i, hex('#1b1410')); p.set(i, 43, hex('#1b1410')); p.set(43, i, hex('#1b1410')); }
  // Warning mark
  const ink = hex('#1b1410');
  for (let y = 24; y < 35; y++) { const w = y < 27 ? 3 : y < 31 ? 2.5 : 2; for (let x = 0; x < 8; x++) if (Math.abs(x + 28.5 - 32) < w) p.set(28 + x, y, ink); }
  rect(p, 30, 37, 4, 4, ink);
  for (let y = 24; y < 33; y++) p.set(30, y, yl[3]);
}
function tntTop(p) {
  const r = R('#4e0b0e', '#7e1719', '#b02623', '#d84236', '#f66b52'), paper = R('#8a7356', '#c7ad86', '#e8d6b0', '#fbf0d8');
  p.each((x, y) => {
    const cx = (x % 16) + 0.5 - 8, cy = (y % 16) + 0.5 - 8, d = Math.hypot(cx, cy);
    let c;
    if (d > 7.6) c = hex('#2a0a0c');
    else if (d > 5.2) c = rc(r, 3.6 - (cx + cy) / 5, x, y, 0.4);
    else if (d > 1.6) c = rc(paper, 2.4 - (cx + cy) / 8, x, y, 0.4);
    else c = hex('#3a2a20');
    p.set(x, y, c);
  });
  // Fuse curling out of the middle charge with a spark.
  const fuse = [[24, 24], [26, 21], [29, 19], [32, 19], [35, 21], [36, 24], [35, 27], [33, 28], [31, 27]];
  for (let k = 1; k < fuse.length; k++) { line(p, fuse[k - 1][0], fuse[k - 1][1], fuse[k][0], fuse[k][1], hex('#2a211a')); line(p, fuse[k - 1][0] + 1, fuse[k - 1][1], fuse[k][0] + 1, fuse[k][1], hex('#5a4734')); }
  for (const [dx, dy, c] of [[0, 0, '#fff8d0'], [1, 0, '#ffd23f'], [-1, 0, '#ffd23f'], [0, 1, '#ff8a2a'], [0, -1, '#ffd23f'], [1, 1, '#ff5a2a'], [-1, -1, '#ffa040']]) p.set(31 + dx, 27 + dy, hex(c));
}

function crateSide(p) { crateTile(p, 0, 0, 64); }
function crateTop(p) { crateTile(p, 0, 0, 64, true); }
function crateSmallSide(p) { crateTile(p, 8, 16, 48); }
function crateSmallTop(p) { crateTile(p, 8, 8, 48, true); }

function roof(p) {
  const ramp = R('#3e100c', '#651a13', '#8e2619', '#b63625', '#d24f35', '#e9754f'), t = fbm(p.seed, 16, 2);
  fillc(p, ramp[0]);
  for (let row = 0; row < 4; row++) for (let k = -1; k < 4; k++) {
    const x0 = k * 16 + (row % 2 ? 8 : 0), y0 = row * 16, tone = (h2(row, k & 3, p.seed) - 0.5) * 0.6;
    for (let y = 0; y < 18; y++) for (let x = 0; x < 16; x++) {
      const cx = x + 0.5 - 8, by = y - 9;
      if (y > 9 && Math.hypot(cx * 1.05, by) > 7.4) continue;
      let i = 2.6 + tone + (t((x0 + x) & 63, (y0 + y) & 63) - 0.5) * 0.6 - cx / 14;
      if (y < 3) i -= 1.4 - y * 0.35;                       // under the row above
      if (x === 0) i += 1; if (x === 15) i -= 1.4;
      if (y > 9 && Math.hypot(cx * 1.05, by) > 6.2) i += by > 4 ? -1.2 : 1;
      p.set(x0 + x, y0 + y, rc(ramp, i, x0 + x, y0 + y, 0.6));
    }
  }
}

function lanternBlock(p) {
  const g = PAL.glow, iron = PAL.iron;
  p.each((x, y) => { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); p.set(x, y, rc(g, 5.3 - d / 6.5, x, y, 0.8)); });
  const fr = (x, y, w, h) => panel(p, x, y, w, h, iron, { base: 2, lit: 1.6, dark: 1.2, rim: 1, rim2: false });
  fr(0, 0, 64, 6); fr(0, 58, 64, 6); fr(0, 0, 6, 64); fr(58, 0, 6, 64); fr(30, 6, 4, 52); fr(6, 30, 52, 4);
  for (const [x, y] of [[1, 1], [60, 1], [1, 60], [60, 60], [30, 30]]) rivet(p, x + (x === 30 ? 0 : 0), y, iron);
}

function goldBlock(p) {
  const ramp = PAL.gold;
  panel(p, 0, 0, 64, 64, ramp, { base: 3, lit: 1.6, dark: 1.8, rim: 3, tone: fbm(p.seed, 24, 2), amp: 0.25 });
  panel(p, 12, 12, 40, 40, ramp, { base: 3.2, lit: -1.4, dark: -1.2, rim: 2, rim2: false });
  for (let k = 0; k < 3; k++) for (let i = 0; i < 14 - k * 3; i++) { p.set(16 + i + k * 6, 30 - i - k * 2, ramp[5]); p.set(17 + i + k * 6, 30 - i - k * 2, ramp[4]); }
  for (const [x, y] of [[44, 18], [20, 46]]) { p.set(x, y, [255, 255, 255]); p.set(x + 1, y, ramp[5]); p.set(x - 1, y, ramp[5]); p.set(x, y + 1, ramp[5]); p.set(x, y - 1, ramp[5]); }
}

function diamondBlock(p) {
  const ramp = R('#09485a', '#0f7088', '#1c9fb8', '#3fc8dc', '#86e6f1', '#dcfbff');
  fillc(p, ramp[1]);
  for (let gy = 0; gy < 2; gy++) for (let gx = 0; gx < 2; gx++) {
    const cx = gx * 32 + 16, cy = gy * 32 + 16;
    for (let y = -15; y <= 15; y++) for (let x = -15; x <= 15; x++) {
      const m = Math.abs(x + 0.5) + Math.abs(y + 0.5);
      if (m > 14.5) continue;
      let i = x < 0 && y < 0 ? 4.4 : x >= 0 && y < 0 ? 3.4 : x < 0 ? 2.6 : 1.7;
      if (m > 12.5) i = (x + y < 0) ? 5 : 0.6;
      else if (m < 5) i += 0.8;
      p.set(cx + x, cy + y, rc(ramp, i, cx + x, cy + y, 0.5));
    }
    p.set(cx - 6, cy - 4, [255, 255, 255]); p.set(cx - 5, cy - 5, [255, 255, 255]); p.set(cx - 4, cy - 6, ramp[5]);
  }
  for (let i = 0; i < N; i++) { p.mul(i, 0, 1.15); p.mul(0, i, 1.15); p.mul(i, 63, 0.7); p.mul(63, i, 0.7); }
}

function iceTile(p) {
  const ramp = R('#4c8cc2', '#6aa7d8', '#8fc4ea', '#b3daf6', '#d6edfc', '#f3faff'), t = fbm(p.seed, 32, 3);
  panel(p, 0, 0, 64, 64, ramp, { base: 3, lit: 1.8, dark: 1.6, rim: 2, tone: t, amp: 0.9, dith: 0.9 });
  const cr = [[6, 50, 30, 30, 44, 4], [30, 30, 58, 22], [30, 30, 36, 60], [14, 8, 30, 30]];
  for (const c of cr) for (let k = 0; k + 3 < c.length; k += 2) { line(p, c[k], c[k + 1], c[k + 2], c[k + 3], ramp[5]); line(p, c[k] + 1, c[k + 1] + 1, c[k + 2] + 1, c[k + 3] + 1, ramp[1]); }
  for (let k = 0; k < 14; k++) { const x = 4 + Math.floor(h2(k, 1, p.seed) * 56), y = 4 + Math.floor(h2(k, 2, p.seed) * 56); p.set(x, y, ramp[5]); p.set(x + 1, y + 1, ramp[2]); }
}

function sandstoneSide(p) {
  const ramp = R('#9a713d', '#b58c50', '#cba462', '#ddbb79', '#ebd194', '#f6e5b5'), t = fbm(p.seed, 16, 3);
  const bands = [0, 10, 24, 38, 52];
  p.each((x, y) => {
    let band = 0; for (let k = 0; k < bands.length; k++) if (y >= bands[k]) band = k;
    let i = 2.8 + [0.6, 0, -0.2, 0.15, -0.35][band] + (t(x, y) - 0.5) * 0.7;
    if (bands.includes(y) && y > 0) i = 1; else if (bands.includes(y - 1) && y > 1) i = 4.4;
    if (y >= 56 && (x % 8 === 3 || x % 8 === 4)) i -= 1.3;
    p.set(x, y, rc(ramp, i, x, y, 0.9));
  });
}

function moonstone(p) {
  const ramp = R('#8a7e56', '#ada072', '#ccbf90', '#e2d7aa', '#f0e8c5', '#fdf8e2');
  panel(p, 0, 0, 64, 64, ramp, { base: 3, lit: 1.5, dark: 1.5, rim: 2, tone: fbm(p.seed, 16, 3), amp: 0.5 });
  for (let k = 0; k < 7; k++) {
    const cx = 6 + h2(k, 1, p.seed) * 52, cy = 6 + h2(k, 2, p.seed) * 52, rr = 2.5 + h2(k, 3, p.seed) * 5.5;
    for (let y = Math.floor(cy - rr - 1); y <= cy + rr + 1; y++) for (let x = Math.floor(cx - rr - 1); x <= cx + rr + 1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      if (d < rr - 1) p.set(x, y, rc(ramp, 2 + (dx + dy) / (rr * 2), x, y, 0.5));
      else if (d < rr + 0.5) p.set(x, y, ramp[dx + dy < 0 ? 1 : 5]);
    }
  }
}

function voidstone(p) {
  const ramp = R('#0c0716', '#150e26', '#201638', '#2b1f4c', '#392a63'), g = R('#5b28b0', '#9150f0', '#c78cff', '#f2ddff'), t = fbm(p.seed, 12, 3);
  p.each((x, y) => p.set(x, y, rc(ramp, 2 + (t(x, y) - 0.5) * 3, x, y, 1)));
  for (let k = 0; k < 5; k++) {
    let x = h2(k, 1, p.seed) * 64, y = h2(k, 2, p.seed) * 64, a = h2(k, 3, p.seed) * 6.28;
    for (let s = 0; s < 22; s++) {
      a += (h2(s, k, p.seed) - 0.5) * 1.3; x += Math.cos(a) * 1.3; y += Math.sin(a) * 1.3;
      const X = Math.round(x), Y = Math.round(y);
      p.set(X + 1, Y, mixc(p.get(X + 1, Y), g[0], 0.6)); p.set(X, Y + 1, mixc(p.get(X, Y + 1), g[0], 0.6));
      p.set(X, Y, g[s % 7 === 3 ? 3 : 2]);
    }
  }
  for (let k = 0; k < 10; k++) p.set(Math.floor(h2(k, 9, p.seed) * 64), Math.floor(h2(k, 8, p.seed) * 64), g[3]);
  for (let i = 0; i < N; i++) { p.mul(i, 0, 1.4); p.mul(0, i, 1.4); p.mul(i, 63, 0.7); p.mul(63, i, 0.7); }
}

function prism(p) {
  p.each((x, y) => p.set(x, y, mixc(hex('#c8f4ff'), hex('#eefcff'), 0.5 - y / 128), 46));
  const hue = (t) => [127 + 127 * Math.cos(6.28 * t), 127 + 127 * Math.cos(6.28 * (t + 0.33)), 127 + 127 * Math.cos(6.28 * (t + 0.67))].map((v) => 150 + v * 0.4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = ((x + y) % 32 + 32) % 32, b = ((x - y) % 32 + 32) % 32;
    if (a === 0 || b === 0) p.set(x, y, hue((x + y) / 128), 150);
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
    p.set(i, k, hue(i / 64), 235 - k * 40); p.set(k, i, hue(i / 64 + 0.5), 235 - k * 40);
    p.set(i, 63 - k, hue(i / 64 + 0.25).map((v) => v * 0.75), 235 - k * 40); p.set(63 - k, i, hue(i / 64 + 0.75).map((v) => v * 0.75), 235 - k * 40);
  }
  for (let k = 0; k < 16; k++) { p.set(10 + k, 30 - k, [255, 255, 255], 190); p.set(11 + k, 30 - k, [255, 255, 255], 110); }
}
function lobbyGlass(p) {
  p.each((x, y) => p.set(x, y, hex('#e6f8ff'), 24));
  for (let i = 0; i < N; i++) { p.set(i, 0, [255, 255, 255], 210); p.set(0, i, [255, 255, 255], 210); p.set(i, 1, [240, 250, 255], 120); p.set(1, i, [240, 250, 255], 120); p.set(i, 63, hex('#bfdcea'), 210); p.set(63, i, hex('#bfdcea'), 210); }
  for (let k = 0; k < 12; k++) { p.set(8 + k, 24 - k, [255, 255, 255], 120); p.set(10 + k, 24 - k, [255, 255, 255], 60); }
}

function ladderTile(p) {
  const rope = PAL.rope, wd = PAL.wood;
  for (const x0 of [6, 52]) for (let y = 0; y < N; y++) for (let k = 0; k < 6; k++) {
    const s = ((y + k * 2) % 6 + 6) % 6;
    p.set(x0 + k, y, rc(rope, (k === 0 ? 4 : k === 5 ? 1 : 3) + (s < 2 ? -1 : 0), x0 + k, y, 0.4));
  }
  for (const y0 of [5, 21, 37, 53]) {
    grainH(p, 9, y0, 46, 6, wd, { base: 3, seed: p.seed + y0 });
    for (let x = 9; x < 55; x++) { p.set(x, y0, wd[5]); p.set(x, y0 + 5, wd[0]); }
    for (const x0 of [5, 51]) for (let k = 0; k < 8; k++) { p.set(x0 + k, y0 + 1 + (k % 2), rope[5]); p.set(x0 + k, y0 + 3 + (k % 2), rope[2]); }
  }
}

function forgeTop(p) {
  const iron = R('#191c23', '#252931', '#323843', '#424958', '#576072', '#788396'), em = R('#4e1206', '#9a2c0a', '#e05a16', '#ff9a34', '#ffd76e', '#fff5c6');
  panel(p, 0, 0, 64, 64, iron, { base: 2.4, lit: 1.8, dark: 1.6, rim: 2, tone: fbm(p.seed, 16, 2), amp: 0.4 });
  for (let y = 10; y < 54; y++) for (let x = 10; x < 54; x++) {
    const hx = (x - 10) % 8, hy = (y - 10) % 8;
    if (hx < 2 || hy < 2) { p.set(x, y, iron[hx === 0 || hy === 0 ? 0 : 4]); continue; }
    const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32);
    p.set(x, y, rc(em, 5.4 - d / 5 - (hy === 2 ? 0.8 : 0), x, y, 0.7));
  }
  for (const [x, y] of [[3, 3], [58, 3], [3, 58], [58, 58]]) rivet(p, x, y, iron);
}
function forgeSide(p) {
  const iron = R('#191c23', '#252931', '#323843', '#424958', '#576072', '#788396'), em = R('#4e1206', '#9a2c0a', '#e05a16', '#ff9a34', '#ffd76e', '#fff5c6');
  panel(p, 0, 0, 64, 64, iron, { base: 2.4, lit: 1.8, dark: 1.6, rim: 2, tone: fbm(p.seed, 16, 2), amp: 0.4 });
  for (const x of [20, 42]) for (let y = 2; y < 62; y++) { p.set(x, y, iron[0]); p.set(x + 1, y, iron[4]); }
  for (let y = 26; y < 38; y++) for (let x = 4; x < 60; x++) {
    const edge = y === 26 ? iron[0] : y === 37 ? iron[5] : null;
    p.set(x, y, edge ?? rc(em, 5 - Math.abs(y + 0.5 - 32) / 1.6 - Math.abs(x + 0.5 - 32) / 30, x, y, 0.7));
  }
  for (const [x, y] of [[5, 5], [56, 5], [5, 56], [56, 56], [5, 16], [56, 16], [5, 45], [56, 45]]) rivet(p, x, y, iron);
}

function genPlate(p, gem) {
  const base = R('#1e222b', '#2a2f3a', '#383e4c', '#4a5263', '#606a7e', '#8691a6');
  panel(p, 0, 0, 64, 64, base, { base: 2.4, lit: 1.8, dark: 1.6, rim: 2, tone: fbm(p.seed, 16, 2), amp: 0.3 });
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, m = Math.abs(dx) + Math.abs(dy);
    if (m < 26 && m > 20) p.set(x, y, rc(gem, (dx + dy < 0 ? 3.6 : 1.8) + (m > 24.5 || m < 21 ? -1 : 0), x, y, 0.4));
    else if (m < 13) p.set(x, y, rc(gem, (dx < 0 ? 4 : 3) - (dy > 0 ? 1 : 0) + (m < 4 ? 1 : 0), x, y, 0.4));
    else if (m < 14.5) p.set(x, y, gem[0]);
  });
  for (const [x, y] of [[5, 5], [56, 5], [5, 56], [56, 56]]) rivet(p, x, y, base);
}

function bedrock(p) {
  const ramp = R('#0f0f13', '#1b1b21', '#28282f', '#37373f', '#4a4a55', '#61616f'), v = voronoi(p.seed, 34);
  p.each((x, y) => {
    const q = v(x, y), e = q.d2 - q.d1;
    let i = 1.5 + q.id * 2.6 - ((x - q.cx) + (y - q.cy)) / 14;
    if (e < 1.3) i = 0;
    else if (e < 2.4 && (x - q.cx) + (y - q.cy) < 0) i += 1;
    p.set(x, y, rc(ramp, i, x, y, 0.8));
  });
}
function obsidian(p) {
  const ramp = R('#060409', '#0e0a1a', '#18112c', '#241a42', '#36275f', '#5f4aa4'), v = voronoi(p.seed, 16);
  p.each((x, y) => {
    const q = v(x, y), e = q.d2 - q.d1;
    const l = ((q.cx - x) + (q.cy - y)) / 12;
    let i = 1.6 + l + q.id * 0.8;
    if (e < 1.2) i = (x - q.cx) + (y - q.cy) > 0 ? 0 : 4.6;
    p.set(x, y, rc(ramp, i, x, y, 0.6));
  });
  for (let k = 0; k < 10; k++) { const x = Math.floor(h2(k, 1, p.seed) * 64), y = Math.floor(h2(k, 2, p.seed) * 64); p.set(x, y, ramp[5]); p.set(x + 1, y, hex('#a68cff')); }
}

function cactusSide(p) {
  const g = R('#173f1b', '#215625', '#2c7030', '#3a8c3c', '#52a84e', '#76c46a'), prof = [0.5, 1.2, 2.2, 3.3, 4.3, 4.6, 4.2, 3.7, 3.3, 3, 2.8, 2.6, 2.3, 2, 1.6, 1];
  const t = vnoise(p.seed, 4, 8);
  p.each((x, y) => p.set(x, y, rc(g, prof[x % 16] + (t(x, y) - 0.5) * 0.5, x, y, 0.6)));
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
    const x = r * 16 + 5, y = k * 16 + (r % 2 ? 4 : 12);
    p.set(x, y, hex('#f8f0d0')); p.set(x - 1, y - 1, hex('#e0d6b0')); p.set(x + 1, y - 1, hex('#e0d6b0')); p.set(x, y + 1, g[1]);
  }
}
function cactusTop(p) {
  const g = R('#173f1b', '#215625', '#2c7030', '#3a8c3c', '#52a84e', '#76c46a');
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy);
    let i = 2.6 + Math.cos(a * 8) * 1.2 * Math.min(1, d / 20) - (dx + dy) / 70;
    if (Math.min(x, y, 63 - x, 63 - y) < 2) i = x < 2 || y < 2 ? 4.5 : 0.8;
    p.set(x, y, rc(g, i, x, y, 0.6));
  });
  const pk = R('#a8285a', '#e04a86', '#ff8ab8', '#ffd0e4');
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { const d = Math.hypot(x, y); if (d < 5) p.set(32 + x, 32 + y, pk[d < 1.5 ? 3 : (x + y < 0 ? 2 : 1)]); }
}

function pumpkinSide(p) {
  const o = R('#6a2c05', '#97420a', '#c35c12', '#e57e1e', '#f8a13a', '#ffc76c');
  p.each((x, y) => {
    const k = (x % 16 + 0.5) / 16;
    let i = 1 + Math.sin(k * Math.PI) * 3.2 - (k - 0.5) * 1.4 - (y < 4 ? (4 - y) * 0.35 : 0) - (y > 58 ? (y - 58) * 0.3 : 0);
    if (x % 16 === 0) i = 0.4;
    p.set(x, y, rc(o, i + (h2(x >> 1, y >> 2, p.seed) - 0.5) * 0.3, x, y, 0.6));
  });
}
function pumpkinTop(p) {
  const o = R('#6a2c05', '#97420a', '#c35c12', '#e57e1e', '#f8a13a', '#ffc76c'), st = R('#2f3a14', '#4a5a1e', '#6a7e2a', '#8ea23c');
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy);
    const k = ((a / (Math.PI * 2) * 8) % 1 + 1) % 1;
    let i = 1 + Math.sin(k * Math.PI) * 3 - Math.max(0, d - 26) * 0.2 - (dx + dy) / 90;
    p.set(x, y, rc(o, i, x, y, 0.6));
  });
  panel(p, 27, 27, 10, 10, st, { base: 2, lit: 1.4, dark: 1.4, rim: 1 });
}

function melonSide(p) {
  const g = R('#173f10', '#245a18', '#347a22', '#4c9a30', '#6db846', '#97d468');
  p.each((x, y) => {
    const s = ((x + Math.round(Math.sin(y * 0.3) * 2.5)) % 16 + 16) % 16;
    let i = s < 5 ? 1.2 + (s === 0 || s === 4 ? -0.5 : 0) : 3.5 - Math.abs(s - 10.5) / 6;
    if ((x * 7 + y * 13) % 29 === 0 && s >= 5) i = 5;
    p.set(x, y, rc(g, i, x, y, 0.6));
  });
  for (let i = 0; i < N; i++) { p.mul(i, 0, 1.15); p.mul(0, i, 1.1); p.mul(i, 63, 0.75); p.mul(63, i, 0.8); }
}
function melonTop(p) {
  const g = R('#173f10', '#245a18', '#347a22', '#4c9a30', '#6db846', '#97d468');
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy);
    const s = ((a / (Math.PI * 2) * 12) % 1 + 1) % 1;
    let i = (s < 0.3 ? 1.2 : 3.4) - (dx + dy) / 80 - Math.max(0, d - 26) * 0.12;
    if (d < 4) i = d < 2 ? 0.5 : 2;
    p.set(x, y, rc(g, i, x, y, 0.6));
  });
}

function haySide(p) {
  const s = R('#74500f', '#a1711b', '#c8942a', '#e2b541', '#f2cf62', '#fdeba0'), cord = R('#4a140e', '#76231a', '#a13a24', '#c95a34');
  p.each((x, y) => p.set(x, y, rc(s, 2.6 + (h2(x, y >> 3, p.seed) - 0.5) * 1.2, x, y, 0.5)));
  for (let k = 0; k < 260; k++) {
    const x = Math.floor(h2(k, 1, p.seed) * 64), y = Math.floor(h2(k, 2, p.seed) * 64), len = 5 + Math.floor(h2(k, 3, p.seed) * 9), lean = h2(k, 4, p.seed) < 0.5 ? 0 : 1;
    const i = 1 + Math.floor(h2(k, 5, p.seed) * 5);
    for (let j = 0; j < len; j++) p.set(x + (lean && j % 4 === 3 ? 1 : 0) + Math.floor(j / 4) * lean, y + j, s[Math.min(5, i + (j === 0 ? 1 : 0))]);
  }
  for (const y0 of [11, 47]) for (let x = 0; x < N; x++) for (let k = 0; k < 5; k++) p.set(x, y0 + k, rc(cord, [3, 2.6, 2, 1.2, 0][k] + (((x + k) % 4) < 1 ? -0.8 : 0), x, y0 + k, 0.4));
}
function hayTop(p) {
  const s = R('#74500f', '#a1711b', '#c8942a', '#e2b541', '#f2cf62', '#fdeba0');
  p.each((x, y) => p.set(x, y, rc(s, 2 + (h2(x >> 1, y >> 1, p.seed) - 0.5) * 1.6, x, y, 0.6)));
  for (let k = 0; k < 220; k++) {
    const x = h2(k, 1, p.seed) * 64, y = h2(k, 2, p.seed) * 64, a = h2(k, 3, p.seed) * 6.28, len = 3 + h2(k, 4, p.seed) * 5;
    line(p, x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, s[2 + Math.floor(h2(k, 5) * 4)]);
    p.set(Math.round(x), Math.round(y), s[5]);
  }
  for (let i = 0; i < N; i++) { p.mul(i, 0, 1.1); p.mul(0, i, 1.1); p.mul(i, 63, 0.75); p.mul(63, i, 0.75); }
}

function bookshelf(p) {
  const wd = PAL.plank;
  books(p, 31);
  // Dark back panel where a book is missing or short.
  for (const [y0] of [[5], [36]]) for (let x = 4; x < 60; x++) for (let y = y0; y < y0 + 4; y++) if (h2(x >> 2, y0, 3) < 0.55) p.set(x, y, hex('#2a170c'));
  const board = (y, h) => { grainH(p, 0, y, 64, h, wd, { base: 3, seed: p.seed + y }); for (let x = 0; x < N; x++) { p.set(x, y, wd[5]); p.set(x, y + h - 1, wd[0]); } };
  board(0, 5); board(29, 7); board(59, 5);
  for (const x0 of [0, 60]) for (let y = 0; y < N; y++) for (let k = 0; k < 4; k++) p.set(x0 + k, y, wd[[4, 3, 2, 1][k]]);
}

function craftTop(p) {
  const wd = PAL.plank, fr = R('#3b2212', '#57331a', '#734522', '#8f5a2d');
  tableTop(p, wd);
  for (let i = 0; i < N; i++) for (let k = 0; k < 5; k++) { const c = fr[k === 0 ? 3 : k === 4 ? 0 : 2]; p.set(i, k, c); p.set(k, i, c); p.set(i, 63 - k, fr[k === 0 ? 0 : 1]); p.set(63 - k, i, fr[k === 0 ? 0 : 1]); }
  // Square ruler, hammer and a pencil laid on the bench.
  const steel = PAL.iron;
  rect(p, 10, 10, 28, 4, steel[4]); rect(p, 10, 10, 4, 26, steel[4]);
  for (let k = 14; k < 38; k += 4) p.set(k, 12, steel[1]); for (let k = 14; k < 36; k += 4) p.set(12, k, steel[1]);
  for (let k = 0; k < 18; k++) { p.set(30 + k, 50 - k, hex('#8a5a2a')); p.set(31 + k, 50 - k, hex('#5a3a1a')); }
  rect(p, 44, 26, 10, 7, steel[3]); rect(p, 44, 26, 10, 2, steel[5]); rect(p, 44, 31, 10, 2, steel[1]);
  line(p, 20, 50, 34, 44, hex('#f2c230')); line(p, 20, 51, 34, 45, hex('#c08a18')); p.set(19, 51, hex('#2a2a2a'));
}
function craftSide(p) {
  const wd = PAL.plank, steel = PAL.iron;
  for (let b = 0; b < 4; b++) grainH(p, 0, b * 16, 64, 16, wd, { base: 2.6, seed: p.seed + b });
  for (let b = 1; b < 4; b++) for (let x = 0; x < N; x++) { p.set(x, b * 16 - 1, wd[0]); p.set(x, b * 16, wd[4]); }
  // Drawer
  panel(p, 10, 40, 44, 18, wd, { base: 3.2, lit: 1.4, dark: 2, rim: 1 });
  rect(p, 27, 47, 10, 3, steel[4]); rect(p, 27, 50, 10, 1, steel[1]);
  // Hanging saw and wrench
  for (let y = 8; y < 32; y++) for (let x = 8; x < 20; x++) if (x - 8 < (y - 8) * 0.5 + 3) p.set(x, y, steel[(x - 8) < 2 ? 5 : 3]);
  for (let y = 8; y < 32; y += 2) p.set(8 + Math.floor((y - 8) * 0.5) + 3, y, steel[1]);
  rect(p, 6, 4, 6, 6, hex('#9a3a22')); p.set(6, 4, hex('#d0603a'));
  rect(p, 40, 8, 4, 22, steel[3]); rect(p, 37, 6, 10, 5, steel[3]); rect(p, 40, 6, 4, 3, wd[0]); p.set(40, 8, steel[5]); rect(p, 43, 8, 1, 22, steel[1]);
}

function furnaceSide(p) {
  const st = R('#4b4744', '#625d58', '#7a746d', '#938c84', '#aaa39a', '#c4bdb3'), em = R('#4e1206', '#9a2c0a', '#e05a16', '#ff9a34', '#ffd76e', '#fff5c6');
  const rows = [0, 1, 2, 3].map((r) => ({ h: 16, ws: [21, 22, 21], off: r % 2 ? 10 : 0 }));
  brickRows(p, rows, st, hex('#2e2b29'), { mw: 2, base: 2.6, vary: 0.6, lit: 1.2, dark: 1.2, tone: fbm(p.seed, 16, 2), amp: 0.5 });
  for (let y = 26; y < 58; y++) for (let x = 14; x < 50; x++) {
    const ay = y - 36, inside = y >= 36 ? Math.abs(x + 0.5 - 32) < 16 : Math.hypot(x + 0.5 - 32, ay * 1.6) < 16;
    const inner = y >= 36 ? Math.abs(x + 0.5 - 32) < 13 && y < 55 : Math.hypot(x + 0.5 - 32, ay * 1.6) < 13;
    if (!inside) continue;
    if (!inner) { p.set(x, y, PAL.iron[(x + y) % 3 === 0 ? 4 : 2]); continue; }
    p.set(x, y, rc(em, 1 + (y - 30) / 6 - Math.abs(x + 0.5 - 32) / 10, x, y, 0.8));
  }
}

function oneBlock(p) {
  const v = R('#2a0f52', '#431a7e', '#6127ad', '#8640d6', '#ad6ef0', '#dcb5ff'), g = PAL.gold;
  p.each((x, y) => { const d = Math.max(Math.abs(x + 0.5 - 32), Math.abs(y + 0.5 - 32)); const a = Math.atan2(y - 32, x - 32); p.set(x, y, rc(v, 4.4 - d / 8 + (Math.cos(a * 8) > 0.6 ? 0.5 : 0), x, y, 0.8)); });
  const fr = (x, y, w, h) => panel(p, x, y, w, h, g, { base: 3, lit: 1.6, dark: 1.8, rim: 1, rim2: false });
  fr(0, 0, 64, 4); fr(0, 60, 64, 4); fr(0, 0, 4, 64); fr(60, 0, 4, 64);
  // "1" glyph with a dark outline.
  const glyph = (x, y) => (x >= 28 && x < 36 && y >= 16 && y < 48) || (x >= 22 && x < 28 && y >= 18 && y < 24) || (x >= 22 && x < 42 && y >= 44 && y < 50);
  p.each((x, y) => {
    if (glyph(x, y)) p.set(x, y, rc(g, x < 30 || y < 18 ? 5 : y > 46 ? 2.5 : 3.6, x, y, 0.4));
    else if (glyph(x - 1, y) || glyph(x + 1, y) || glyph(x, y - 1) || glyph(x, y + 1) || glyph(x - 2, y - 2)) p.set(x, y, hex('#1c0838'));
  });
  for (const [x, y] of [[12, 12], [50, 14], [14, 50], [51, 50]]) { p.set(x, y, [255, 255, 255]); p.set(x + 1, y, v[5]); p.set(x - 1, y, v[5]); p.set(x, y + 1, v[5]); p.set(x, y - 1, v[5]); }
}

function padBorder(p, ramp) { panel(p, 0, 0, 64, 64, ramp, { base: 2.8, lit: 1.8, dark: 1.8, rim: 3, rim2: true }); }
function checkpointTop(p) {
  const c = R('#0b566d', '#14809b', '#22aac6', '#4ad0e6', '#96ecf8', '#e6fdff');
  padBorder(p, c);
  p.each((x, y) => { if (x > 3 && y > 3 && x < 60 && y < 60 && ((x >> 3) + (y >> 3)) % 2) p.set(x, y, rc(c, 2.4, x, y)); });
  rect(p, 22, 14, 4, 38, hex('#ffffff')); rect(p, 25, 14, 1, 38, c[1]);
  for (let y = 14; y < 32; y++) for (let x = 26; x < 48; x++) if (x - 26 < (y < 23 ? (y - 14) * 2.4 : (31 - y) * 2.4)) p.set(x, y, y < 16 ? c[5] : hex('#ff5a6a'));
}
function finishTop(p) {
  p.each((x, y) => {
    const dark = ((x >> 3) + (y >> 3)) % 2;
    const lx = x % 8, ly = y % 8;
    let c = dark ? R('#121218', '#1e1e28', '#2c2c3a')[lx === 0 || ly === 0 ? 2 : 1] : R('#c6cad6', '#e6e9f0', '#ffffff')[lx === 7 || ly === 7 ? 0 : lx === 0 || ly === 0 ? 2 : 1];
    p.set(x, y, c);
  });
  for (let i = 0; i < N; i++) { p.mul(i, 0, 1.2); p.mul(0, i, 1.2); p.mul(i, 63, 0.7); p.mul(63, i, 0.7); }
}
function startTop(p) {
  const g = R('#1f6a12', '#2e8c1a', '#43ad26', '#63cc38', '#96e66a', '#d8ffc4');
  padBorder(p, g);
  const arrow = (x, y) => (y >= 10 && y < 34 && Math.abs(x + 0.5 - 32) < (y - 10) * 0.95 + 1) || (y >= 34 && y < 54 && Math.abs(x + 0.5 - 32) < 7);
  p.each((x, y) => { if (arrow(x, y)) p.set(x, y, x < 32 ? hex('#ffffff') : hex('#e2f2dc')); else if (arrow(x - 1, y - 1) || arrow(x, y - 2)) p.set(x, y, g[0]); });
}
function jumppadTop(p) {
  const g = R('#2a7210', '#409a18', '#5cbf24', '#82dc3e', '#b0f078', '#e8ffd0');
  p.each((x, y) => { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); p.set(x, y, rc(g, 3.4 - (Math.abs((d % 9) - 4.5) < 1.2 ? 1.6 : 0) - d / 60, x, y, 0.6)); });
  for (let i = 0; i < N; i++) for (let k = 0; k < 5; k++) {
    const hz = ((i + k) >> 2) % 2 ? hex('#ffd23f') : hex('#24262c');
    p.set(i, k, hz); p.set(k, i, hz); p.set(i, 63 - k, hz); p.set(63 - k, i, hz);
  }
  for (const cy of [22, 34]) for (let y = 0; y < 8; y++) for (let x = -12; x <= 12; x++) if (Math.abs(Math.abs(x) - (7 - y) * 1.5) < 2.2) p.set(32 + x, cy + y, y < 2 ? hex('#ffffff') : hex('#f0fff0'));
}
function jumppadSide(p) {
  const g = R('#2a7210', '#409a18', '#5cbf24', '#82dc3e', '#b0f078', '#e8ffd0'), m = PAL.iron;
  panel(p, 0, 0, 64, 64, m, { base: 2.2, lit: 1.6, dark: 1.4, rim: 2 });
  for (let y = 0; y < 10; y++) for (let x = 0; x < N; x++) p.set(x, y, rc(g, y < 2 ? 5 : y > 7 ? 1 : 3.2, x, y, 0.4));
  for (let y = 16; y < 58; y++) { const t = (y - 16) % 8, w = Math.abs(t - 4); for (let x = 18; x < 46; x++) if (Math.abs(x + 0.5 - 32 - (t < 4 ? 1 : -1) * (12 - w * 3)) < 2) p.set(x, y, m[t < 4 ? 5 : 3]); }
}

// Trampoline: a teal spring mat ringed with a padded pink-and-yellow rim;
// the sides show the coil springs under the rim on a violet frame.
function trampolineTop(p) {
  const mat = R('#0c4a52', '#126a74', '#1a8f98', '#2bb8bc', '#62dcd6', '#c8fff4');
  p.each((x, y) => {
    const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32);
    const ring = Math.abs((d % 8) - 4) < 0.9;
    p.set(x, y, rc(mat, 3.1 - d / 34 + (ring ? 1.2 : 0) + ((x ^ y) & 1 ? 0.15 : 0), x, y, 0.5));
  });
  // A bright target in the middle.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); if (d < 5) p.set(x, y, hex(d < 3 ? '#fff6b0' : '#ff5ab4')); }
  // Padded rim: pink and yellow stripes with a dark seam inside.
  for (let i = 0; i < N; i++) for (let k = 0; k < 7; k++) {
    const c = k === 6 ? hex('#3a1450') : (((i + 2) >> 3) % 2 ? hex(k < 2 ? '#ffe680' : '#ffd23f') : hex(k < 2 ? '#ff9ad2' : '#ff5ab4'));
    p.set(i, k, c); p.set(k, i, c); p.set(i, 63 - k, k === 6 ? c : c.map((v) => v * 0.86)); p.set(63 - k, i, k === 6 ? c : c.map((v) => v * 0.86));
  }
  // Spring hooks along the seam.
  for (let i = 10; i < 56; i += 9) for (const [x, y] of [[i, 8], [8, i], [i, 55], [55, i]]) { p.set(x, y, hex('#d8e4ec')); p.set(x + 1, y, hex('#9aa8b4')); }
}
function trampolineSide(p) {
  const fr = R('#241040', '#36185c', '#4a2478', '#5e3294', '#7a48b0', '#a070d0');
  panel(p, 0, 0, 64, 64, fr, { base: 2.2, lit: 1.4, dark: 1.2, rim: 2 });
  // Padded rim on top.
  for (let y = 0; y < 12; y++) for (let x = 0; x < N; x++) {
    const pink = ((x + 4) >> 3) % 2 === 0;
    const c = hex(pink ? (y < 3 ? '#ffb0dc' : y > 9 ? '#c83a8a' : '#ff5ab4') : (y < 3 ? '#fff0a0' : y > 9 ? '#d0a020' : '#ffd23f'));
    p.set(x, y, c);
  }
  // Coil springs between the rim and the frame.
  for (const cx of [12, 32, 52]) for (let y = 14; y < 46; y++) {
    const t = (y - 14) % 6, off = Math.round((t < 3 ? t : 6 - t) * 2.4 - 3.6);
    for (let w = -1; w <= 1; w++) p.set(cx + off + w, y, hex(w === -1 ? '#f0fbff' : w === 0 ? '#9fe8f0' : '#3aa8b8'));
  }
  // Bottom bar.
  for (let y = 48; y < N; y++) for (let x = 0; x < N; x++) p.set(x, y, rc(fr, y < 50 ? 4.5 : 1.6, x, y, 0.4));
}
function trampolineBottom(p) {
  const fr = R('#241040', '#36185c', '#4a2478', '#5e3294', '#7a48b0', '#a070d0');
  panel(p, 0, 0, 64, 64, fr, { base: 1.8, lit: 1.2, dark: 1.2, rim: 3 });
  for (let i = 4; i < 60; i++) for (let w = -1; w <= 1; w++) { p.set(i, i + w, fr[4]); p.set(63 - i, i + w, fr[4]); }
}

function cobbleGenSide(p) {
  cobble(p);
  const w = R('#1d4f9a', '#2f6fd0', '#4a92f0', '#8cc4ff', '#d8eeff'), l = R('#7a1a08', '#c8400e', '#f07a1a', '#ffb43a', '#ffe9a0');
  for (let y = 0; y < N; y++) for (let x = 0; x < 9; x++) p.set(x, y, rc(w, 2 + Math.sin((y + x * 2) * 0.4) * 1.2 - (x === 8 ? 1.5 : 0), x, y, 0.6));
  for (let y = 0; y < N; y++) for (let x = 55; x < 64; x++) p.set(x, y, rc(l, 2.2 + Math.sin((y - x * 2) * 0.35) * 1.4 - (x === 55 ? 1.5 : 0), x, y, 0.6));
}

function lampTile(p) {
  const g = PAL.glow, b = PAL.brass;
  p.each((x, y) => { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); p.set(x, y, rc(g, 5.4 - d / 7, x, y, 0.8)); });
  for (let i = 8; i < 56; i++) { p.mul(i, 32, 0.92); p.mul(32, i, 0.92); }
  const fr = (x, y, w, h) => panel(p, x, y, w, h, b, { base: 2.4, lit: 1.8, dark: 1.6, rim: 1, rim2: false });
  fr(0, 0, 64, 5); fr(0, 59, 64, 5); fr(0, 0, 5, 64); fr(59, 0, 5, 64);
  for (const [x, y] of [[1, 1], [60, 1], [1, 60], [60, 60]]) rivet(p, x, y, b);
}

function terracotta(p) {
  panel(p, 0, 0, 64, 64, PAL.clay, { base: 2.8, lit: 1.4, dark: 1.4, rim: 2, tone: fbm(p.seed, 20, 3), amp: 0.5, dith: 0.8 });
  for (let k = 0; k < 30; k++) p.set(Math.floor(h2(k, 1, p.seed) * 60) + 2, Math.floor(h2(k, 2, p.seed) * 60) + 2, PAL.clay[h2(k, 3) < 0.6 ? 1 : 5]);
}

function barrierTile(p) { p.d.fill(0); }

// ------------------------------------------------------------ plants (cutout)
const GR = R('#1f5418', '#2d7222', '#3f902c', '#56ac38', '#74c64a', '#9ee06a');
function blade(p, x0, h, lean, w0, ramp = GR) {
  for (let y = 0; y < h; y++) {
    const t = y / h, w = Math.max(1, Math.round(w0 * (1 - t))), x = x0 + lean * t * t * h;
    for (let k = 0; k < w; k++) p.set(Math.round(x) + k, 63 - y, ramp[k === 0 ? Math.min(5, 3 + Math.round(t * 2)) : k === w - 1 && w > 1 ? 1 : 2 + Math.round(t * 2)]);
  }
}
function tallgrass(p) {
  for (let k = 0; k < 13; k++) blade(p, 4 + Math.floor(h2(k, 1, p.seed) * 54), 22 + Math.floor(h2(k, 2, p.seed) * 32), (h2(k, 3, p.seed) - 0.5) * 0.7, 3 + Math.floor(h2(k, 4, p.seed) * 2));
  outlineCut(p, 0.55);
}
function fern(p) {
  for (const [bx, lean, h] of [[31, -0.55, 52], [32, 0.5, 48], [31, 0.05, 58]]) {
    for (let y = 0; y < h; y++) {
      const t = y / h, x = bx + lean * t * t * h;
      p.set(Math.round(x), 63 - y, GR[1]);
      if (y > 6 && y % 3 === 0) {
        const L = Math.round(Math.sin(t * Math.PI) * 10);
        for (let i = 1; i <= L; i++) { p.set(Math.round(x) - i, 63 - y - (i >> 2), GR[i < 3 ? 2 : 4]); p.set(Math.round(x) + i, 63 - y - (i >> 2), GR[i < 3 ? 2 : 3]); }
      }
    }
  }
  outlineCut(p, 0.55);
}
function flower(p, petals, center, shape) {
  for (let y = 30; y < 64; y++) { p.set(31, y, GR[3]); p.set(32, y, GR[1]); }
  for (let k = 0; k < 9; k++) { p.set(30 - k, 50 - (k >> 1), GR[4 - (k >> 2)]); p.set(33 + k, 56 - (k >> 1), GR[3 - (k >> 2)]); p.set(30 - k, 51 - (k >> 1), GR[1]); p.set(33 + k, 57 - (k >> 1), GR[1]); }
  for (let y = 6; y < 34; y++) for (let x = 16; x < 48; x++) {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 20, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const r = shape(a);
    if (d < 3.5) p.set(x, y, center[d < 1.6 ? 2 : (dx + dy < 0 ? 1 : 0)]);
    else if (d < r) p.set(x, y, petals[Math.max(0, Math.min(petals.length - 1, Math.round(3 - (dx + dy) / 10 - d / r)))]);
  }
  outlineCut(p, 0.5);
}
function flowerRed(p) { flower(p, R('#6e0f1a', '#a21e2a', '#d4323a', '#f2585a', '#ff9a90'), R('#a87010', '#f0b420', '#fff0a0'), (a) => 11 + Math.cos(a * 5) * 2.5); }
function flowerYellow(p) { flower(p, R('#8a5a06', '#c98e10', '#f2bf22', '#ffdc4e', '#fff0a0'), R('#7a2a06', '#c45a12', '#f08a2a'), (a) => 10 + Math.abs(Math.cos(a * 4)) * 4); }
function sapling(p) {
  const wd = PAL.oak;
  for (let y = 34; y < 64; y++) { p.set(31, y, wd[4]); p.set(32, y, wd[2]); p.set(33, y, wd[1]); }
  for (const [cx, cy, r] of [[32, 22, 13], [22, 30, 8], [42, 30, 8], [32, 12, 8]]) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy * 1.1);
    if (d < r && h2(x, y, p.seed) > 0.12) p.set(x, y, rc(PAL.leaf, 4 - (dx + dy) / r * 1.4 - d / r, x, y, 0.8));
  }
  outlineCut(p, 0.5);
}
function mushroomRed(p) {
  const cap = R('#5e0c10', '#8e1a1c', '#c02a26', '#e84a3a', '#ff8070'), stalk = R('#a8987a', '#d6c8a8', '#efe4cc', '#fdf8ea');
  for (let y = 34; y < 64; y++) for (let x = 26; x < 38; x++) p.set(x, y, stalk[x < 28 ? 3 : x > 35 ? 0 : 2]);
  for (let y = 12; y < 38; y++) for (let x = 8; x < 56; x++) {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 37;
    if (dy > 0 || Math.hypot(dx / 23, dy / 24) > 1) continue;
    p.set(x, y, cap[Math.max(0, Math.min(4, Math.round(3.2 - (dx * 0.7 + dy) / 14 - (dy > -3 ? 1.5 : 0))))]);
  }
  for (const [x, y, r] of [[20, 26, 3], [33, 18, 3.5], [44, 27, 2.5], [28, 31, 2]]) for (let yy = -4; yy <= 4; yy++) for (let xx = -4; xx <= 4; xx++) if (Math.hypot(xx, yy) < r) p.set(x + xx, y + yy, xx + yy < 0 ? hex('#ffffff') : hex('#e8e0e4'));
  outlineCut(p, 0.5);
}
function deadBush(p) {
  const b = R('#3e2412', '#5e3a1c', '#7e5228', '#9e6c38');
  const twig = (x, y, a, len, d) => {
    for (let s = 0; s < len; s++) {
      x += Math.cos(a); y += Math.sin(a);
      p.set(Math.round(x), Math.round(y), b[2 + (s % 3 === 0 ? 1 : 0)]); p.set(Math.round(x) + 1, Math.round(y), b[1]);
      if (d < 3 && s > 3 && s % 6 === 0) twig(x, y, a + (h2(s, d, Math.round(x)) < 0.5 ? -0.7 : 0.7), len * 0.55, d + 1);
    }
  };
  twig(31, 63, -Math.PI / 2 - 0.15, 40, 0); twig(32, 63, -Math.PI / 2 + 0.6, 26, 1); twig(30, 63, -Math.PI / 2 - 0.7, 24, 1);
  outlineCut(p, 0.6);
}

// Break stages at full resolution: fracture lines that branch from impact
// points, thicken and fill in as the stage climbs.
function crackStage(p, stage) {
  p.d.fill(0);
  const rr = rng(9001), dark = [18, 12, 18], light = [255, 255, 255];
  const amount = (stage + 1) / 10, lines = [];
  const grow = (x, y, ang, len, depth) => {
    const pts = [[x, y]];
    for (let i = 0; i < len; i++) {
      ang += (rr() - 0.5) * 0.8; x += Math.cos(ang) * 1.5; y += Math.sin(ang) * 1.5;
      pts.push([x, y]);
      if (depth < 3 && rr() < 0.12) grow(x, y, ang + (rr() < 0.5 ? 1 : -1) * (0.6 + rr() * 0.6), Math.floor(len * 0.55), depth + 1);
    }
    lines.push({ pts, depth });
  };
  [[32, 32], [16, 20], [46, 44]].forEach(([cx, cy], ci) => { for (let k = 0; k < 4; k++) grow(cx, cy, (k / 4) * Math.PI * 2 + ci + rr() * 0.6, 9 + Math.floor(rr() * 10), ci ? 1 : 0); });
  lines.sort((a, b) => a.depth - b.depth);
  const show = Math.ceil(lines.length * Math.min(1, amount * 1.15));
  for (let li = 0; li < show; li++) {
    const { pts, depth } = lines[li];
    const n = Math.ceil(pts.length * Math.min(1, 0.4 + amount));
    for (let i = 0; i < n; i++) {
      const X = Math.floor(pts[i][0]), Y = Math.floor(pts[i][1]);
      p.set(X, Y, dark, 235);
      if (stage >= 3 && depth < 2) p.set(X + 1, Y, dark, 215);
      if (stage >= 6 && depth === 0) { p.set(X, Y + 1, dark, 200); p.set(X + 1, Y + 1, dark, 190); }
      if (p.alpha(X - 1, Y - 1) === 0) p.set(X - 1, Y - 1, light, 80);
    }
  }
  if (stage >= 6) for (let k = 0; k < (stage - 5) * 40; k++) { const x = Math.floor(rr() * 64), y = Math.floor(rr() * 64); if (p.alpha(x, y) === 0) p.set(x, y, dark, 70 + (stage - 5) * 25); }
}

export const ART = {
  // new building blocks
  white_bricks: (p) => whiteBricks(p), lavender_bricks: lavenderBricks, stone_tiles: stoneTiles, dark_stone: darkStone,
  terracotta_bricks: terracottaBricks, green_planks: (p) => greenPlanks(p), hedge: hedgeTile,
  pillar_side: pillarSide, pillar_top: pillarTop, yellow_trim: yellowTrim, slab_top: slabTop, slab_side: slabSide,
  window: windowTile, pane, pane_edge: paneEdge, bars, bars_edge: barsEdge,
  wood_post: woodPost, wood_rail: (p) => woodRail(p), table_top: (p) => tableTop(p), rail_metal: railMetal, cobweb,
  books: (p) => books(p), book_top: bookTop, pot, pot_top: potTop,
  lantern_glow: lanternGlow, lantern_metal: lanternMetal, chain,
  crate_small_side: crateSmallSide, crate_small_top: crateSmallTop, barrel_side: barrelSide, barrel_top: barrelTop,
  rope_side: (p) => ropeSide(p), rope_dark: ropeDark, rope_top: ropeTop, carpet,
  cmd_side: cmdSide, cmd_top: cmdTop, chest_side: chestSide, chest_top: chestTop, latch,
  // repainted classics (were upscaled 32px)
  echest_side: echestSide, echest_top: echestTop, tnt_side: tntSide, tnt_top: tntTop,
  crate_side: crateSide, crate_top: crateTop, roof, lantern: lanternBlock,
  gold_block: goldBlock, diamond_block: diamondBlock, ice: iceTile, sandstone_side: sandstoneSide,
  moonstone, voidstone, prism, lobby_glass: lobbyGlass, ladder: ladderTile,
  forge_top: forgeTop, forge_side: forgeSide,
  goldgen_top: (p) => genPlate(p, R('#6a4206', '#b47812', '#ecb424', '#ffd84a', '#fff2a8', '#ffffff')),
  diagen_top: (p) => genPlate(p, R('#0a5868', '#1694ad', '#3cc8dc', '#86e8f2', '#d6fcff', '#ffffff')),
  bedrock, obsidian, cactus_side: cactusSide, cactus_top: cactusTop, pumpkin_side: pumpkinSide, pumpkin_top: pumpkinTop,
  melon_side: melonSide, melon_top: melonTop, hay_side: haySide, hay_top: hayTop, bookshelf,
  craft_top: craftTop, craft_side: craftSide, furnace_side: furnaceSide, oneblock: oneBlock,
  checkpoint_top: checkpointTop, finish_top: finishTop, start_top: startTop, jumppad_top: jumppadTop, jumppad_side: jumppadSide,
  trampoline_top: trampolineTop, trampoline_side: trampolineSide, trampoline_bottom: trampolineBottom,
  cobblegen_side: cobbleGenSide, lamp: lampTile, terracotta, barrier: barrierTile,
  tallgrass, fern, flower_red: flowerRed, flower_yellow: flowerYellow, sapling, mushroom_red: mushroomRed, dead_bush: deadBush,
};
for (let s = 0; s < 10; s++) ART[`crack_${s}`] = (p) => crackStage(p, s);
Object.assign(HD_PAINTERS, ART);

// ------------------------------------------------------------ survival content batch
const TEAM_HEX = ['#ff4b4b', '#3f7bff', '#4fd65a', '#ffd23f', '#3fe0e0', '#f2f2f2', '#ff7ad9', '#8a8f9c'];
const GLASS_HEX = ['#e8423f', '#f29a2e', '#7ad83a', '#4fb8f0', '#9a5ae8', '#4a4e5a'];
const rampOf = (h) => { const c = hex(h); return [0.45, 0.62, 0.8, 1, 1.14, 1.28].map((k) => c.map((v) => clamp(k > 1 ? v + (255 - v) * (k - 1) * 0.9 : v * k))); };
function clayBand(p, base) {
  const ramp = rampOf(base), t = fbm(p.seed, 20, 3);
  panel(p, 0, 0, 64, 64, ramp, { base: 2.8, lit: 1.0, dark: 1.0, rim: 1, tone: t, amp: 0.55, dith: 0.8 });
  for (let k = 0; k < 26; k++) p.set(2 + Math.floor(h2(k, 1, p.seed) * 60), 2 + Math.floor(h2(k, 2, p.seed) * 60), ramp[h2(k, 3, p.seed) < 0.5 ? 1 : 4]);
}
function vineTile(p) {
  for (let s = 0; s < 7; s++) {
    let x = 4 + s * 9 + Math.floor(h2(s, 1, p.seed) * 4);
    const len = 30 + Math.floor(h2(s, 2, p.seed) * 34);
    for (let y = 0; y < len; y++) {
      x += Math.round(Math.sin(y * 0.3 + s) * 0.6);
      p.set(x, y, GR[2]);
      if (y % 5 === s % 5) { p.set(x - 1, y, GR[4]); p.set(x - 2, y + 1, GR[3]); p.set(x + 1, y + 1, GR[4]); p.set(x + 2, y + 2, GR[3]); }
    }
  }
  outlineCut(p, 0.55);
}
function lilyTile(p) {
  const L = R('#1d5a1e', '#2b7a28', '#3c9a34', '#55b848', '#78d266');
  p.each((x, y) => {
    const dx = x + 0.5 - 32, dy = y + 0.5 - 32, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (d > 27 || (a > -0.35 && a < 0.1 && d > 4)) return;
    const vein = Math.abs(Math.sin(a * 7)) < 0.12 && d > 5;
    p.set(x, y, vein ? L[4] : rc(L, 2.6 - d / 30 + (dx + dy < 0 ? 0.6 : -0.3), x, y, 0.8));
  });
  outlineCut(p, 0.5);
}
function myceliumTop(p) {
  const n = fbm(p.seed, 12, 3), A = hex('#7a6a7e'), Bc = hex('#a495a2');
  p.each((x, y) => p.set(x, y, mixc(A, Bc, n(x, y)).map((c) => c * (0.9 + h2(x, y, p.seed) * 0.15))));
  for (let k = 0; k < 40; k++) p.set(Math.floor(h2(k, 5, p.seed) * 64), Math.floor(h2(k, 6, p.seed) * 64), hex('#d8cce0'));
  p.bevel(1.05, 0.86);
}
function myceliumSide(p) {
  dirt(p);
  const edge = fbm(p.seed + 9, 8, 2), A = hex('#8a7a8e');
  for (let x = 0; x < N; x++) { const h = 8 + Math.floor(edge(x, 0) * 8); for (let y = 0; y < h; y++) p.set(x, y, A.map((c) => c * (0.9 + h2(x, y, 3) * 0.2))); p.mul(x, h, 0.75); }
  p.bevel(1.04, 0.84);
}
function podzolTop(p) {
  const n = fbm(p.seed, 10, 3);
  p.each((x, y) => p.set(x, y, mixc(hex('#5a3e1e'), hex('#8a6430'), n(x, y))));
  for (let k = 0; k < 90; k++) { const x = Math.floor(h2(k, 1, p.seed) * 64), y = Math.floor(h2(k, 2, p.seed) * 64), a = h2(k, 3, p.seed) * 6.28; for (let i = 0; i < 5; i++) p.set(Math.round(x + Math.cos(a) * i), Math.round(y + Math.sin(a) * i), h2(k, 4) < 0.5 ? hex('#3e6a2a') : hex('#a8783a')); }
  p.bevel(1.04, 0.86);
}
function podzolSide(p) {
  dirt(p);
  for (let x = 0; x < N; x++) { const h = 6 + Math.floor(h2(x, 7, p.seed) * 5); for (let y = 0; y < h; y++) p.set(x, y, mixc(hex('#5a3e1e'), hex('#7a5a2a'), h2(x, y, 2))); }
  p.bevel(1.04, 0.84);
}
function capTile(p, base, spot) {
  const ramp = rampOf(base), t = fbm(p.seed, 16, 2);
  panel(p, 0, 0, 64, 64, ramp, { base: 2.8, lit: 1.2, dark: 1.2, rim: 2, tone: t, amp: 0.4 });
  if (spot) for (let k = 0; k < 7; k++) {
    const cx = 6 + h2(k, 1, p.seed) * 52, cy = 6 + h2(k, 2, p.seed) * 52, r = 3 + h2(k, 3, p.seed) * 4;
    for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) { const d = Math.hypot(x, y); if (d < r) p.set(Math.round(cx + x), Math.round(cy + y), d < r - 1.2 ? hex(spot) : hex('#d8d0c8')); }
  }
}
function stemTile(p) {
  const ramp = R('#9a9282', '#b8b0a0', '#d0c8b8', '#e2dccf', '#efeae0', '#fbf8f2'), v = vnoise(p.seed, 10, 2);
  p.each((x, y) => p.set(x, y, rc(ramp, 3 + (v(x, y) - 0.5) * 1.6 + (x % 9 === 0 ? -1 : 0), x, y, 0.7)));
}
function poreTile(p) {
  const ramp = R('#9a9282', '#b8b0a0', '#d0c8b8', '#e2dccf', '#efeae0');
  p.each((x, y) => { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); p.set(x, y, rc(ramp, d > 26 ? 1.2 : 3.2 + Math.sin(d * 0.9) * 0.5, x, y, 0.8)); });
}
function packedIce(p) {
  const ramp = R('#3a74b0', '#5690cc', '#78ade2', '#9cc8f0', '#c2e0fa', '#e8f6ff'), v = voronoi(p.seed, 16);
  p.each((x, y) => { const q = v(x, y); p.set(x, y, rc(ramp, q.d2 - q.d1 < 1.3 ? 4.6 : 1.8 + q.id * 2, x, y, 0.6)); });
  p.bevel(1.1, 0.82, 2);
}
function smoothStone(p, ramp = PAL.stone) {
  const t = fbm(p.seed, 28, 2);
  panel(p, 0, 0, 64, 64, ramp, { base: 3, lit: 1.4, dark: 1.6, rim: 2, tone: t, amp: 0.25, dith: 0.35 });
  for (let i = 3; i < 61; i++) { p.set(i, 31, ramp[2]); p.set(i, 32, ramp[4]); }
}
function polishedDark(p) {
  const ramp = PAL.graphite, t = fbm(p.seed, 24, 2);
  panel(p, 0, 0, 64, 64, ramp, { base: 3, lit: 1.6, dark: 1.6, rim: 3, tone: t, amp: 0.35, dith: 0.4 });
  for (let k = 0; k < 18; k++) p.set(5 + Math.floor(h2(k, 1, p.seed) * 54), 5 + Math.floor(h2(k, 2, p.seed) * 54), ramp[5]);
}
function smoothSandstone(p) {
  const ramp = R('#9a713d', '#b58c50', '#cba462', '#ddbb79', '#ebd194', '#f6e5b5'), t = fbm(p.seed, 20, 3);
  panel(p, 0, 0, 64, 64, ramp, { base: 3.2, lit: 1.2, dark: 1.6, rim: 2, tone: t, amp: 0.35, dith: 0.6 });
}
function mudBricks(p) {
  const ramp = R('#4a3626', '#5e4532', '#73563e', '#88684c', '#9c7b5c', '#b08f6e'), t = fbm(p.seed, 12, 2);
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((r) => ({ h: 8, ws: [16, 16, 16, 16], off: r % 2 ? 8 : 0 }));
  brickRows(p, rows, ramp, hex('#3a2c22'), { mw: 1, base: 2.8, vary: 0.6, lit: 1, dark: 1.2, tone: t, amp: 0.4 });
}
function darkBricks(p) {
  const ramp = R('#1c1a22', '#26232d', '#312d3a', '#3e3948', '#4d4758', '#5f586c'), t = fbm(p.seed, 14, 2);
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((r) => ({ h: 8, ws: [21, 22, 21], off: r % 2 ? 10 : 0 }));
  brickRows(p, rows, ramp, hex('#120f16'), { mw: 1, base: 2.6, vary: 0.7, lit: 1.3, dark: 1.2, tone: t, amp: 0.4,
    each: (x, y, w, h, ri, bi) => { if (h2(ri, bi, 3) < 0.3) chip(p, x + w - 3, y + 1, ramp, -1); } });
}
function blueTiles(p) {
  const ramp = R('#0e2a5a', '#173c7a', '#22519a', '#356bba', '#5a8ed6', '#9ac0f0'), W = R('#8a929e', '#b4bcc6', '#d8dee6', '#eef2f6', '#fafcfe', '#ffffff');
  fillc(p, hex('#e6e2d8'));
  for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
    const x0 = tx * 16, y0 = ty * 16, blue = (tx + ty) % 2 === 0;
    panel(p, x0 + 1, y0 + 1, 15, 15, blue ? ramp : W, { base: blue ? 2.6 : 3.4, lit: 1.4, dark: 1.2, rim: 1, dith: 0.3 });
    if (blue) for (let i = 4; i < 12; i++) { p.set(x0 + i, y0 + i, ramp[5]); p.set(x0 + 15 - i, y0 + i, ramp[5]); }
  }
}
function stainedGlass(p, h) {
  const c = hex(h);
  p.each((x, y) => p.set(x, y, mixc(c, [255, 255, 255], 0.18), 120));
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
    const lt = mixc(c, [255, 255, 255], 0.55), dk = c.map((v) => v * 0.55);
    p.set(i, k, lt, 235); p.set(k, i, lt, 235); p.set(i, N - 1 - k, dk, 235); p.set(N - 1 - k, i, dk, 235);
  }
  for (let i = 10; i < 26; i++) { p.set(i, 34 - i, [255, 255, 255], 170); p.set(i + 1, 34 - i, [255, 255, 255], 170); }
}
function plaster(p, h) {
  const c = hex(h), n = fbm(p.seed, 10, 3);
  p.each((x, y) => p.set(x, y, c.map((v) => v * (0.9 + n(x, y) * 0.12 + (h2(x, y, p.seed) - 0.5) * 0.05))));
  p.bevel(1.08, 0.84, 2);
}
function pillarSideOf(p, ramp) {
  const prof = [4.4, 3.4, 1.2, 1.5, 2.2, 2.7, 3.2, 3.8], v = vnoise(p.seed, 8, 2);
  p.each((x, y) => {
    let i = prof[x % 8] + (v(x, y) - 0.5) * 0.5;
    if (y < 3) i = 5 - y; else if (y > 60) i = 0.8;
    p.set(x, y, rc(ramp, i, x, y, 0.6));
  });
}
function pillarTopOf(p, ramp) {
  p.each((x, y) => { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); p.set(x, y, rc(ramp, d > 28 ? 1.2 : d > 26 ? 4.5 : 3.2 - (d < 9 ? 0.7 : 0), x, y, 0.7)); });
}
function lampOf(p, glow, frame) {
  p.each((x, y) => { const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32); p.set(x, y, rc(glow, 5.4 - d / 7, x, y, 0.8)); });
  for (let i = 6; i < 58; i += 13) for (let k = 6; k < 58; k++) { p.mul(i, k, 0.9); p.mul(k, i, 0.9); }
  const fr = (x, y, w, h) => panel(p, x, y, w, h, frame, { base: 2.4, lit: 1.8, dark: 1.6, rim: 1, rim2: false });
  fr(0, 0, 64, 5); fr(0, 59, 64, 5); fr(0, 0, 5, 64); fr(59, 0, 5, 64);
}
function redSand(p) { sand(p, '#d07a3a'); }

const MORE = {
  red_sand: redSand, terra_orange: (p) => clayBand(p, '#c86a2e'), terra_cream: (p) => clayBand(p, '#d8b890'), terra_brown: (p) => clayBand(p, '#6a4430'),
  vine: vineTile, lily_pad: lilyTile, mycelium_top: myceliumTop, mycelium_side: myceliumSide, podzol_top: podzolTop, podzol_side: podzolSide,
  cap_red: (p) => capTile(p, '#c8322e', '#f4ece4'), cap_brown: (p) => capTile(p, '#8a6446', null), mush_stem: stemTile, mush_pore: poreTile,
  packed_ice: packedIce, smooth_stone: (p) => smoothStone(p), polished_dark: polishedDark, smooth_sandstone: smoothSandstone,
  mud_bricks: mudBricks, dark_bricks: darkBricks, blue_tiles: blueTiles,
  dark_pillar_side: (p) => pillarSideOf(p, PAL.graphite), dark_pillar_top: (p) => pillarTopOf(p, PAL.graphite),
  sand_pillar_side: (p) => pillarSideOf(p, R('#9a713d', '#b58c50', '#cba462', '#ddbb79', '#ebd194', '#f6e5b5')),
  sand_pillar_top: (p) => pillarTopOf(p, R('#9a713d', '#b58c50', '#cba462', '#ddbb79', '#ebd194', '#f6e5b5')),
  amber_lamp: (p) => lampOf(p, R('#b0400a', '#e06a14', '#f8962a', '#ffbe4a', '#ffdc8a', '#fff4d0'), PAL.oak),
  sea_lamp: (p) => lampOf(p, R('#1a6a7a', '#2a96a6', '#4ac0c8', '#7ee0e0', '#b8f4f0', '#f0fffc'), PAL.steel),
};
GLASS_HEX.forEach((h, i) => { MORE[`glass_c${i}`] = (p) => stainedGlass(p, h); });
TEAM_HEX.forEach((h, i) => { MORE[`plaster_${i}`] = (p) => plaster(p, h); });
Object.assign(HD_PAINTERS, MORE);
// The generated building set's tiles (buildset.js).
Object.assign(HD_PAINTERS, buildingPainters({ N, hex, mixc, rc, h2, panel, brickRows, rampOf, fbm, vnoise, fillc, rect, line, stone, cobble, polished, stoneBricks, bricks, planks, logSide, logTop, leaves, wool, stainedGlass, clayBand, lampOf, crack, chip, PAL, R, transpose, grainH, nail, rivet, barrelSide, crateTile, windowTile }));

export function paintHD(name, seed) {
  const fn = HD_PAINTERS[name];
  if (!fn) return null;
  const p = new P(seed);
  fn(p);
  return { canvas: p.canvas(), painter: { d: p.d } };
}

export function paintHDWool(rgb, seed) { const p = new P(seed); wool(p, rgb); return { canvas: p.canvas(), painter: { d: p.d } }; }
export function paintHDClay(rgb, seed) { const p = new P(seed); clayTile(p, rgb); return { canvas: p.canvas(), painter: { d: p.d } }; }
