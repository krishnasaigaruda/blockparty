// Every block texture is painted here in code, pixel by pixel, at startup.
// Style: warm, saturated, chunky 32px tiles with a soft bevel on each block.
// Nothing is taken from Minecraft.
import * as THREE from 'three';
import { TEAMS } from '../config.js';

// Painters below draw 32px tiles; the atlas holds 64px tiles. HD tiles
// (hd.js) are painted natively at 64, the rest are upscaled pixel-perfect.
const T = 32;
export const TILE = 64;
import { HD_PAINTERS, paintHD, paintHDClay, paintHDWool } from './hd.js';

function upscale(cv) {
  const out = document.createElement('canvas');
  out.width = out.height = TILE;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cv, 0, 0, TILE, TILE);
  return out;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex) {
  if (typeof hex === 'string') hex = parseInt(hex.replace('#', ''), 16);
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));
export const scale = (c, f) => [clamp255(c[0] * f), clamp255(c[1] * f), clamp255(c[2] * f)];
export const mix = (a, b, t) => [
  clamp255(a[0] + (b[0] - a[0]) * t),
  clamp255(a[1] + (b[1] - a[1]) * t),
  clamp255(a[2] + (b[2] - a[2]) * t),
];
const C = hexToRgb;

// A 32x32 RGBA pixel buffer with painting helpers.
class Painter {
  constructor(seed) {
    this.d = new Uint8ClampedArray(T * T * 4);
    this.r = mulberry32(seed);
  }
  set(x, y, c, a = 255) {
    if (x < 0 || y < 0 || x >= T || y >= T) return;
    const i = (y * T + x) * 4;
    this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a;
  }
  // Wrapping set, for patterns that tile seamlessly.
  setw(x, y, c, a = 255) { this.set(((x % T) + T) % T, ((y % T) + T) % T, c, a); }
  get(x, y) {
    const i = (y * T + x) * 4;
    return [this.d[i], this.d[i + 1], this.d[i + 2]];
  }
  alpha(x, y) { return this.d[(y * T + x) * 4 + 3]; }
  mul(x, y, f) {
    if (x < 0 || y < 0 || x >= T || y >= T) return;
    const i = (y * T + x) * 4;
    this.d[i] = clamp255(this.d[i] * f);
    this.d[i + 1] = clamp255(this.d[i + 1] * f);
    this.d[i + 2] = clamp255(this.d[i + 2] * f);
  }
  mulw(x, y, f) { this.mul(((x % T) + T) % T, ((y % T) + T) % T, f); }
  blend(x, y, c, t) {
    if (x < 0 || y < 0 || x >= T || y >= T) return;
    const m = mix(this.get(x, y), c, t);
    const i = (y * T + x) * 4;
    this.d[i] = m[0]; this.d[i + 1] = m[1]; this.d[i + 2] = m[2];
  }
  fill(c, a = 255) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) this.set(x, y, c, a);
  }
  rect(x0, y0, w, h, c, a = 255) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, a);
  }
  noise(amount) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) this.mul(x, y, 1 + (this.r() - 0.5) * amount);
  }
  // Soft two-pixel bevel: light top-left, dark bottom-right.
  bevel(light = 1.12, dark = 0.8) {
    const l2 = 1 + (light - 1) * 0.45, d2 = 1 - (1 - dark) * 0.45;
    for (let i = 0; i < T; i++) {
      this.mul(i, 0, light); this.mul(0, i, light);
      this.mul(i, T - 1, dark); this.mul(T - 1, i, dark);
    }
    for (let i = 1; i < T - 1; i++) {
      this.mul(i, 1, l2); this.mul(1, i, l2);
      this.mul(i, T - 2, d2); this.mul(T - 2, i, d2);
    }
  }
  speckle(n, c, size = 1) {
    for (let k = 0; k < n; k++) {
      const x = Math.floor(this.r() * T), y = Math.floor(this.r() * T);
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) this.setw(x + dx, y + dy, c);
    }
  }
  // Little rounded pebbles with a highlight, for dirt and stone.
  pebbles(n, dark, light) {
    for (let k = 0; k < n; k++) {
      const x = Math.floor(this.r() * T), y = Math.floor(this.r() * T);
      const w = 2 + Math.floor(this.r() * 2), h = 2;
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) this.setw(x + dx, y + dy, dark);
      this.setw(x, y, light);
    }
  }
  canvas() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = T;
    cv.getContext('2d').putImageData(new ImageData(this.d, T, T), 0, 0);
    return cv;
  }
}

// Smooth tiling value noise in [0, 1], period T.
function tileNoise(seed, cell) {
  const n = T / cell;
  const r = mulberry32(seed);
  const g = [];
  for (let i = 0; i < n * n; i++) g.push(r());
  return (x, y) => {
    const fx = x / cell, fy = y / cell;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

// ---------------------------------------------------------------- tiles

const LOAM = C('#9e6a43');
const GRASS = C('#62c64b');
const SNOW = C('#f3f8ff');

function paintLoam(p) {
  p.fill(LOAM);
  p.noise(0.12);
  const n = tileNoise(p.r() * 1e9, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.mul(x, y, 0.92 + n(x, y) * 0.16);
  p.pebbles(14, C('#7a5032'), C('#bb8659'));
  p.speckle(10, C('#86593a'));
}

// Horizontal boards: warm planks with dark seams, used by several tiles.
function paintBoards(p, base, seam, { rows = 4, nails = true } = {}) {
  const h = T / rows;
  for (let b = 0; b < rows; b++) {
    const y0 = b * h;
    const tint = 0.93 + p.r() * 0.14;
    const cut = (b % 2 ? 9 : 23) + Math.floor(p.r() * 4) - 2;
    for (let y = y0; y < y0 + h; y++) for (let x = 0; x < T; x++) {
      let f = tint * (1 + (p.r() - 0.5) * 0.05);
      if (y === y0) f *= 1.18;
      else if (y === y0 + 1) f *= 1.06;
      else if (y === y0 + h - 2) f *= 0.9;
      p.set(x, y, scale(base, f));
    }
    for (let x = 0; x < T; x++) p.set(x, y0 + h - 1, seam);
    // Grain streaks.
    for (let k = 0; k < 4; k++) {
      const gx = Math.floor(p.r() * T), gy = y0 + 2 + Math.floor(p.r() * (h - 4));
      const len = 4 + Math.floor(p.r() * 8);
      for (let i = 0; i < len; i++) p.mulw(gx + i, gy, 0.88);
    }
    for (let y = y0; y < y0 + h - 1; y++) {
      p.set(cut, y, seam);
      p.mul(cut + 1, y, 1.12);
    }
    if (nails) {
      p.set(cut - 2, y0 + 2, scale(seam, 0.9)); p.set(cut + 3, y0 + 2, scale(seam, 0.9));
      p.set(cut - 2, y0 + h - 3, scale(seam, 0.9)); p.set(cut + 3, y0 + h - 3, scale(seam, 0.9));
    }
  }
}

function paintBricks(p, brick, mortar) {
  p.fill(mortar);
  for (let row = 0; row < 4; row++) {
    const y0 = row * 8;
    const off = row % 2 ? 8 : 0;
    for (let b = -1; b < 2; b++) {
      const x0 = b * 16 + off;
      const tint = 0.9 + p.r() * 0.2;
      for (let y = y0; y < y0 + 7; y++) for (let x = x0; x < x0 + 15; x++) {
        let f = tint * (1 + (p.r() - 0.5) * 0.06);
        if (y === y0) f *= 1.16;
        else if (y === y0 + 1) f *= 1.06;
        else if (y === y0 + 6) f *= 0.8;
        if (x === x0) f *= 1.08;
        if (x === x0 + 14) f *= 0.86;
        p.setw(x, y, scale(brick, f));
      }
    }
  }
}

function paintRings(p, light, dark, bark) {
  p.fill(bark);
  p.noise(0.1);
  for (let y = 2; y < T - 2; y++) for (let x = 2; x < T - 2; x++) {
    const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16);
    const ring = Math.floor(d / 2.2 + (p.r() < 0.08 ? 0.5 : 0));
    p.set(x, y, scale(ring % 2 ? light : dark, 1 + (p.r() - 0.5) * 0.06));
  }
  p.bevel(1.06, 0.82);
}

function paintLeaves(p, base, light, dark, accent) {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, scale(base, 0.88 + p.r() * 0.18));
  for (let k = 0; k < 46; k++) {
    const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
    const c = accent && p.r() < 0.2 ? accent : base;
    p.setw(x, y, light); p.setw(x + 1, y, scale(c, 1.05));
    p.setw(x, y + 1, scale(c, 1.0)); p.setw(x + 1, y + 1, dark); p.setw(x + 2, y + 1, scale(dark, 1.1));
    p.setw(x + 1, y + 2, dark);
  }
  // See-through gaps.
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (p.r() < 0.07) p.set(x, y, dark, 0);
}

function gemPlate(p, ring, shine, glow) {
  p.fill(C('#2f3443'));
  p.noise(0.1);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.abs(x - 15.5) + Math.abs(y - 15.5);
    if (d > 9.5 && d < 13.5) p.set(x, y, scale(ring, d < 11 ? 1.15 : d > 12.5 ? 0.8 : 1));
    else if (d <= 5.5) p.set(x, y, scale(shine, d < 2 ? 1.1 : 0.95));
    else if (d <= 6.5) p.set(x, y, glow);
  }
  for (const [x, y] of [[3, 3], [28, 3], [3, 28], [28, 28]]) { p.rect(x, y, 2, 2, C('#9aa3b6')); p.set(x, y, C('#d5dbe6')); }
  p.bevel(1.25, 0.72);
}

const painters = {
  echest_side(p) {
    p.fill(C('#1d2a2c'));
    p.noise(0.16);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if ((x * 7 + y * 13) % 23 === 0) p.set(x, y, C('#2f4547'));
    p.rect(0, 12, T, 2, C('#0e1517'));
    p.rect(13, 9, 6, 8, C('#2b2b33'));
    p.rect(14, 10, 4, 6, C('#43e0b0'));
    p.rect(15, 11, 2, 4, C('#0f5c55'));
    p.bevel(1.25, 0.7);
  },
  echest_top(p) {
    p.fill(C('#1d2a2c'));
    p.noise(0.16);
    for (let y = 2; y < 30; y++) for (let x = 2; x < 30; x++) if (x === 2 || y === 2 || x === 29 || y === 29) p.set(x, y, C('#2f4547'));
    p.rect(12, 12, 8, 8, C('#43e0b0'));
    p.rect(14, 14, 4, 4, C('#0f5c55'));
    p.bevel(1.25, 0.7);
  },
  tnt_side(p) {
    const red = C('#e3342f'), white = C('#f4efe4'), dark = C('#7a1a17');
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const band = Math.floor(x / 8) % 2 ? scale(red, 0.88) : red;
      p.set(x, y, band);
    }
    p.rect(0, 11, T, 10, white);
    p.rect(0, 11, T, 1, dark);
    p.rect(0, 20, T, 1, dark);
    const ink = C('#2a1a10');
    p.rect(4, 13, 6, 2, ink); p.rect(6, 13, 2, 7, ink);                  // T
    p.rect(12, 13, 2, 7, ink); p.rect(18, 13, 2, 7, ink);                // N
    for (let i = 0; i < 5; i++) p.rect(13 + i, 14 + i, 1, 2, ink);
    p.rect(22, 13, 6, 2, ink); p.rect(24, 13, 2, 7, ink);                // T
    p.noise(0.06);
    p.bevel(1.08, 0.82);
  },
  tnt_top(p) {
    p.fill(C('#e3342f'));
    p.noise(0.08);
    p.rect(12, 12, 8, 8, C('#f4efe4'));
    p.rect(15, 6, 2, 8, C('#4a3b2a'));
    p.set(15, 5, C('#ffd23f')); p.set(16, 5, C('#ff8a2a'));
    p.bevel(1.1, 0.8);
  },
  turf_top(p) {
    p.fill(GRASS);
    p.noise(0.1);
    const n = tileNoise(p.r() * 1e9, 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.mul(x, y, 0.93 + n(x, y) * 0.14);
    for (let k = 0; k < 70; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      const c = p.r() < 0.55 ? C('#80d968') : C('#4aa83a');
      p.setw(x, y, c); p.setw(x, y + 1, scale(c, 0.95));
    }
    // One small flower.
    const fx = 8 + Math.floor(p.r() * 14), fy = 8 + Math.floor(p.r() * 14);
    const petal = C(['#ffffff', '#ff9ad5', '#9fd8ff'][Math.floor(p.r() * 3)]);
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, 0], [1, 0], [0, -1], [0, 1]]) p.set(fx + dx, fy + dy, petal);
    p.set(fx, fy, C('#ffc93a'));
    p.bevel(1.07, 0.86);
  },
  turf_side(p) {
    paintLoam(p);
    for (let x = 0; x < T; x++) {
      let h = 7 + (p.r() < 0.5 ? 1 : 0) + (p.r() < 0.25 ? 1 : 0);
      if (p.r() < 0.12) h += 3;
      for (let y = 0; y < h; y++) p.set(x, y, scale(GRASS, 1 + (p.r() - 0.5) * 0.12));
      p.set(x, 0, scale(GRASS, 1.14));
      p.set(x, h - 1, scale(GRASS, 0.72));
      p.mul(x, h, 0.82);
    }
    p.bevel(1.05, 0.84);
  },
  loam(p) { paintLoam(p); p.bevel(1.06, 0.84); },
  slate(p) {
    p.fill(C('#8b93a7'));
    p.noise(0.07);
    const dark = C('#6f7789'), light = C('#a5adc0');
    for (const row of [7, 15, 24]) {
      let x = Math.floor(p.r() * 6);
      while (x < T) {
        const len = 5 + Math.floor(p.r() * 10);
        for (let i = 0; i < len && x + i < T; i++) { p.set(x + i, row, dark); p.set(x + i, row + 1, light); }
        x += len + 2 + Math.floor(p.r() * 4);
      }
    }
    p.speckle(14, light);
    p.speckle(8, dark);
    p.bevel(1.1, 0.8);
  },
  cobble(p) {
    const seeds = [];
    for (let k = 0; k < 13; k++) seeds.push([p.r() * T, p.r() * T, 0.85 + p.r() * 0.3]);
    const base = C('#99a0ae'), mortar = C('#575c69');
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      let d1 = 1e9, d2 = 1e9, best = null, bx = 0, by = 0;
      for (const s of seeds) for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) {
        const dx = x + 0.5 - s[0] - ox, dy = y + 0.5 - s[1] - oy;
        const d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; best = s; bx = dx; by = dy; } else if (d < d2) d2 = d;
      }
      if (d2 - d1 < 1.5) p.set(x, y, mortar);
      else {
        const lit = 1.08 - (bx + by) * 0.018 - d1 * 0.012;
        p.set(x, y, scale(base, best[2] * lit * (1 + (p.r() - 0.5) * 0.06)));
      }
    }
  },
  bricks(p) { paintBricks(p, C('#9aa3b6'), C('#585f70')); },
  bricks_mossy(p) {
    paintBricks(p, C('#98a1b2'), C('#585f70'));
    const n = tileNoise(p.r() * 1e9, 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = n(x, y) + (y % 8 === 7 ? 0.18 : 0);
      if (v > 0.62) p.set(x, y, scale(C('#5d9b3b'), 0.85 + p.r() * 0.3));
    }
  },
  log_side(p) {
    p.fill(C('#efe6d1'));
    p.noise(0.05);
    for (let x = 0; x < T; x += 4) for (let y = 0; y < T; y++) if (p.r() < 0.55) p.mul(x + 1, y, 0.95);
    const mark = C('#3c3632');
    for (let k = 0; k < 10; k++) {
      const x = Math.floor(p.r() * 26), y = Math.floor(p.r() * T);
      const len = 3 + Math.floor(p.r() * 5);
      for (let i = 0; i < len; i++) {
        p.setw(x + i, y, mark);
        if (p.r() < 0.6) p.setw(x + i, y + 1, scale(mark, 1.4));
        p.mulw(x + i, y - 1, 0.95);
      }
    }
    for (let y = 0; y < T; y++) { p.mul(0, y, 0.86); p.mul(T - 1, y, 0.86); }
  },
  log_top(p) { paintRings(p, C('#e6c38c'), C('#cfa168'), C('#efe6d1')); },
  log_dark_side(p) {
    p.fill(C('#5b3d25'));
    for (let x = 0; x < T; x++) {
      const f = [0.75, 0.95, 1.1, 1.0, 0.85][(x + Math.floor(x / 5)) % 5];
      for (let y = 0; y < T; y++) p.mul(x, y, f * (1 + (p.r() - 0.5) * 0.1));
    }
    for (let k = 0; k < 6; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      for (let i = 0; i < 5; i++) p.setw(x, y + i, C('#3a2615'));
    }
  },
  log_dark_top(p) { paintRings(p, C('#956a3e'), C('#7a5430'), C('#4f3420')); },
  leaf(p) { paintLeaves(p, C('#3fae4f'), C('#6bd47a'), C('#2c843a')); },
  leaf_autumn(p) { paintLeaves(p, C('#e8862e'), C('#ffbb55'), C('#b2571b'), C('#d8442a')); },
  sand(p) {
    p.fill(C('#f2d48e'));
    p.noise(0.07);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (Math.sin((x * 0.4 + y) * 0.9) > 0.86) p.mul(x, y, 0.93);
    }
    p.speckle(18, C('#dcb466'));
    p.speckle(12, C('#fff1c6'));
    p.bevel(1.05, 0.86);
  },
  timber(p) { paintBoards(p, C('#dd9450'), C('#6b3a17')); },
  planks_dark(p) { paintBoards(p, C('#7c5132'), C('#352011')); },
  crate_side(p) {
    paintBoards(p, C('#d28c4b'), C('#7a4520'), { nails: false });
    const frame = C('#9c602c'), dark = C('#5a3414');
    for (let i = 0; i < T; i++) for (let k = 0; k < 3; k++) {
      p.set(i, k, scale(frame, k === 0 ? 1.15 : 1)); p.set(k, i, scale(frame, k === 0 ? 1.12 : 1));
      p.set(i, T - 1 - k, scale(frame, k === 0 ? 0.75 : 0.95)); p.set(T - 1 - k, i, scale(frame, k === 0 ? 0.78 : 0.95));
    }
    for (let i = 3; i < T - 3; i++) for (let w = -1; w <= 1; w++) {
      p.set(i + w, T - 1 - i, scale(frame, w === -1 ? 1.12 : w === 1 ? 0.82 : 1));
    }
    for (const [x, y] of [[1, 1], [29, 1], [1, 29], [29, 29]]) { p.rect(x, y, 2, 2, dark); }
  },
  crate_top(p) {
    paintBoards(p, C('#d28c4b'), C('#7a4520'), { nails: false });
    const frame = C('#9c602c');
    for (let i = 0; i < T; i++) for (let k = 0; k < 3; k++) {
      p.set(i, k, scale(frame, k === 0 ? 1.15 : 1)); p.set(k, i, scale(frame, k === 0 ? 1.12 : 1));
      p.set(i, T - 1 - k, scale(frame, k === 0 ? 0.75 : 0.95)); p.set(T - 1 - k, i, scale(frame, k === 0 ? 0.78 : 0.95));
    }
  },
  chest_top(p) {
    paintBoards(p, C('#c98340'), C('#6b3a17'), { nails: false });
    const edge = C('#5a3414');
    for (let i = 0; i < T; i++) { p.set(i, 0, edge); p.set(0, i, edge); p.set(i, T - 1, edge); p.set(T - 1, i, edge); }
    for (let i = 1; i < T - 1; i++) { p.mul(i, 1, 1.15); p.mul(1, i, 1.12); p.mul(i, T - 2, 0.8); p.mul(T - 2, i, 0.82); }
  },
  chest_side(p) {
    paintBoards(p, C('#c98340'), C('#6b3a17'), { nails: false });
    const edge = C('#5a3414');
    for (let i = 0; i < T; i++) { p.set(i, 0, edge); p.set(0, i, edge); p.set(i, T - 1, edge); p.set(T - 1, i, edge); }
    for (let x = 1; x < T - 1; x++) { p.set(x, 11, edge); p.mul(x, 12, 0.75); p.mul(x, 10, 1.15); }
    // Metal latch with a keyhole.
    const metal = C('#cfd4de');
    p.rect(13, 8, 6, 9, C('#3a3f4c'));
    p.rect(14, 9, 4, 7, metal);
    for (let y = 9; y < 16; y++) p.mul(17, y, 0.8);
    p.mul(14, 9, 1.1);
    p.rect(15, 12, 2, 2, C('#2a2d36'));
  },
  roof(p) {
    const base = C('#c9483a');
    p.fill(scale(base, 0.55));
    for (let row = 0; row < 4; row++) {
      const y0 = row * 8, off = row % 2 ? 4 : 0;
      for (let t = -1; t < 4; t++) {
        const x0 = t * 8 + off;
        const tint = 0.9 + p.r() * 0.2;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          // Rounded bottom corners give the scalloped tile look.
          const cx = x - 3.5, cy = y - 1.5;
          if (y > 4 && Math.hypot(cx, Math.max(0, cy - 3)) > 3.9) continue;
          let f = tint * (1.12 - y * 0.035);
          if (x === 0) f *= 1.08;
          if (x === 7) f *= 0.82;
          p.setw(x0 + x, y0 + y, scale(base, f * (1 + (p.r() - 0.5) * 0.06)));
        }
      }
    }
  },
  lantern(p) {
    const frame = C('#3a3430');
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16) / 16;
      p.set(x, y, mix(C('#fff4b8'), C('#e8722a'), Math.min(1, d * 1.15)));
    }
    for (let i = 0; i < T; i++) for (let k = 0; k < 3; k++) {
      p.set(i, k, frame); p.set(k, i, frame); p.set(i, T - 1 - k, frame); p.set(T - 1 - k, i, frame);
    }
    for (const x of [10, 21]) for (let y = 3; y < T - 3; y++) { p.set(x, y, frame); p.set(x + 1, y, scale(frame, 1.4)); }
    for (let x = 3; x < T - 3; x++) { p.set(x, 15, frame); p.set(x, 16, scale(frame, 1.4)); }
    for (const [x, y] of [[1, 1], [29, 1], [1, 29], [29, 29]]) p.rect(x, y, 2, 2, C('#8a7f72'));
  },
  polished(p) {
    p.fill(C('#a9b0bd'));
    p.noise(0.04);
    for (let i = 0; i < T; i++) for (let y = 0; y < T; y++) if ((i + y) % 13 === 0 && i > 3 && y > 3 && i < 28 && y < 28) p.mul(i, y, 1.05);
    for (let i = 0; i < T; i++) {
      for (let k = 0; k < 3; k++) {
        p.mul(i, k, 1.14 - k * 0.04); p.mul(k, i, 1.12 - k * 0.04);
        p.mul(i, T - 1 - k, 0.78 + k * 0.06); p.mul(T - 1 - k, i, 0.8 + k * 0.06);
      }
    }
  },
  gold_block(p) {
    p.fill(C('#ffcf3a'));
    p.noise(0.05);
    for (let y = 4; y < 28; y++) for (let x = 4; x < 28; x++) p.mul(x, y, 1.04);
    for (let i = 4; i < 28; i++) { p.set(i, 4, C('#fff3a0')); p.set(4, i, C('#fff3a0')); p.set(i, 27, C('#c98a12')); p.set(27, i, C('#c98a12')); }
    for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) p.set(8 + i + k * 6, 20 - i - k * 2, C('#fff8c8'));
    p.bevel(1.25, 0.7);
  },
  diamond_block(p) {
    p.fill(C('#55e3f0'));
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const fx = (x % 16) - 7.5, fy = (y % 16) - 7.5;
      const d = Math.abs(fx) + Math.abs(fy);
      if (d < 7) p.mul(x, y, fx + fy < 0 ? 1.18 : 0.92);
      else if (d < 8) p.set(x, y, C('#2ab4c9'));
    }
    p.speckle(6, C('#ffffff'));
    p.bevel(1.25, 0.72);
  },
  snow_top(p) {
    p.fill(SNOW);
    const n = tileNoise(p.r() * 1e9, 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (n(x, y) > 0.6) p.set(x, y, C('#dde9f6'));
    p.speckle(16, C('#ffffff'));
    p.speckle(8, C('#cad9ea'));
    p.bevel(1.03, 0.88);
  },
  snow_side(p) {
    paintLoam(p);
    for (let x = 0; x < T; x++) {
      let h = 8 + (p.r() < 0.5 ? 1 : 0);
      if (p.r() < 0.15) h += 3;
      for (let y = 0; y < h; y++) p.set(x, y, scale(SNOW, 1 - (p.r() * 0.04)));
      p.set(x, h - 1, C('#c6d8ec'));
      p.mul(x, h, 0.8);
    }
    p.bevel(1.03, 0.84);
  },
  ice(p) {
    p.fill(C('#a9dcf5'));
    p.noise(0.05);
    for (let k = 0; k < 4; k++) {
      const x0 = Math.floor(p.r() * T);
      for (let i = 0; i < 14; i++) p.setw(x0 + i, i * 2 + k, C('#dcf3ff'));
    }
    for (let k = 0; k < 3; k++) {
      let x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      for (let s = 0; s < 10; s++) {
        p.setw(x, y, C('#7cbde2'));
        if (p.r() < 0.5) x += p.r() < 0.5 ? 1 : -1; else y += 1;
      }
    }
    p.bevel(1.18, 0.8);
  },
  sandstone_top(p) {
    p.fill(C('#ead08f'));
    p.noise(0.06);
    p.speckle(14, C('#d8b873'));
    for (let i = 3; i < 29; i++) { p.mul(i, 3, 0.9); p.mul(3, i, 0.9); p.mul(i, 28, 1.08); p.mul(28, i, 1.08); }
    p.bevel(1.1, 0.8);
  },
  sandstone_side(p) {
    p.fill(C('#e3c483'));
    p.noise(0.06);
    for (let y = 0; y < 6; y++) for (let x = 0; x < T; x++) p.mul(x, y, 1.08);
    for (let x = 0; x < T; x++) { p.set(x, 6, C('#c7a464')); p.set(x, 25, C('#c7a464')); p.mul(x, 26, 1.1); }
    for (const y of [12, 18]) for (let x = 0; x < T; x++) if (p.r() < 0.75) p.mul(x, y, 0.9);
    for (let x = 0; x < T; x += 8) for (let y = 27; y < T; y++) { p.mul(x + 3, y, 0.85); p.mul(x + 4, y, 0.85); }
    p.bevel(1.06, 0.82);
  },
  moonstone(p) {
    p.fill(C('#f1e8b6'));
    p.noise(0.06);
    for (let k = 0; k < 6; k++) {
      const cx = 3 + p.r() * 26, cy = 3 + p.r() * 26, r = 2 + p.r() * 3;
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d < r - 0.8) p.mul(x, y, 0.92);
        else if (d < r + 0.6) p.set(x, y, C(x + 0.5 < cx ? '#d0c287' : '#fff8dc'));
      }
    }
    p.bevel(1.06, 0.84);
  },
  voidstone(p) {
    p.fill(C('#241a37'));
    p.noise(0.2);
    p.speckle(18, C('#3b2c58'));
    for (let k = 0; k < 4; k++) {
      let x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      for (let s = 0; s < 16; s++) {
        p.setw(x, y, C(s % 4 === 1 ? '#efd0ff' : '#a45cff'));
        if (p.r() < 0.5) x += p.r() < 0.5 ? 1 : -1; else y += p.r() < 0.5 ? 1 : -1;
      }
    }
    p.bevel(1.3, 0.78);
  },
  prism(p) {
    p.fill(C('#bdf2ff'), 50);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if ((x + y) % 16 === 0 || (x - y + 32) % 16 === 0) p.set(x, y, C('#8fe3ff'), 150);
    }
    for (let i = 0; i < T; i++) {
      p.set(i, 0, C('#f2fdff'), 235); p.set(0, i, C('#f2fdff'), 235);
      p.set(i, 1, C('#d8f7ff'), 170); p.set(1, i, C('#d8f7ff'), 170);
      p.set(i, T - 1, C('#6fc6e6'), 235); p.set(T - 1, i, C('#6fc6e6'), 235);
    }
    for (let i = 4; i < 13; i++) { p.set(i, 16 - i, C('#ffffff'), 190); p.set(i + 1, 16 - i, C('#ffffff'), 120); }
  },
  lobby_glass(p) {
    p.fill(C('#e3f7ff'), 34);
    for (let i = 0; i < T; i++) {
      p.set(i, 0, C('#ffffff'), 200); p.set(0, i, C('#ffffff'), 200);
      p.set(i, T - 1, C('#cdeaf7'), 200); p.set(T - 1, i, C('#cdeaf7'), 200);
    }
    for (let i = 5; i < 12; i++) p.set(i, 17 - i, C('#ffffff'), 110);
  },
  ladder(p) {
    p.fill([0, 0, 0], 0);
    const rope = C('#d2a466');
    for (let y = 0; y < T; y++) for (const x0 of [4, 25]) for (let dx = 0; dx < 3; dx++) {
      const twist = ((y + dx * 2) >> 1) % 3;
      p.set(x0 + dx, y, scale(rope, [1.08, 0.92, 0.78][twist] * (dx === 2 ? 0.88 : 1)));
    }
    const rung = C('#b27536');
    for (const y0 of [3, 11, 19, 27]) for (let x = 3; x < 29; x++) {
      p.set(x, y0, scale(rung, 1.18));
      p.set(x, y0 + 1, rung);
      p.set(x, y0 + 2, scale(rung, 0.72));
    }
  },
  forge_top(p) {
    p.fill(C('#3b4150'));
    p.noise(0.08);
    for (let y = 6; y < 26; y++) for (let x = 6; x < 26; x++) {
      const hole = (x % 4 === 1 || x % 4 === 2) && (y % 4 === 1 || y % 4 === 2);
      if (hole) {
        const d = Math.hypot(x - 15.5, y - 15.5) / 12;
        p.set(x, y, mix(C('#ffe27a'), C('#ff7a2a'), Math.min(1, d)));
      } else p.set(x, y, C('#23272f'));
    }
    for (const [x, y] of [[2, 2], [28, 2], [2, 28], [28, 28]]) { p.rect(x, y, 2, 2, C('#a3acbd')); p.set(x, y, C('#dfe5ef')); }
    p.bevel(1.22, 0.72);
  },
  forge_side(p) {
    p.fill(C('#3b4150'));
    p.noise(0.08);
    for (let x = 0; x < T; x++) {
      p.set(x, 13, C('#23272f'));
      p.set(x, 14, C('#ff8a2a')); p.set(x, 15, C('#ffc45c')); p.set(x, 16, C('#ffe9a0')); p.set(x, 17, C('#ff8a2a'));
      p.set(x, 18, C('#23272f'));
    }
    for (const x of [10, 21]) for (let y = 0; y < T; y++) if (y < 13 || y > 18) { p.mul(x, y, 0.8); p.mul(x + 1, y, 1.12); }
    for (const [x, y] of [[3, 3], [27, 3], [3, 27], [27, 27]]) { p.rect(x, y, 2, 2, C('#a3acbd')); p.set(x, y, C('#dfe5ef')); }
    p.bevel(1.22, 0.72);
  },
  goldgen_top(p) { gemPlate(p, C('#ffcf3a'), C('#fff3a0'), C('#c98a12')); },
  diagen_top(p) { gemPlate(p, C('#4fe6f6'), C('#d4fdff'), C('#1fa8c4')); },
};

function paintFluff(p, rgb) {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const cx = (x % 16) - 7.5, cy = (y % 16) - 7.5;
    const f = 1.12 - Math.hypot(cx, cy) * 0.026 - (cx + cy) * 0.006;
    p.set(x, y, scale(rgb, f * (1 + (p.r() - 0.5) * 0.06)));
  }
  for (let i = 0; i < T; i++) for (const line of [0, 16]) {
    const f = (i % 3) === 2 ? 0.95 : 0.72;
    p.set(i, line, scale(rgb, f));
    p.set(line, i, scale(rgb, f));
    p.mul(i, line + 1, 1.06);
    p.mul(line + 1, i, 1.06);
  }
  for (const c of [0, 16]) for (const d of [0, 16]) {
    p.set(c, d, scale(rgb, 0.6));
  }
}

function paintClay(p, rgb) {
  const base = scale(mix(rgb, C('#8d6e62'), 0.36), 0.93);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const lx = x % 16, ly = y % 16;
    let f = 1 + (p.r() - 0.5) * 0.06;
    if (lx >= 14 || ly >= 14) f = lx === 15 || ly === 15 ? 0.62 : 0.78;
    else if (lx === 0 || ly === 0) f = 1.16;
    else if (lx === 1 || ly === 1) f = 1.07;
    const corner = (lx <= 1 || lx >= 14) && (ly <= 1 || ly >= 14);
    if (corner && (lx === 0 || lx === 15) && (ly === 0 || ly === 15)) f = 0.62;
    p.set(x, y, scale(base, f));
  }
  p.speckle(10, scale(base, 0.9));
}

// Ten break stages. Cracks grow outward from the middle and get thicker;
// by the last stage most of the block is shattered (like Minecraft's).
function paintCrack(p, stage) {
  // Branching fracture lines that grow out from a few impact points, get
  // thicker each stage, with a light chipped edge and crumbs late on.
  p.fill([0, 0, 0], 0);
  if (stage < 0) return;
  const rr = mulberry32(9001);
  const dark = [20, 14, 18], light = [255, 255, 255];
  const amount = (stage + 1) / 10;
  const lines = [];
  const grow = (x, y, ang, len, depth) => {
    const pts = [[x, y]];
    for (let i = 0; i < len; i++) {
      ang += (rr() - 0.5) * 0.9;
      x += Math.cos(ang) * 1.4; y += Math.sin(ang) * 1.4;
      pts.push([x, y]);
      if (depth < 3 && rr() < 0.16) grow(x, y, ang + (rr() < 0.5 ? 1 : -1) * (0.7 + rr() * 0.6), Math.floor(len * 0.55), depth + 1);
    }
    lines.push({ pts, depth });
  };
  const centers = [[16, 16], [7, 9], [24, 23], [9, 25], [25, 7]];
  centers.forEach(([cx, cy], ci) => {
    for (let k = 0; k < 5; k++) grow(cx, cy, (k / 5) * Math.PI * 2 + ci + rr() * 0.6, 7 + Math.floor(rr() * 8), ci ? 1 : 0);
  });
  // Reveal lines in order of importance as the stage climbs.
  lines.sort((a, b) => a.depth - b.depth);
  const show = Math.ceil(lines.length * Math.min(1, amount * 1.15));
  for (let li = 0; li < show; li++) {
    const { pts, depth } = lines[li];
    const n = Math.ceil(pts.length * Math.min(1, 0.4 + amount));
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      const X = Math.floor(x), Y = Math.floor(y);
      p.setw(X, Y, dark, 235);
      if (stage >= 4 && depth < 2) p.setw(X + 1, Y, dark, 200);
      if (stage >= 7 && depth === 0) p.setw(X, Y + 1, dark, 180);
      if (p.alpha(((X - 1) % 32 + 32) % 32, ((Y - 1) % 32 + 32) % 32) === 0) p.setw(X - 1, Y - 1, light, 70);
    }
  }
  // Late stages: crumbling chips and darker dust.
  if (stage >= 6) {
    for (let k = 0; k < (stage - 5) * 22; k++) {
      const x = Math.floor(rr() * 32), y = Math.floor(rr() * 32);
      if (p.alpha(x, y) === 0) p.set(x, y, dark, 70 + (stage - 5) * 25);
    }
  }
}

// ---------------------------------------------------------------- BlockParty tiles
// Extra tiles for the party modes: natural terrain, ores, liquids, plants,
// parkour pads and the magic One Block. Same chunky style as above.

function paintOre(p, fleck, flash) {
  painters.stone(p);
  for (let k = 0; k < 6; k++) {
    const cx = 3 + Math.floor(p.r() * 26), cy = 3 + Math.floor(p.r() * 26);
    const n = 3 + Math.floor(p.r() * 3);
    for (let i = 0; i < n; i++) {
      const x = cx + Math.floor(p.r() * 4) - 1, y = cy + Math.floor(p.r() * 4) - 1;
      p.set(x, y, fleck); p.set(x + 1, y, scale(fleck, 0.8)); p.set(x, y + 1, scale(fleck, 0.7));
      if (p.r() < 0.4) p.set(x, y, flash);
    }
  }
}

function paintPlant(p, draw) {
  p.fill([0, 0, 0], 0);
  draw();
}

function paintStem(p, x, y0, y1, c) {
  for (let y = y0; y <= y1; y++) { p.set(x, y, c); p.set(x + 1, y, scale(c, 0.8)); }
}

Object.assign(painters, {
  stone(p) {
    p.fill(C('#9a9ea8'));
    p.noise(0.08);
    const n = tileNoise(p.r() * 1e9, 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.mul(x, y, 0.92 + n(x, y) * 0.16);
    p.speckle(24, C('#82868f'), 2);
    p.speckle(16, C('#b2b6bf'));
    p.bevel(1.08, 0.84);
  },
  bedrock(p) {
    p.fill(C('#3c3c44'));
    p.noise(0.3);
    p.speckle(40, C('#1c1c22'), 2);
    p.speckle(30, C('#6c6c76'), 2);
    p.bevel(1.1, 0.8);
  },
  gravel(p) {
    p.fill(C('#8f8580'));
    p.noise(0.12);
    p.pebbles(40, C('#6b625e'), C('#c2b8b2'));
    p.bevel(1.06, 0.86);
  },
  ore_coal(p) { paintOre(p, C('#26262c'), C('#4a4a54')); },
  ore_iron(p) { paintOre(p, C('#d8a684'), C('#f4d2b8')); },
  ore_gold(p) { paintOre(p, C('#ffcf3a'), C('#fff3a0')); },
  ore_diamond(p) { paintOre(p, C('#4fe6f6'), C('#e0ffff')); },
  ore_emerald(p) { paintOre(p, C('#33d66b'), C('#c6ffd8')); },
  water(p) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const w = Math.sin((x + y * 0.5) * 0.45) * 0.5 + Math.sin((x * 0.3 - y) * 0.6) * 0.5;
      p.set(x, y, mix(C('#2f7fe0'), C('#6cc0ff'), 0.35 + w * 0.25), 175);
    }
    for (let k = 0; k < 10; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      for (let i = 0; i < 4; i++) p.setw(x + i, y, C('#bfe6ff'), 200);
    }
  },
  lava(p) {
    const n = tileNoise(p.r() * 1e9, 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = n(x, y);
      p.set(x, y, v > 0.62 ? C('#fff27a') : v > 0.42 ? C('#ff9a1f') : C('#e0461c'));
    }
    p.speckle(12, C('#ffe9a8'));
  },
  obsidian(p) {
    p.fill(C('#1b1428'));
    p.noise(0.25);
    for (let k = 0; k < 7; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      p.setw(x, y, C('#5a3e8c')); p.setw(x + 1, y, C('#3a2860')); p.setw(x, y + 1, C('#8a6cc8'));
    }
    p.bevel(1.25, 0.75);
  },
  glass(p) {
    p.fill(C('#ffffff'), 18);
    for (let i = 0; i < T; i++) {
      p.set(i, 0, C('#e8f8ff'), 230); p.set(0, i, C('#e8f8ff'), 230);
      p.set(i, T - 1, C('#9cc8dc'), 230); p.set(T - 1, i, C('#9cc8dc'), 230);
    }
    for (let i = 5; i < 14; i++) { p.set(i, 18 - i, C('#ffffff'), 200); p.set(i + 2, 18 - i, C('#ffffff'), 110); }
    for (let i = 18; i < 24; i++) p.set(i, 44 - i, C('#ffffff'), 150);
  },
  planks_oak(p) { paintBoards(p, C('#c99a5b'), C('#6e4b24')); },
  oak_log_side(p) {
    p.fill(C('#7a5a35'));
    for (let x = 0; x < T; x++) {
      const f = [0.8, 1.0, 1.12, 0.95, 0.86][(x * 3 + Math.floor(x / 7)) % 5];
      for (let y = 0; y < T; y++) p.mul(x, y, f * (1 + (p.r() - 0.5) * 0.1));
    }
    for (let k = 0; k < 5; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      for (let i = 0; i < 4; i++) p.setw(x, y + i, C('#4d3620'));
    }
  },
  oak_log_top(p) { paintRings(p, C('#d8b273'), C('#b48a52'), C('#6e5030')); },
  oak_leaf(p) { paintLeaves(p, C('#4cb84a'), C('#7fdc6a'), C('#2f8a34')); },
  jungle_log_side(p) {
    p.fill(C('#6a4f2a'));
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = Math.sin(x * 0.9 + Math.sin(y * 0.4) * 2);
      p.mul(x, y, 0.88 + v * 0.12 + (p.r() - 0.5) * 0.1);
    }
    for (let k = 0; k < 6; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      p.setw(x, y, C('#5c8a2a')); p.setw(x + 1, y, C('#4a7522'));
    }
  },
  jungle_leaf(p) { paintLeaves(p, C('#2e9a3a'), C('#5ed05a'), C('#1d6a28'), C('#8ee05a')); },
  cactus_side(p) {
    p.fill(C('#3f9e3a'));
    for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) p.mul(x, y, x % 8 < 2 ? 0.8 : x % 8 === 4 ? 1.12 : 1);
    for (let k = 0; k < 14; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      p.set(x, y, C('#f6f0c8'));
    }
    p.bevel(1.08, 0.82);
  },
  cactus_top(p) {
    p.fill(C('#4aad44'));
    p.noise(0.08);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (Math.hypot(x - 15.5, y - 15.5) < 7) p.mul(x, y, 1.1);
    p.bevel(1.12, 0.78);
  },
  pumpkin_side(p) {
    p.fill(C('#ef8a1f'));
    for (let x = 0; x < T; x++) {
      const f = 0.82 + Math.abs(Math.sin((x / T) * Math.PI * 4)) * 0.26;
      for (let y = 0; y < T; y++) p.mul(x, y, f * (1 + (p.r() - 0.5) * 0.06));
    }
    p.bevel(1.12, 0.78);
  },
  pumpkin_top(p) {
    painters.pumpkin_side(p);
    p.rect(13, 13, 6, 6, C('#5a7a2a'));
    p.rect(14, 14, 4, 4, C('#7aa040'));
  },
  melon_side(p) {
    p.fill(C('#7ec13d'));
    for (let x = 0; x < T; x++) for (let y = 0; y < T; y++) {
      if ((x + Math.floor(Math.sin(y * 0.4) * 2) + 64) % 8 < 3) p.set(x, y, C('#3d7a1e'));
    }
    p.noise(0.08);
    p.bevel(1.1, 0.8);
  },
  melon_top(p) {
    p.fill(C('#7ec13d'));
    p.noise(0.1);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (Math.abs(Math.hypot(x - 15.5, y - 15.5) % 6 - 3) < 1) p.mul(x, y, 0.75);
    p.bevel(1.1, 0.8);
  },
  hay_side(p) {
    p.fill(C('#e2bd3f'));
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.mul(x, y, 1 + Math.sin(x * 2.1 + y * 0.2) * 0.08 + (p.r() - 0.5) * 0.1);
    for (const y of [6, 25]) for (let x = 0; x < T; x++) { p.set(x, y, C('#a0332a')); p.set(x, y + 1, C('#7a2018')); }
    p.bevel(1.06, 0.84);
  },
  hay_top(p) {
    p.fill(C('#d9b23a'));
    p.noise(0.16);
    for (let k = 0; k < 40; k++) {
      const x = Math.floor(p.r() * T), y = Math.floor(p.r() * T);
      for (let i = 0; i < 4; i++) p.setw(x + i, y + (i >> 1), C('#f2d670'));
    }
    p.bevel(1.06, 0.84);
  },
  bookshelf(p) {
    paintBoards(p, C('#b5824a'), C('#5e3b1a'), { nails: false });
    const colors = ['#c23a3a', '#3a6ac2', '#3aa04a', '#d8b03a', '#8a4ac2', '#e0e0e0'];
    for (const y0 of [3, 18]) {
      let x = 2;
      while (x < 30) {
        const w = 2 + Math.floor(p.r() * 2), h = 9 + Math.floor(p.r() * 3);
        const c = C(colors[Math.floor(p.r() * colors.length)]);
        for (let dx = 0; dx < w && x + dx < 30; dx++) for (let dy = 0; dy < h; dy++) p.set(x + dx, y0 + 11 - dy, scale(c, dx === 0 ? 1.15 : 1));
        x += w + 1;
      }
    }
  },
  mud(p) {
    p.fill(C('#5e4636'));
    p.noise(0.12);
    p.pebbles(14, C('#47342a'), C('#7a604c'));
    p.bevel(1.06, 0.86);
  },
  moss(p) {
    p.fill(C('#5a9a35'));
    p.noise(0.14);
    p.speckle(40, C('#76b84a'), 2);
    p.speckle(20, C('#3e7a25'));
    p.bevel(1.06, 0.86);
  },
  craft_top(p) {
    paintBoards(p, C('#c99a5b'), C('#6e4b24'), { nails: false });
    for (let i = 4; i < 28; i++) { p.set(i, 4, C('#4a3018')); p.set(4, i, C('#4a3018')); p.set(i, 27, C('#4a3018')); p.set(27, i, C('#4a3018')); }
    for (const v of [12, 20]) for (let i = 4; i < 28; i++) { p.set(v, i, C('#6e4b24')); p.set(i, v, C('#6e4b24')); }
  },
  craft_side(p) {
    paintBoards(p, C('#b5824a'), C('#5e3b1a'), { nails: false });
    p.rect(6, 6, 3, 14, C('#9aa0aa')); p.rect(5, 6, 5, 3, C('#c8ccd4'));   // hammer
    p.rect(20, 8, 2, 14, C('#7a5030')); p.rect(17, 6, 8, 4, C('#9aa0aa'));  // saw-ish
  },
  furnace_side(p) {
    painters.cobble(p);
    p.rect(9, 14, 14, 10, C('#2a2a30'));
    p.rect(10, 18, 12, 5, C('#ff8a2a'));
    p.rect(12, 19, 8, 3, C('#ffd23f'));
  },
  oneblock(p) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.max(Math.abs(x - 15.5), Math.abs(y - 15.5));
      p.set(x, y, mix(C('#ffe27a'), C('#c04aff'), Math.min(1, d / 16)));
    }
    for (let k = 0; k < 4; k++) {
      const r = 3 + k * 3;
      for (let i = -r; i <= r; i++) { p.mul(16 + i, 16 - r, 1.2); p.mul(16 + i, 16 + r, 0.85); p.mul(16 - r, 16 + i, 1.2); p.mul(16 + r, 16 + i, 0.85); }
    }
    p.rect(14, 8, 4, 10, C('#ffffff')); p.rect(14, 20, 4, 4, C('#ffffff'));
    p.bevel(1.3, 0.7);
  },
  checkpoint_top(p) {
    p.fill(C('#3fd6ff'));
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if ((Math.floor(x / 4) + Math.floor(y / 4)) % 2) p.mul(x, y, 0.85);
    for (let i = 6; i < 26; i++) { p.set(i, 15, C('#ffffff')); p.set(15, i, C('#ffffff')); }
    p.bevel(1.25, 0.7);
  },
  finish_top(p) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? C('#1e1e26') : C('#ffffff'));
    p.bevel(1.2, 0.75);
  },
  start_top(p) {
    p.fill(C('#5bd23c'));
    p.noise(0.05);
    for (let y = 8; y < 24; y++) for (let x = 0; x < T; x++) if (Math.abs(x - 16) < (24 - y) * 0.8 && y < 18) p.set(x, y, C('#ffffff'));
    p.rect(13, 17, 6, 8, C('#ffffff'));
    p.bevel(1.25, 0.7);
  },
  jumppad_top(p) {
    p.fill(C('#7cf25a'));
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      if (Math.abs(d % 7 - 3.5) < 1.2) p.mul(x, y, 0.75);
    }
    for (let y = 8; y < 16; y++) for (let x = 0; x < T; x++) if (Math.abs(x - 15.5) < 16 - y) p.set(x, y, C('#ffffff'));
    p.bevel(1.25, 0.7);
  },
  jumppad_side(p) {
    p.fill(C('#4fbf3a'));
    p.noise(0.06);
    for (let x = 0; x < T; x++) { p.set(x, 4, C('#d8ffc8')); p.set(x, 5, C('#a8f28a')); }
    p.bevel(1.2, 0.75);
  },
  cobblegen_side(p) {
    painters.cobble(p);
    for (let y = 0; y < T; y++) for (let x = 0; x < 6; x++) p.blend(x, y, C('#2f7fe0'), 0.7);
    for (let y = 0; y < T; y++) for (let x = 26; x < T; x++) p.blend(x, y, C('#ff8a1f'), 0.7);
  },
  quartz(p) {
    p.fill(C('#f2ede6'));
    p.noise(0.03);
    for (let i = 0; i < T; i++) { p.mul(i, 2, 0.94); p.mul(2, i, 0.94); p.mul(i, 29, 0.94); p.mul(29, i, 0.94); }
    p.bevel(1.06, 0.86);
  },
  red_brick(p) { paintBricks(p, C('#b6503a'), C('#d9cbb8')); },
  lamp(p) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16) / 16;
      p.set(x, y, mix(C('#fffbe0'), C('#ffc23a'), Math.min(1, d)));
    }
    for (let i = 0; i < T; i++) for (let k = 0; k < 2; k++) { p.set(i, k, C('#7a5a2a')); p.set(k, i, C('#7a5a2a')); p.set(i, T - 1 - k, C('#5a3e1a')); p.set(T - 1 - k, i, C('#5a3e1a')); }
  },
  barrier(p) { p.fill([0, 0, 0], 0); },
  terracotta(p) {
    p.fill(C('#c4704a'));
    p.noise(0.05);
    p.bevel(1.06, 0.86);
  },
  path_top(p) {
    p.fill(C('#b48a52'));
    p.noise(0.12);
    p.pebbles(10, C('#8e6a3a'), C('#d6b080'));
    p.bevel(1.04, 0.88);
  },
  // Cross plants: transparent background, drawn as two crossed quads.
  tallgrass(p) {
    paintPlant(p, () => {
      for (let k = 0; k < 9; k++) {
        const x = 3 + Math.floor(p.r() * 26), h = 10 + Math.floor(p.r() * 16);
        const lean = (p.r() - 0.5) * 0.4;
        for (let y = 0; y < h; y++) {
          const xx = Math.round(x + lean * y);
          p.set(xx, T - 1 - y, scale(GRASS, 0.8 + (y / h) * 0.4));
          if (y < h * 0.6) p.set(xx + 1, T - 1 - y, scale(GRASS, 0.7));
        }
      }
    });
  },
  fern(p) {
    paintPlant(p, () => {
      for (let y = 4; y < T; y++) {
        const w = Math.round(Math.sin((y / T) * Math.PI) * 12);
        p.set(15, y, C('#2f7a2a')); p.set(16, y, C('#2f7a2a'));
        if (y % 3 === 0) for (let i = 1; i < w; i++) { p.set(15 - i, y - Math.floor(i / 3), C('#4cae3a')); p.set(16 + i, y - Math.floor(i / 3), C('#4cae3a')); }
      }
    });
  },
  flower_red(p) {
    paintPlant(p, () => {
      paintStem(p, 15, 14, 31, C('#3a9a2a'));
      for (let y = 5; y < 14; y++) for (let x = 10; x < 22; x++) if (Math.hypot(x - 15.5, y - 9.5) < 5) p.set(x, y, C('#e8323a'));
      p.rect(14, 8, 4, 3, C('#ffd23f'));
      p.rect(9, 20, 5, 2, C('#3a9a2a')); p.rect(18, 23, 5, 2, C('#3a9a2a'));
    });
  },
  flower_yellow(p) {
    paintPlant(p, () => {
      paintStem(p, 15, 14, 31, C('#3a9a2a'));
      for (const [dx, dy] of [[0, -4], [0, 4], [-4, 0], [4, 0], [3, 3], [-3, -3], [3, -3], [-3, 3]]) p.rect(14 + dx, 9 + dy, 3, 3, C('#ffd23f'));
      p.rect(14, 8, 4, 4, C('#e8862e'));
    });
  },
  sapling(p) {
    paintPlant(p, () => {
      paintStem(p, 15, 16, 31, C('#7a5a35'));
      for (let y = 2; y < 20; y++) for (let x = 6; x < 26; x++) if (Math.hypot(x - 15.5, (y - 10) * 1.2) < 9 && p.r() < 0.8) p.set(x, y, scale(C('#4cb84a'), 0.8 + p.r() * 0.4));
    });
  },
  mushroom_red(p) {
    paintPlant(p, () => {
      p.rect(13, 18, 6, 14, C('#efe6d1'));
      for (let y = 8; y < 19; y++) for (let x = 4; x < 28; x++) if (Math.hypot((x - 15.5) * 0.8, y - 19) < 10) p.set(x, y, C('#d8302a'));
      for (const [x, y] of [[9, 13], [19, 11], [14, 15], [23, 15]]) p.rect(x, y, 3, 2, C('#ffffff'));
    });
  },
  dead_bush(p) {
    paintPlant(p, () => {
      let x = 15;
      for (let y = 31; y > 8; y--) { p.set(x, y, C('#8a5a2a')); if (y % 5 === 0) { for (let i = 1; i < 6; i++) p.set(x + i, y - i, C('#9a6a3a')); x += p.r() < 0.5 ? 1 : -1; } }
    });
  },
});

// Placeholder for blocks of a mod that is not installed (src/mods): a dark
// tile with a bright question-mark checker, so it is obvious but not ugly.
painters.mod_missing = (p) => {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, ((x >> 2) + (y >> 2)) % 2 ? C('#3a2a4e') : C('#2e2140'));
  const Q = ['.###.', '#...#', '....#', '...#.', '..#..', '..#..', '.....', '..#..'];
  Q.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') for (let k = 0; k < 9; k++) p.set(9 + i * 3 + (k % 3), 4 + j * 3 + Math.floor(k / 3), k < 3 ? C('#ffc0f0') : C('#ff7ad9')); }));
  for (let i = 0; i < T; i++) { p.set(i, 0, C('#ff7ad9')); p.set(i, T - 1, C('#7a3a6a')); p.set(0, i, C('#ff7ad9')); p.set(T - 1, i, C('#7a3a6a')); }
};

// ---------------------------------------------------------------- atlas

// Mod tiles (src/mods/registry.js) go into spare slots kept at the end of the
// atlas, so they can be painted in later without moving any other tile.
const MOD_SLOTS = 160;
export const MOD_GLOW = new Map();   // mod tile name -> glow strength (renderer glow mask)

const COLS = 32;   // 2048px wide: room for ~1000 tiles in a 2048 x 2048 atlas
let atlas = null;

export function getAtlas() {
  if (atlas) return atlas;
  const tiles = new Map();
  let seed = 7;
  const add = (name, fn) => {
    const s0 = seed++ * 7919;
    const hd = paintHD(name, s0);
    if (hd) { tiles.set(name, hd); return; }
    const p = new Painter(s0);
    fn(p);
    tiles.set(name, { canvas: upscale(p.canvas()), painter: p });
  };
  for (const [name, fn] of Object.entries(painters)) add(name, fn);
  // Tiles that only exist at 64px (shaped blocks, building blocks).
  for (const name of Object.keys(HD_PAINTERS)) if (!tiles.has(name)) add(name, null);
  TEAMS.forEach((t, i) => {
    const rgb = hexToRgb(t.hex);
    tiles.set(`fluff_${i}`, paintHDWool(rgb, 900 + i));
    tiles.set(`clay_${i}`, paintHDClay(rgb, 950 + i));
  });
  for (let s = 0; s < 10; s++) add(`crack_${s}`, (p) => paintCrack(p, s));

  const rows = Math.ceil((tiles.size + MOD_SLOTS) / COLS);   // + room for mod tiles
  const W = COLS * TILE, H = Math.pow(2, Math.ceil(Math.log2(rows * TILE)));
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const uvs = new Map();
  let i = 0;
  for (const [name, t] of tiles) {
    const px = (i % COLS) * TILE, py = Math.floor(i / COLS) * TILE;
    ctx.drawImage(t.canvas, px, py);
    // Small inset stops neighbouring tiles bleeding in at grazing angles.
    const e = 0.02;
    uvs.set(name, [(px + e) / W, 1 - (py + TILE - e) / H, (px + TILE - e) / W, 1 - (py + e) / H]);
    t.avg = averageColor(t.painter);
    i++;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  // Mipmaps stop the detailed 64px tiles shimmering in the distance.
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;

  const missing = (name) => { throw new Error(`Unknown texture tile: ${name}`); };
  const cap = Math.floor(H / TILE) * COLS;
  atlas = {
    texture,
    canvas,
    uv: (name) => uvs.get(name) ?? missing(name),
    tile: (name) => (tiles.get(name) ?? missing(name)).canvas,
    avg: (name) => (tiles.get(name) ?? missing(name)).avg,
    has: (name) => tiles.has(name),
    // Paint (or repaint) a 64x64 mod tile into a spare slot. False when full.
    setModTile(name, cv) {
      let slot = modSlots.get(name);
      if (slot == null) { if (i >= cap) return false; slot = i++; modSlots.set(name, slot); }
      const px = (slot % COLS) * TILE, py = Math.floor(slot / COLS) * TILE;
      ctx.clearRect(px, py, TILE, TILE);
      ctx.drawImage(cv, 0, 0, cv.width, cv.height, px, py, TILE, TILE);
      const e = 0.02;
      uvs.set(name, [(px + e) / W, 1 - (py + TILE - e) / H, (px + TILE - e) / W, 1 - (py + e) / H]);
      const d = ctx.getImageData(px, py, TILE, TILE).data;
      tiles.set(name, { canvas: cv, avg: averageColor({ d }) });
      texture.needsUpdate = true;
      return true;
    },
  };
  const modSlots = new Map();
  return atlas;
}

function averageColor(p) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < p.d.length; i += 4) {
    if (p.d[i + 3] < 128) continue;
    r += p.d[i]; g += p.d[i + 1]; b += p.d[i + 2]; n++;
  }
  if (!n) return [200, 230, 255];
  return [r / n, g / n, b / n];
}
