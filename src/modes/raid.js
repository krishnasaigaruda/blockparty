// THE HUNGER GAMES (mode id 'raid'): sixteen players start on stone plinths
// in a ring around the Golden Horn, a domed pavilion and a giant golden horn
// full of the best loot in the middle of a 512 x 512 valley with mountains,
// two rivers, lakes and a sea coast. After a ten second countdown everyone is
// released into a 20 second grace period (no fighting): rush the Horn or run
// for the villages, castles, mines, bunkers, towers, farms, windmills, camps,
// the lighthouse and the rest, linked by roads with plank bridges. Then the
// zone wall closes in, stage by stage, toward a random final circle; outside
// it you take damage. Hunger is on, there are no respawns, and the last one
// standing wins. Twice during the round a supply cache lands in the zone.
import * as THREE from 'three';
import { ICON } from '../ui/icons.js';
import { B, BLOCKS } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';
import { noise2, tree } from '../game/worldgen.js';
import { standable } from '../game/nav.js';
import { esc } from '../game/hud.js';
import { TPS } from '../game/runtime.js';
import { TEAMS } from '../engine/config.js';

const S = 512, C = 256, SEA = 17, G = 22;   // world size, centre, sea level, plaza top block
const SY = 64;
const MK = S / 160;                         // minimap line scale (the HUD map was drawn for a 160 world)
const MAP_NAME = 'Wildwood Reach';
const DROP_T = 10 * TPS;                    // countdown on the plinths
const GRACE_T = 20 * TPS;                   // no fighting
const R0 = 330;                             // first zone radius (covers the whole valley)
// Zone stages: wait `hold` seconds, then shrink to `r` over `shrink` seconds. dmg per second outside.
// Total about 9 minutes from the end of the grace period to the last circle.
const STAGES = [
  { hold: 60, shrink: 60, r: 200, dmg: 1 },
  { hold: 50, shrink: 50, r: 120, dmg: 1 },
  { hold: 45, shrink: 45, r: 70, dmg: 1 },
  { hold: 40, shrink: 35, r: 38, dmg: 2 },
  { hold: 30, shrink: 30, r: 18, dmg: 2 },
  { hold: 25, shrink: 20, r: 8, dmg: 3 },
  { hold: 20, shrink: 20, r: 1.5, dmg: 4 },
];
const FINAL_DMG = 5;
const SUPPLY_AT = [200 * TPS, 390 * TPS];   // fight ticks when supply caches land
const GUN_SCALE = 0.6;                      // guns are hitscan: tone them down against swords

const pickR = (arr) => arr[Math.floor(Math.random() * arr.length)];
const chance = (p) => Math.random() < p;
const between = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const ckey = (x, y, z) => `${x},${y},${z}`;
const fmt = (ticks) => { const s = Math.max(0, Math.ceil(ticks / TPS)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ------------------------------------------------------------ building helpers

const FACE_OF = (dx, dz) => (Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 0 : 1) : (dz > 0 ? 2 : 3));

// Local frame for a structure: u across, v deep, the front (door side) at
// v = 0 looking toward -v. k quarter turns: k0 front faces -z, k1 +x, k2 +z, k3 -x.
class Frame {
  constructor(w, ox, oy, oz, k) { this.w = w; this.ox = ox; this.oy = oy; this.oz = oz; this.k = k & 3; }
  rot(u, v) {
    switch (this.k) {
      case 0: return [u, v];
      case 1: return [-v, u];
      case 2: return [-u, -v];
      default: return [v, -u];
    }
  }
  xz(u, v) { const [a, b] = this.rot(u, v); return [this.ox + a, this.oz + b]; }
  at(u, y, v) { const [x, z] = this.xz(u, v); return { x, y: this.oy + y, z }; }
  put(u, y, v, id) { const [x, z] = this.xz(u, v); this.w.put(x, this.oy + y, z, id); }
  get(u, y, v) { const [x, z] = this.xz(u, v); return this.w.get(x, this.oy + y, z); }
  fill(u0, y0, v0, u1, y1, v1, id) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let v = Math.min(v0, v1); v <= Math.max(v0, v1); v++) for (let u = Math.min(u0, u1); u <= Math.max(u0, u1); u++) this.put(u, y, v, id);
  }
  face(du, dv) { const [a, b] = this.rot(du, dv); return FACE_OF(a, b); }
  // Facing families: stairs climb toward (du, dv); chairs look toward it; ladders' fronts face it.
  stair(u, y, v, du, dv, base = B.STAIRS_STONE) { this.put(u, y, v, base + this.face(du, dv)); }
  chair(u, y, v, du, dv) { this.put(u, y, v, B.CHAIR + this.face(du, dv)); }
  ladder(u, y, v, du, dv) { this.put(u, y, v, B.LADDER + this.face(du, dv)); }
}

// Frame whose footprint (w x d) is centred on (sx, sz) with the front toward (tx, tz).
function frameAt(w, sx, sy, sz, wd, dp, tx, tz) {
  const dx = tx - sx, dz = tz - sz;
  const k = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
  const f = new Frame(w, 0, sy, 0, k);
  const [cx, cz] = f.rot(Math.floor(wd / 2), Math.floor(dp / 2));
  f.ox = sx - cx; f.oz = sz - cz;
  return f;
}

function bbox(f, wd, dp, m = 0) {
  const [x0, z0] = f.xz(0, 0), [x1, z1] = f.xz(wd - 1, dp - 1);
  return { x0: Math.min(x0, x1) - m, z0: Math.min(z0, z1) - m, x1: Math.max(x0, x1) + m, z1: Math.max(z0, z1) + m };
}

// ------------------------------------------------------------ the map

function buildMap(w, rand) {
  const seed = () => Math.floor(rand() * 1e9);
  const n1 = noise2(seed()), n2 = noise2(seed()), n3 = noise2(seed()), n4 = noise2(seed()), n5 = noise2(seed()), n6 = noise2(seed());
  const H = new Int16Array(S * S);
  const TOP = new Uint16Array(S * S);
  const reserved = new Uint8Array(S * S);
  const hAt = (x, z) => H[Math.max(0, Math.min(S - 1, z)) * S + Math.max(0, Math.min(S - 1, x))];
  const chests = [];
  const chestInfo = {};
  const addChest = (x, y, z, tier) => { w.put(x, y, z, B.CHEST); const k = ckey(x, y, z); if (!chestInfo[k]) { chestInfo[k] = tier; chests.push({ x, y, z, key: k, tier }); } };

  // --- water plan: the sea along one side, two rivers, a few lakes
  const coast = Math.floor(rand() * 4);   // 0 west, 1 east, 2 north, 3 south
  const coastD = (x, z) => (coast === 0 ? x : coast === 1 ? S - 1 - x : coast === 2 ? z : S - 1 - z);
  const along = (x, z) => (coast < 2 ? z : x);
  const coastLine = (x, z) => 40 + n4(along(x, z), 7.5, 2, 0.011) * 55;
  const lakes = [];
  for (let tries = 0; tries < 80 && lakes.length < 4; tries++) {
    const a = rand() * Math.PI * 2, rr = 80 + rand() * 130;
    const x = Math.round(C + Math.cos(a) * rr), z = Math.round(C + Math.sin(a) * rr);
    const r = 12 + Math.floor(rand() * 10);
    if (x < 50 || z < 50 || x > S - 51 || z > S - 51 || coastD(x, z) < 110) continue;
    if (lakes.some((l) => Math.hypot(l.x - x, l.z - z) < l.r + r + 55)) continue;
    lakes.push({ x, z, r });
  }
  // Rivers: distance to the nearest river bank (negative = in the water).
  const RD = new Float32Array(S * S).fill(99);
  const rivers = [];
  const ra = rand() * Math.PI;
  for (let i = 0; i < 2; i++) {
    const a = ra + i * (Math.PI / 2 + (rand() - 0.5) * 0.6);
    const dx = Math.cos(a), dz = Math.sin(a), nx = -dz, nz = dx;
    const off = (rand() < 0.5 ? -1 : 1) * (78 + rand() * 50);
    const px0 = C + nx * off, pz0 = C + nz * off;
    const rw = 3 + rand() * 1.6, ph = rand() * 6, f1 = 0.012 + rand() * 0.006;
    rivers.push({ a, off, rw });
    for (let t = -400; t <= 400; t += 0.8) {
      const m = Math.sin(t * f1 + ph) * 11 + n5(t, i * 31.7, 2, 0.02) * 18;
      const px = px0 + dx * t + nx * m, pz = pz0 + dz * t + nz * m;
      if (px < -12 || pz < -12 || px > S + 12 || pz > S + 12) continue;
      const R = rw + 9;
      for (let z = Math.max(0, Math.floor(pz - R)); z <= Math.min(S - 1, Math.ceil(pz + R)); z++) {
        for (let x = Math.max(0, Math.floor(px - R)); x <= Math.min(S - 1, Math.ceil(px + R)); x++) {
          const d = Math.hypot(x + 0.5 - px, z + 0.5 - pz) - rw;
          const i2 = z * S + x;
          if (d < RD[i2]) RD[i2] = d;
        }
      }
    }
  }

  // --- height field
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const i = z * S + x;
    const d = Math.hypot(x - C, z - C);
    let h = 23 + n1(x, z, 4, 0.02) * 10 + n2(x, z, 3, 0.006) * 12 + n5(x, z, 2, 0.0025) * 10;
    let top = B.TURF;
    const rock = n3(x, z, 3, 0.03);
    if (rock > 0.24 && d > 40) { h += (rock - 0.24) * 46; if (rock > 0.3) top = B.STONE; }
    // Mountain ranges away from the middle.
    const ridge = n6(x, z, 4, 0.0045);
    if (ridge > 0.1 && d > 80) { const m = (ridge - 0.1) * 150 * smooth((d - 80) / 60); h += m; if (m > 10) top = B.STONE; }
    // High ground along the three land edges; the fourth falls away to the sea.
    let eLand = 999;
    for (let s = 0; s < 4; s++) if (s !== coast) eLand = Math.min(eLand, s === 0 ? x : s === 1 ? S - 1 - x : s === 2 ? z : S - 1 - z);
    if (eLand < 26) h += (26 - eLand) * (26 - eLand) * 0.05;
    const cd = coastD(x, z), cl = coastLine(x, z);
    if (cd < cl + 34) { const k = smooth((cd - cl) / 34); h = (SEA - 7) * (1 - k) + h * k; }
    // The flat green around the Golden Horn.
    const kc = smooth((d - 24) / 22);
    h = G * (1 - kc) + h * kc;
    let wet = 0;
    for (const l of lakes) {
      if (Math.abs(x - l.x) > l.r * 2.6 || Math.abs(z - l.z) > l.r * 2.6) continue;
      const dl = Math.hypot(x - l.x, z - l.z) / (l.r * (1 + n2(x, z, 2, 0.08) * 0.35));
      if (dl < 1.8) h = Math.min(h, SEA - 4 + (h - SEA + 4) * smooth((dl - 0.55) / 1.1));
      if (dl < 2.2) wet = 1;
    }
    const rd = RD[i];
    if (rd < 8) {
      if (rd < 0) h = Math.min(h, SEA - 2 + Math.max(-2, rd * 0.6));
      else h = Math.min(h, SEA + (h - SEA) * smooth(rd / 8));
      if (rd < 3) wet = 2;
    }
    if (cd < cl + 14) wet = 3;
    h = Math.max(5, Math.min(56, Math.round(h)));
    if (h >= 47 && (top === B.STONE || h >= 50)) top = B.SNOW;
    else if (h >= 40 && top === B.TURF && n3(x, z, 2, 0.08) > 0) top = B.STONE;
    if (h <= SEA + 1 && wet && top !== B.SNOW) top = B.SAND;
    if (h <= SEA) top = wet === 3 ? B.SAND : rd < 0 || wet === 1 ? B.GRAVEL : B.SAND;
    H[i] = h;
    TOP[i] = top;
  }
  const column = (x, z, h, top) => {
    w.put(x, 0, z, B.BEDROCK);
    for (let y = 1; y < h; y++) w.put(x, y, z, y > h - 4 ? (top === B.STONE ? B.STONE : top === B.SAND ? B.SAND : B.LOAM) : B.STONE);
    w.put(x, h, z, top);
    for (let y = h + 1; y < SY; y++) w.put(x, y, z, y <= SEA ? B.WATER : B.AIR);
  };
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    let top = TOP[z * S + x];
    if (top === B.STONE) { const k = rand(); top = k < 0.12 ? B.COBBLE : k < 0.2 ? B.GRAVEL : k < 0.26 ? B.MOSS : B.STONE; TOP[z * S + x] = top; }
    column(x, z, H[z * S + x], top);
  }

  // Flatten a pad for a structure (footprint + blended margin) and reserve it.
  const pad = (bb, margin = 3) => {
    let sum = 0, n = 0;
    for (let z = bb.z0; z <= bb.z1; z++) for (let x = bb.x0; x <= bb.x1; x++) { sum += hAt(x, z); n++; }
    const y = Math.max(SEA + 2, Math.round(sum / Math.max(1, n)));
    for (let z = bb.z0 - margin; z <= bb.z1 + margin; z++) for (let x = bb.x0 - margin; x <= bb.x1 + margin; x++) {
      if (x < 1 || z < 1 || x > S - 2 || z > S - 2) continue;
      const out = Math.max(bb.x0 - x, x - bb.x1, bb.z0 - z, z - bb.z1, 0);
      const h0 = hAt(x, z);
      const h = out === 0 ? y : Math.round(y + (h0 - y) * smooth(out / (margin + 1)));
      const t0 = TOP[z * S + x];
      const top = t0 === B.SAND || t0 === B.GRAVEL || t0 === B.SNOW ? B.TURF : t0 === B.STONE || t0 === B.MOSS || t0 === B.COBBLE ? (out ? t0 : B.TURF) : t0;
      H[z * S + x] = h; TOP[z * S + x] = top;
      column(x, z, h, top);
      reserved[z * S + x] = 1;
    }
    return y;
  };

  // --- the Golden Horn: plaza, domed pavilion, the horn, loot wagons, plinths
  for (let z = C - 31; z <= C + 31; z++) for (let x = C - 31; x <= C + 31; x++) if (Math.hypot(x - C, z - C) <= 30) reserved[z * S + x] = 1;
  for (let z = C - 21; z <= C + 21; z++) for (let x = C - 21; x <= C + 21; x++) {
    const d = Math.hypot(x - C, z - C);
    if (d > 20.5) continue;
    const k = rand();
    let id;
    if (d <= 11.5) {
      id = d > 10.6 ? B.POLISHED : k < 0.07 ? B.MOSS : k < 0.16 ? B.COBBLE : k < 0.22 ? B.STONE : B.STONE_TILES;
      if (Math.abs(d - 7.2) < 0.55) id = B.YELLOW_TRIM;
    } else id = d > 19.6 ? B.POLISHED : k < 0.1 ? B.MOSS : k < 0.35 ? B.COBBLE : k < 0.5 ? B.PATH : B.STONE_TILES;
    w.put(x, G, z, id);
    TOP[z * S + x] = id;
  }
  // Pillars, ring beam and the dome.
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const px = Math.round(C + Math.cos(a) * 6), pz = Math.round(C + Math.sin(a) * 6);
    for (let y = G + 1; y <= G + 6; y++) w.put(px, y, pz, B.PILLAR);
    w.put(px, G + 7, pz, B.YELLOW_TRIM);
  }
  for (let z = C - 8; z <= C + 8; z++) for (let x = C - 8; x <= C + 8; x++) {
    const d = Math.hypot(x - C, z - C);
    if (Math.abs(d - 6.1) < 0.62) w.put(x, G + 7, z, w.get(x, G + 7, z) === B.YELLOW_TRIM ? B.YELLOW_TRIM : B.POLISHED);
    const rib = () => { const ang = Math.atan2(z - C, x - C); const m = ((ang / (Math.PI / 4)) % 1 + 1) % 1; return m < 0.14 || m > 0.86; };
    for (const [y, r0, r1] of [[G + 8, 5.0, 6.7], [G + 9, 3.9, 5.6], [G + 10, 2.5, 4.4], [G + 11, 0, 2.9]]) {
      if (d >= r0 && d < r1) w.put(x, y, z, rib() ? B.GOLD_BLOCK : B.ROOF);
    }
  }
  w.put(C, G + 12, C, B.GOLD_BLOCK);
  w.put(C, G + 13, C, B.LANTERN);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8;
    const bx = Math.round(C + Math.cos(a) * 6.1), bz = Math.round(C + Math.sin(a) * 6.1);
    if (w.get(bx, G + 7, bz)) {
      if (i % 2 === 0) w.put(bx, G + 6, bz, B.LANTERN_HANG);
      else { const ox = Math.round(C + Math.cos(a) * 7.1), oz = Math.round(C + Math.sin(a) * 7.1); if (!w.get(ox, G + 7, oz)) { w.put(ox, G + 7, oz, B.YELLOW_TRIM); for (let k = 1; k <= 3; k++) w.put(ox, G + 7 - k, oz, B.FLUFF + (i % 4 === 1 ? 6 : 3)); } }
    }
  }
  // Dais in the middle with four chests on top and a ring of eight around it.
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.put(C + dx, G + 1, C + dz, B.POLISHED);
  for (const [dx, dz, f] of [[2, 0, 1], [-2, 0, 0], [0, 2, 3], [0, -2, 2]]) w.put(C + dx, G + 1, C + dz, B.STAIRS_STONE + f);
  for (const [dx, dz] of [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]]) w.put(C + dx, G + 1, C + dz, B.SLAB_STONE);
  w.put(C, G + 2, C, B.GOLD_BLOCK);
  w.put(C, G + 3, C, B.LANTERN);
  for (const [dx, dz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) addChest(C + dx, G + 2, C + dz, 3);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8;
    addChest(Math.round(C + Math.cos(a) * 4.2), G + 1, Math.round(C + Math.sin(a) * 4.2), 3);
  }
  // Crates at the plaza diagonals, braziers at the entrances (the horn takes the north one).
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const x = Math.round(C + Math.cos(a) * 9.5), z = Math.round(C + Math.sin(a) * 9.5);
    w.put(x, G + 1, z, B.CRATE); w.put(x + 1, G + 1, z, B.BARREL); w.put(x, G + 1, z + 1, B.CRATE_SMALL); w.put(x, G + 2, z, B.CRATE_SMALL);
    if (i === 3) continue;
    const b = i * Math.PI / 2;
    const bx = Math.round(C + Math.cos(b) * 10.6), bz = Math.round(C + Math.sin(b) * 10.6);
    w.put(bx, G + 1, bz, B.PILLAR); w.put(bx, G + 2, bz, B.LANTERN);
  }
  // The horn: a striped golden horn lying on the plaza, its mouth toward the dome.
  {
    const shell = new Map(), inside = new Set();
    const MZ = C - 11;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const r = 0.7 + 3.8 * Math.pow(1 - t, 1.2);
      const cx = C + 0.5 + Math.sin(t * Math.PI) * 3, cz = MZ + 0.5 - t * 11, cy = G + 0.5 + r + t * t * 7;
      const R = Math.ceil(r + 1);
      for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz);
        const k = `${x},${y},${z}`;
        if (d < r - 0.55) inside.add(k);
        else if (d < r + 0.45 && !shell.has(k)) shell.set(k, t);
      }
    }
    for (const [k, t] of shell) {
      if (inside.has(k)) continue;
      const [x, y, z] = k.split(',').map(Number);
      if (z > MZ || y < G) continue;
      w.put(x, y, z, Math.floor(t * 12) % 2 ? B.YELLOW_TRIM : B.GOLD_BLOCK);
    }
    for (const k of inside) { const [x, y, z] = k.split(',').map(Number); if (z <= MZ && y > G) w.put(x, y, z, B.AIR); }
    for (const t of [0.1, 0.22, 0.34]) {
      const x = Math.floor(C + 0.5 + Math.sin(t * Math.PI) * 3), z = Math.floor(MZ + 0.5 - t * 11);
      let y = G + 8;
      while (y > G && !BLOCKS[w.get(x, y - 1, z)].solid) y--;
      if (w.get(x, y, z) === B.AIR) addChest(x, y, z, 3);
    }
  }
  // Loot wagons on the outer plaza.
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const x = Math.round(C + Math.cos(a) * 15), z = Math.round(C + Math.sin(a) * 15);
    for (let dz = 0; dz <= 2; dz++) for (let dx = 0; dx <= 1; dx++) w.put(x + dx, G + 1, z + dz, B.SLAB_PLANK);
    addChest(x, G + 2, z + 1, 2);
    w.put(x + 1, G + 2, z, B.HAY); w.put(x + 1, G + 2, z + 2, B.BARREL); w.put(x, G + 2, z + 2, B.CRATE_SMALL);
    w.put(x - 1, G + 1, z + 3, B.FENCE); w.put(x - 1, G + 2, z + 3, B.FENCE); w.put(x - 1, G + 3, z + 3, B.LANTERN);
  }
  // Gateways on three axes.
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1]]) {
    const gx = C + ax * 18, gz = C + az * 18;
    for (const s of [-3, 3]) {
      const px = gx + (az ? s : 0), pz = gz + (ax ? s : 0);
      for (let y = G + 1; y <= G + 5; y++) w.put(px, y, pz, B.PILLAR);
    }
    for (let s = -3; s <= 3; s++) w.put(gx + (az ? s : 0), G + 6, gz + (ax ? s : 0), B.YELLOW_TRIM);
    w.put(gx, G + 5, gz, B.LANTERN_HANG);
  }
  // Sixteen plinths in a ring on the grass.
  const spawns = [];
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8 + Math.PI / 16;
    const x = Math.round(C + Math.cos(a) * 24), z = Math.round(C + Math.sin(a) * 24);
    w.put(x, G, z, B.POLISHED);
    w.put(x, G + 1, z, B.PILLAR);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.get(x + dx, G, z + dz) === B.TURF) w.put(x + dx, G, z + dz, B.PATH);
    spawns.push({ x: x + 0.5, y: G + 2, z: z + 0.5, yaw: Math.atan2(-(C - x), -(C - z)), cell: [x, G + 2, z] });
  }

  // --- structures across the valley
  const sites = [];
  const pois = [{ x: C, z: C, y: G + 1, name: 'The Golden Horn' }];
  const occupied = [{ x: C, z: C, r: 31 }];
  const ctx = { hAt, S, SEA };
  const fits = (bb, m = 2) => {
    let lo = 999, hi = -999;
    for (let z = bb.z0 - m; z <= bb.z1 + m; z++) for (let x = bb.x0 - m; x <= bb.x1 + m; x++) {
      if (x < 12 || z < 12 || x > S - 13 || z > S - 13) return false;
      const i = z * S + x;
      if (reserved[i] === 1 || H[i] <= SEA + 1 || RD[i] < 2) return false;
      lo = Math.min(lo, H[i]); hi = Math.max(hi, H[i]);
    }
    return hi - lo <= 10;
  };
  const roomFor = (x, z, r) => occupied.every((o) => Math.hypot(o.x - x, o.z - z) >= o.r + r + 6);
  const build = (kind, x, z, tx = C, tz = C) => {
    const def = BUILD[kind];
    const rad = Math.max(def.W, def.D) / 2 + 2;
    if (!roomFor(x, z, rad)) return null;
    const f0 = frameAt(w, x, 0, z, def.W, def.D, tx, tz);
    const bb = bbox(f0, def.W, def.D, 1);
    if (!fits(bb)) return null;
    const y = pad(bb, 3);
    f0.oy = y;
    const door = def(w, rand, f0, addChest, ctx);
    const s = { x, z, kind, y: y + 1, door: door ?? f0.at(Math.floor(def.W / 2), 1, -1) };
    sites.push(s);
    occupied.push({ x, z, r: rad });
    pois.push({ x: x + 0.5, z: z + 0.5, y: y + 1, name: def.label });
    return s;
  };
  const ringPoint = (lo, hi) => {
    const a = rand() * Math.PI * 2, rr = Math.sqrt(lo * lo + rand() * (hi * hi - lo * lo));
    return [Math.round(C + Math.cos(a) * rr), Math.round(C + Math.sin(a) * rr)];
  };
  const hubs = [];   // path network nodes: standalone sites and village squares
  const VILLAGE_NAMES = ['Millbrook', 'Ashford', 'Thornby', 'Elmstead', 'Fenwick', 'Larkhollow', 'Bramblegate'];
  for (let i = VILLAGE_NAMES.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [VILLAGE_NAMES[i], VILLAGE_NAMES[j]] = [VILLAGE_NAMES[j], VILLAGE_NAMES[i]]; }
  const villages = [];
  const PLAN = [
    ['castle', 2, 110, 215], ['village', 3, 85, 205], ['lighthouse', 1], ['mine', 3, 70, 220], ['windmill', 3, 50, 215],
    ['bunker', 4, 60, 225], ['chapel', 2, 50, 210], ['farm', 3, 45, 215], ['tower', 7, 40, 230], ['camp', 5, 45, 230],
    ['ruin', 6, 45, 230], ['cottage', 5, 40, 225],
  ];
  for (const [kind, count, lo, hi] of PLAN) {
    let made = 0;
    for (let tries = 0; tries < 260 && made < count; tries++) {
      if (kind === 'lighthouse') {
        // On the coast: walk in from the sea edge to the first dry land.
        const t = 80 + Math.floor(rand() * (S - 160));
        for (let cd = 20; cd < 150; cd++) {
          const x = coast === 0 ? cd : coast === 1 ? S - 1 - cd : t, z = coast === 2 ? cd : coast === 3 ? S - 1 - cd : t;
          if (H[z * S + x] <= SEA + 1) continue;
          for (let k = 8; k <= 22 && !made; k += 2) {
            const ix = coast === 0 ? x + k : coast === 1 ? x - k : x, iz = coast === 2 ? z + k : coast === 3 ? z - k : z;
            if (build('lighthouse', ix, iz)) made++;
          }
          break;
        }
        continue;
      }
      const [x, z] = ringPoint(lo, hi);
      if (kind === 'village') {
        if (!roomFor(x, z, 30)) continue;
        const sq = build('market', x, z);
        if (!sq) continue;
        const name = VILLAGE_NAMES[villages.length % VILLAGE_NAMES.length];
        pois[pois.length - 1].name = `${name} Square`;
        const v = { x, z, name, square: sq, homes: [] };
        occupied[occupied.length - 1].r = 9;
        const n = 5 + Math.floor(rand() * 2), a0 = rand() * Math.PI * 2;
        for (let k = 0; k < n; k++) {
          for (let tr = 0; tr < 4; tr++) {
            const a = a0 + (k / n) * Math.PI * 2 + (rand() - 0.5) * 0.4, rr = 16 + rand() * 7 + tr * 2;
            const hx = Math.round(x + Math.cos(a) * rr), hz = Math.round(z + Math.sin(a) * rr);
            const h = build(k === n - 1 && rand() < 0.6 ? 'farm' : 'cottage', hx, hz, x, z);
            if (h) { v.homes.push(h); break; }
          }
        }
        occupied.push({ x, z, r: 30 });
        villages.push(v);
        hubs.push({ x: sq.door.x, z: sq.door.z });
        made++;
        continue;
      }
      const s = build(kind, x, z);
      if (s) { hubs.push({ x: s.door.x, z: s.door.z }); made++; }
    }
  }
  // Docks on every lake, on the shore nearest the middle.
  for (const lake of lakes) {
    const ux = C - lake.x, uz = C - lake.z, ul = Math.hypot(ux, uz) || 1;
    let sx = 0, sz = 0;
    for (let k = 0; k < lake.r * 2; k++) {
      sx = Math.round(lake.x + ux / ul * k); sz = Math.round(lake.z + uz / ul * k);
      if (H[sz * S + sx] > SEA) break;
    }
    const f = new Frame(w, 0, SEA + 1, 0, Math.abs(ux) > Math.abs(uz) ? (ux > 0 ? 1 : 3) : (uz > 0 ? 2 : 0));
    const [ox, oz] = f.rot(2, 0);
    f.ox = sx - ox; f.oz = sz - oz;
    dock(w, rand, f, addChest, H, reserved);
    pois.push({ x: sx + 0.5, z: sz + 0.5, y: SEA + 2, name: 'Dock' });
    const s = { x: sx, z: sz, kind: 'dock', y: SEA + 2, door: f.at(2, 1, -1) };
    sites.push(s);
    hubs.push({ x: s.door.x, z: s.door.z });
  }

  // --- roads: a spanning tree from the Golden Horn through every site, with
  // plank bridges wherever a road crosses water.
  let bridges = 0;
  const deck = (x, z) => {
    if (x < 2 || z < 2 || x > S - 3 || z > S - 3) return;
    const i = z * S + x;
    if (H[i] > SEA) return;
    w.put(x, SEA + 1, z, B.PLANKS);
    if (w.get(x, SEA + 2, z) === B.FENCE || w.get(x, SEA + 3, z) === B.LANTERN) { w.put(x, SEA + 2, z, B.AIR); w.put(x, SEA + 3, z, B.AIR); }
    if ((x + z) % 4 === 0) for (let y = SEA; y > H[i]; y--) w.put(x, y, z, B.LOG_DARK);
    reserved[i] = Math.max(reserved[i], 2);
  };
  const rail = (x, z) => {
    if (x < 2 || z < 2 || x > S - 3 || z > S - 3) return;
    const i = z * S + x;
    if (H[i] > SEA || w.get(x, SEA + 1, z) === B.PLANKS) return;
    w.put(x, SEA + 1, z, B.PLANKS);
    if (w.get(x, SEA + 2, z) === B.AIR) { w.put(x, SEA + 2, z, B.FENCE); if ((x * 7 + z * 13) % 9 === 0) w.put(x, SEA + 3, z, B.LANTERN); }
    reserved[i] = Math.max(reserved[i], 2);
  };
  const road = (ax, az, bx, bz, skip0, skip1) => {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 4) return;
    const ph = rand() * 6, amp = Math.min(6, len * 0.05);
    const nx = -dz / len, nz = dx / len;
    let wet = 0;
    for (let t = skip0; t < len - skip1; t += 0.5) {
      const k = t / len;
      const wob = Math.sin(k * 7 + ph) * amp * Math.sin(k * Math.PI);
      const px = ax + dx * k + nx * wob, pz = az + dz * k + nz * wob;
      const cx = Math.floor(px), cz = Math.floor(pz);
      if (cx < 2 || cz < 2 || cx > S - 3 || cz > S - 3) continue;
      if (H[cz * S + cx] <= SEA) {
        for (let o = -1; o <= 1; o++) deck(Math.floor(px + nx * o), Math.floor(pz + nz * o));
        for (const o of [-2, 2]) rail(Math.floor(px + nx * o), Math.floor(pz + nz * o));
        wet++;
        if (wet === 12) {
          bridges++;
          const x = Math.floor(px + nx * 2), z = Math.floor(pz + nz * 2);
          if (w.get(x, SEA + 1, z) === B.PLANKS && w.get(x, SEA + 2, z) !== B.CHEST) { w.put(x, SEA + 3, z, B.AIR); addChest(x, SEA + 2, z, 1); }
        }
        continue;
      }
      wet = 0;
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1]]) {
        const x = cx + ox, z = cz + oz;
        if (x < 1 || z < 1 || x > S - 2 || z > S - 2) continue;
        const h = hAt(x, z);
        const top = w.get(x, h, z);
        if ((top === B.TURF || top === B.SAND || top === B.SNOW) && w.get(x, h + 1, z) === B.AIR) { w.put(x, h, z, rand() < 0.85 ? B.PATH : B.GRAVEL); reserved[z * S + x] = Math.max(reserved[z * S + x], 2); }
      }
    }
  };
  {
    const nodes = [{ x: C, z: C, hub: true }, ...hubs];
    const inTree = new Uint8Array(nodes.length), best = new Float64Array(nodes.length).fill(Infinity), from = new Int32Array(nodes.length).fill(-1);
    best[0] = 0;
    for (let it = 0; it < nodes.length; it++) {
      let u = -1;
      for (let i = 0; i < nodes.length; i++) if (!inTree[i] && (u < 0 || best[i] < best[u])) u = i;
      inTree[u] = 1;
      if (from[u] >= 0) {
        const a = nodes[from[u]], b = nodes[u];
        road(a.x + 0.5, a.z + 0.5, b.x + 0.5, b.z + 0.5, a.hub ? 21 : 1, b.hub ? 21 : 1);
      }
      for (let i = 0; i < nodes.length; i++) {
        if (inTree[i]) continue;
        const d = Math.hypot(nodes[i].x - nodes[u].x, nodes[i].z - nodes[u].z) * (nodes[u].hub ? 0.8 : 1);
        if (d < best[i]) { best[i] = d; from[i] = u; }
      }
    }
    for (const v of villages) for (const h of v.homes) road(h.door.x + 0.5, h.door.z + 0.5, v.square.door.x + 0.5, v.square.door.z + 0.5, 0, 1);
  }

  // --- trees, boulders, grass and flowers
  const nearLog = (x, y, z) => { for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const id = w.get(x + dx, y, z + dz); if (id === B.OAK_LOG || id === B.LOG || id === B.LOG_DARK) return true; } return false; };
  for (let z = 4; z < S - 4; z++) for (let x = 4; x < S - 4; x++) {
    if (reserved[z * S + x]) continue;
    const h = hAt(x, z);
    const top = w.get(x, h, z);
    if (w.get(x, h + 1, z) !== B.AIR) continue;
    const forest = n4(x, z, 3, 0.025);
    const k = rand();
    if (top === B.TURF) {
      const pt = forest > 0.06 ? 0.075 : forest > -0.05 ? 0.018 : 0.004;
      if (k < pt) {
        if (nearLog(x, h + 1, z)) continue;
        const t = rand();
        const cold = h > 36;
        if (cold || t < 0.12) tree(w, x, h + 1, z, rand, { log: B.LOG_DARK, leaf: B.OAK_LEAF, h: 6 + Math.floor(rand() * 3), big: !cold });
        else if (t < 0.55) tree(w, x, h + 1, z, rand, { log: B.OAK_LOG, leaf: B.OAK_LEAF, h: 4 + Math.floor(rand() * 3) });
        else if (t < 0.78) tree(w, x, h + 1, z, rand, { log: B.LOG, leaf: B.LEAF, h: 5 + Math.floor(rand() * 3) });
        else tree(w, x, h + 1, z, rand, { log: B.LOG, leaf: B.LEAF_AUTUMN, h: 4 + Math.floor(rand() * 2) });
        continue;
      }
      if (k < pt + 0.004) {
        const s = 1 + Math.floor(rand() * 2);
        for (let dy = 0; dy < s; dy++) for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) if (rand() < 0.8 - dy * 0.3) w.put(x + dx, h + 1 + dy, z + dz, rand() < 0.3 ? B.BRICKS_MOSSY : rand() < 0.5 ? B.COBBLE : B.STONE);
        continue;
      }
      const g = rand();
      if (g < (forest > 0.06 ? 0.16 : 0.12)) w.put(x, h + 1, z, forest > 0.06 && rand() < 0.4 ? B.FERN : B.TALL_GRASS);
      else if (g < 0.15) w.put(x, h + 1, z, rand() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
      else if (g < 0.152 && forest > 0.06) w.put(x, h + 1, z, B.MUSHROOM);
      else if (g < 0.158 && forest > 0.0) w.put(x, h + 1, z, B.HEDGE);
    } else if (top === B.SAND && h > SEA && k < 0.01) w.put(x, h + 1, z, B.DEAD_BUSH);
    else if ((top === B.STONE || top === B.COBBLE) && k < 0.02) w.put(x, h + 1, z, B.COBBLE);
  }

  // --- wild chests tucked under trees and beside rocks
  let wild = 0;
  for (let tries = 0; tries < 8000 && wild < 70; tries++) {
    const x = 14 + Math.floor(rand() * (S - 28)), z = 14 + Math.floor(rand() * (S - 28));
    if (reserved[z * S + x] === 1 || Math.hypot(x - C, z - C) < 32) continue;
    const h = hAt(x, z);
    if (h <= SEA) continue;
    const top = w.get(x, h, z);
    if (top !== B.TURF && top !== B.STONE && top !== B.MOSS && top !== B.GRAVEL && top !== B.SNOW) continue;
    const above = w.get(x, h + 1, z);
    if (above !== B.AIR && BLOCKS[above].solid) continue;
    let cover = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const id = w.get(x + dx, h + 1, z + dz); if (BLOCKS[id].solid && id !== B.CHEST) cover++; }
    if (cover < 1 && rand() < 0.75) continue;
    if (chests.some((c) => Math.abs(c.x - x) < 14 && Math.abs(c.z - z) < 14)) continue;
    if (w.get(x, h + 2, z) !== B.AIR) continue;
    addChest(x, h + 1, z, 1);
    wild++;
  }

  // --- invisible wall around the edge of the world
  for (let i = 0; i < S; i++) for (let y = 1; y < SY; y++) {
    for (const [x, z] of [[i, 0], [i, S - 1], [0, i], [S - 1, i]]) if (!BLOCKS[w.get(x, y, z)].solid || y > hAt(x, z)) w.put(x, y, z, B.BARRIER);
  }

  return {
    name: MAP_NAME, spawns, lobby: { x: C + 0.5, y: G + 1, z: C + 13.5, yaw: Math.PI }, chests, chestInfo, sites, pois, lakes, rivers, villages: villages.map((v) => ({ x: v.x, z: v.z, name: v.name })),
    stats: { sites: sites.length, chests: chests.length, wild, bridges, villages: villages.length, lakes: lakes.length },
    voidY: -5, H, center: { x: C, z: C },
  };
}

// --- structures (each returns the door position, or nothing)

function cottage(w, r, f, addChest) {
  const W = 9, D = 7;
  const wall = r() < 0.5 ? B.PLANKS : r() < 0.5 ? B.WHITE_BRICKS : B.TERRACOTTA_BRICKS;
  const roofStair = r() < 0.6 ? B.STAIRS_PLANK : B.STAIRS_STONE;
  f.fill(0, 0, 0, W - 1, 0, D - 1, B.PLANKS_DARK);
  for (let y = 1; y <= 4; y++) for (let v = 0; v < D; v++) for (let u = 0; u < W; u++) {
    const edge = u === 0 || v === 0 || u === W - 1 || v === D - 1;
    const corner = (u === 0 || u === W - 1) && (v === 0 || v === D - 1);
    f.put(u, y, v, corner ? B.OAK_LOG : edge ? (y === 4 ? B.LOG_DARK : wall) : B.AIR);
  }
  for (let y = 5; y <= 9; y++) f.fill(0, y, 0, W - 1, y, D - 1, B.AIR);
  // Gable roof along u, ridge over v = 3.
  for (let k = 0; k <= 3; k++) for (let u = -1; u <= W; u++) {
    f.stair(u, 4 + k, -1 + k, 0, 1, roofStair);
    f.stair(u, 4 + k, D - k, 0, -1, roofStair);
  }
  for (let u = -1; u <= W; u++) f.put(u, 8, 3, B.PLANKS_DARK);
  for (let k = 1; k <= 3; k++) for (let v = k; v <= D - 1 - k; v++) { f.put(0, 4 + k, v, wall); f.put(W - 1, 4 + k, v, wall); }
  f.put(0, 6, 3, B.PANE); f.put(W - 1, 6, 3, B.PANE);
  // Door and windows.
  f.put(4, 1, 0, B.AIR); f.put(4, 2, 0, B.AIR);
  for (const [u, v] of [[2, 0], [6, 0], [2, D - 1], [6, D - 1]]) f.put(u, 2, v, B.PANE);
  f.put(0, 2, 3, B.PANE); f.put(W - 1, 2, 3, B.PANE);
  // Furniture.
  f.put(2, 1, 3, B.TABLE); f.put(2, 1, 4, B.TABLE);
  f.chair(1, 1, 3, 1, 0); f.chair(3, 1, 4, -1, 0); f.chair(1, 1, 4, 1, 0);
  f.put(7, 1, 5, B.SHELF); f.put(6, 1, 5, B.BOOKSHELF);
  f.put(7, 1, 1, B.BARREL); f.put(7, 1, 2, B.CRAFTING);
  f.put(1, 1, 1, B.CRATE_SMALL);
  for (const [u, v] of [[4, 2], [5, 2], [4, 3], [5, 3]]) f.put(u, 1, v, B.CARPET);
  f.put(4, 7, 3, B.LANTERN_HANG);
  addChest(...Object.values(f.at(1, 1, 5)), 1);
  if (r() < 0.35) addChest(...Object.values(f.at(5, 1, 5)), 1);
  // Porch: bushes and a lamp by the door.
  f.put(3, 1, -1, B.HEDGE); f.put(5, 1, -1, B.HEDGE);
  f.put(4, 0, -1, B.PATH);
  f.put(W, 1, -1, B.FENCE); f.put(W, 2, -1, B.FENCE); f.put(W, 3, -1, B.LANTERN);
  return f.at(4, 1, -1);
}
cottage.W = 9; cottage.D = 7; cottage.label = 'Cottage';

function tower(w, r, f, addChest) {
  const W = 5;
  const mat = () => { const k = r(); return k < 0.35 ? B.BRICKS_MOSSY : k < 0.55 ? B.COBBLE : B.BRICKS; };
  f.fill(0, 0, 0, W - 1, 0, W - 1, B.COBBLE);
  for (let y = 1; y <= 12; y++) for (let v = 0; v < W; v++) for (let u = 0; u < W; u++) {
    const edge = u === 0 || v === 0 || u === W - 1 || v === W - 1;
    f.put(u, y, v, edge ? mat() : B.AIR);
  }
  // Crenellations, then knock chunks out of the top for the ruined look.
  for (let v = 0; v < W; v++) for (let u = 0; u < W; u++) {
    const edge = u === 0 || v === 0 || u === W - 1 || v === W - 1;
    if (edge && (u + v) % 2 === 0) f.put(u, 13, v, mat());
  }
  for (let i = 0; i < 7; i++) {
    const u = r() < 0.5 ? (r() < 0.5 ? 0 : W - 1) : 1 + Math.floor(r() * 3);
    const v = u === 0 || u === W - 1 ? Math.floor(r() * W) : (r() < 0.5 ? 0 : W - 1);
    const depth = 1 + Math.floor(r() * 3);
    for (let k = 0; k < depth; k++) f.put(u, 13 - k, v, B.AIR);
  }
  // Floors with a ladder hole, door, arrow slits.
  f.fill(1, 6, 1, 3, 6, 3, B.PLANKS); f.fill(1, 12, 1, 3, 12, 3, B.PLANKS);
  f.put(2, 1, 0, B.AIR); f.put(2, 2, 0, B.AIR);
  for (let y = 1; y <= 12; y++) f.ladder(2, y, 3, 0, -1);
  for (const y of [4, 9]) { f.put(0, y, 2, B.AIR); f.put(W - 1, y, 2, B.AIR); f.put(2, y + 1, W - 1, B.AIR); }
  f.put(1, 7, 1, B.CRATE_SMALL); f.put(3, 7, 1, B.BARREL);
  f.put(1, 5, 1, B.COBWEB); f.put(3, 11, 2, B.COBWEB);
  f.put(1, 1, 2, B.BARREL); f.put(3, 1, 1, B.CRATE);
  addChest(...Object.values(f.at(1, 13, 1)), 2);
  addChest(...Object.values(f.at(3, 7, 2)), 1);
  // Rubble around the base.
  for (let i = 0; i < 10; i++) {
    const u = -2 + Math.floor(r() * (W + 4)), v = -2 + Math.floor(r() * (W + 4));
    if (u >= 0 && u < W && v >= 0 && v < W) continue;
    if (u === 2 && v < 0) continue;
    f.put(u, 1, v, r() < 0.5 ? B.SLAB_STONE : mat());
  }
  return f.at(2, 1, -1);
}
tower.W = 5; tower.D = 5; tower.label = 'Watchtower';

function chapel(w, r, f, addChest) {
  const W = 9, D = 15;
  const mat = () => (r() < 0.4 ? B.BRICKS_MOSSY : r() < 0.6 ? B.COBBLE : B.BRICKS);
  for (let v = 0; v < D; v++) for (let u = 0; u < W; u++) { const k = r(); f.put(u, 0, v, k < 0.1 ? B.MOSS : k < 0.2 ? B.COBBLE : B.STONE_TILES); }
  for (let v = 0; v < D; v++) for (let u = 0; u < W; u++) {
    const edge = u === 0 || v === 0 || u === W - 1 || v === D - 1;
    if (!edge) continue;
    const pil = (u === 0 || u === W - 1) && v % 4 === 0;
    const hgt = pil ? 7 : 2 + Math.floor(r() * 5);
    for (let y = 1; y <= hgt; y++) f.put(u, y, v, pil ? B.PILLAR : mat());
  }
  // Doorway, tall window gaps.
  for (let y = 1; y <= 3; y++) for (const u of [3, 4, 5]) f.put(u, y, 0, B.AIR);
  f.put(3, 4, 0, B.STAIRS_STONE + f.face(1, 0)); f.put(5, 4, 0, B.STAIRS_STONE + f.face(-1, 0)); f.put(4, 4, 0, B.POLISHED);
  for (const v of [2, 6, 10]) for (let y = 2; y <= 4; y++) { f.put(0, y, v, B.AIR); f.put(W - 1, y, v, B.AIR); }
  // What's left of the roof: stone stair rafters over some bays.
  for (let v = 1; v < D - 1; v++) {
    if (r() < 0.45) continue;
    for (let k = 0; k <= 3; k++) { f.stair(k, 7 + k, v, 1, 0); f.stair(W - 1 - k, 7 + k, v, -1, 0); }
    f.put(4, 11, v, B.POLISHED);
  }
  // Pews, altar dais, candles.
  for (const v of [4, 6, 8]) for (const u of [1, 2, 3, 5, 6, 7]) if (r() < 0.85) f.stair(u, 1, v, 0, 1, B.STAIRS_PLANK);
  f.fill(1, 1, 11, 7, 1, 13, B.SLAB_STONE);
  f.put(3, 2, 12, B.POLISHED); f.put(5, 2, 12, B.POLISHED);
  f.put(3, 3, 12, B.LANTERN); f.put(5, 3, 12, B.LANTERN);
  addChest(...Object.values(f.at(4, 2, 12)), 2);
  for (const [u, v] of [[1, 1], [7, 1], [1, 13], [7, 13], [2, 9]]) if (r() < 0.8) f.put(u, r() < 0.5 ? 1 : 2, v, B.COBWEB);
  f.put(1, 1, 9, B.CRATE_SMALL); f.put(7, 1, 3, B.BARREL);
  for (let i = 0; i < 8; i++) { const u = Math.floor(r() * W), v = Math.floor(r() * D); if (f.get(u, 1, v) === B.AIR) f.put(u, 1, v, r() < 0.5 ? B.SLAB_STONE : B.COBBLE); }
  return f.at(4, 1, -1);
}
chapel.W = 9; chapel.D = 15; chapel.label = 'Old Chapel';

function farm(w, r, f, addChest) {
  const W = 15, D = 13;
  // Field: fenced crop rows.
  for (let v = 0; v <= 8; v++) for (let u = 0; u <= 8; u++) {
    const edge = u === 0 || v === 0 || u === 8 || v === 8;
    if (edge) { if (!(v === 0 && u === 4)) f.put(u, 1, v, B.FENCE); continue; }
    f.put(u, 0, v, u % 2 === 0 ? B.PATH : B.LOAM);
    if (u % 2 === 1) { const k = r(); f.put(u, 1, v, k < 0.35 ? B.PUMPKIN : k < 0.55 ? B.MELON : k < 0.75 ? B.TALL_GRASS : B.AIR); }
  }
  // Scarecrow.
  f.put(4, 1, 4, B.FENCE); f.put(4, 2, 4, B.HAY); f.put(4, 3, 4, B.PUMPKIN);
  // Barn.
  const bu = 9, bv = 4, BW = 6, BD = 7;
  for (let y = 0; y <= 4; y++) for (let v = bv; v < bv + BD; v++) for (let u = bu; u < bu + BW; u++) {
    const edge = u === bu || v === bv || u === bu + BW - 1 || v === bv + BD - 1;
    if (y === 0) f.put(u, 0, v, B.PLANKS_DARK);
    else f.put(u, y, v, edge ? ((u === bu || u === bu + BW - 1) && (v === bv || v === bv + BD - 1) ? B.LOG_DARK : B.PLANKS_DARK) : B.AIR);
  }
  for (let k = 0; k <= 3; k++) for (let v = bv - 1; v <= bv + BD; v++) { f.stair(bu - 1 + k, 4 + k, v, 1, 0, B.STAIRS_PLANK); f.stair(bu + BW - k, 4 + k, v, -1, 0, B.STAIRS_PLANK); }
  for (let k = 1; k <= 2; k++) for (let u = bu + k; u <= bu + BW - 1 - k; u++) { f.put(u, 4 + k, bv, B.PLANKS_DARK); f.put(u, 4 + k, bv + BD - 1, B.PLANKS_DARK); }
  for (let y = 1; y <= 3; y++) for (const u of [bu + 2, bu + 3]) f.put(u, y, bv, B.AIR);
  for (const [u, v] of [[bu + 1, bv + 5], [bu + 1, bv + 4], [bu + 4, bv + 5], [bu + 1, bv + 3]]) { f.put(u, 1, v, B.HAY); if (r() < 0.6) f.put(u, 2, v, B.HAY); }
  f.put(bu + 4, 1, bv + 1, B.CRATE); f.put(bu + 4, 1, bv + 2, B.BARREL);
  f.put(bu + 2, 3, bv + 3, B.LANTERN_HANG);
  addChest(...Object.values(f.at(bu + 3, 1, bv + 5)), 1);
  // Hay pile and a water trough outside.
  f.put(10, 1, 1, B.HAY); f.put(11, 1, 1, B.HAY); f.put(10, 2, 1, B.HAY);
  f.put(13, 1, 1, B.BARREL); f.put(13, 1, 2, B.CRATE_SMALL);
  return f.at(4, 1, -1);
}
farm.W = 15; farm.D = 13; farm.label = 'Farmstead';

function camp(w, r, f, addChest) {
  const tent = (u0, v0, col) => {
    for (let v = v0; v < v0 + 4; v++) {
      f.put(u0, 1, v, col); f.put(u0 + 4, 1, v, col);
      f.put(u0 + 1, 2, v, col); f.put(u0 + 3, 2, v, col);
      f.put(u0 + 2, 3, v, col);
    }
    f.put(u0 + 2, 1, v0 + 3, B.FLUFF + 5);
  };
  tent(0, 0, B.FLUFF + 3 + Math.floor(r() * 2) * 3);
  tent(6, 0, B.FLUFF + 1 + Math.floor(r() * 2) * 3);
  addChest(...Object.values(f.at(2, 1, 2)), 1);
  f.put(8, 1, 2, B.CRATE_SMALL); f.put(8, 1, 1, B.ROPE_COIL);
  // Fire pit and log seats.
  for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.put(5 + du, 0, 6 + dv, B.COBBLE);
  f.put(5, 0, 6, B.LANTERN); f.put(5, 1, 6, B.SLAB_STONE);
  f.put(2, 1, 6, B.SLAB_PLANK); f.put(2, 1, 7, B.SLAB_PLANK); f.put(8, 1, 6, B.SLAB_PLANK); f.put(8, 1, 5, B.SLAB_PLANK);
  f.put(0, 1, 7, B.BARREL); f.put(0, 1, 8, B.BARREL); f.put(1, 1, 8, B.CRATE); f.put(10, 1, 8, B.HAY);
  f.put(10, 1, 6, B.FENCE); f.put(10, 2, 6, B.FENCE); f.put(10, 3, 6, B.LANTERN);
  return f.at(5, 1, 9);
}
camp.W = 11; camp.D = 9; camp.label = 'Hunters Camp';

function market(w, r, f, addChest) {
  // Well in the middle.
  const wu = 5, wv = 4;
  for (let dv = 0; dv < 4; dv++) for (let du = 0; du < 4; du++) {
    const edge = du === 0 || dv === 0 || du === 3 || dv === 3;
    f.put(wu + du, 0, wv + dv, edge ? B.COBBLE : B.WATER);
    f.put(wu + du, -1, wv + dv, edge ? B.COBBLE : B.WATER);
    f.put(wu + du, -2, wv + dv, B.COBBLE);
    if (edge) f.put(wu + du, 1, wv + dv, B.SLAB_STONE);
  }
  for (const [du, dv] of [[0, 0], [3, 0], [0, 3], [3, 3]]) { f.put(wu + du, 1, wv + dv, B.FENCE); f.put(wu + du, 2, wv + dv, B.FENCE); }
  f.fill(wu, 3, wv, wu + 3, 3, wv + 3, B.SLAB_PLANK);
  f.put(wu + 1, 2, wv + 1, B.LANTERN_HANG);
  // Stalls with striped awnings.
  const stall = (u0, v0, col, goods) => {
    for (const [du, dv] of [[0, 0], [2, 0], [0, 2], [2, 2]]) { f.put(u0 + du, 1, v0 + dv, B.FENCE); f.put(u0 + du, 2, v0 + dv, B.FENCE); }
    for (let dv = 0; dv <= 2; dv++) for (let du = 0; du <= 2; du++) f.put(u0 + du, 3, v0 + dv, (du + dv) % 2 ? B.FLUFF + 5 : col);
    f.put(u0 + 1, 1, v0, B.TABLE);
    f.put(u0 + 1, 2, v0, goods);
    f.put(u0 + 1, 1, v0 + 2, r() < 0.5 ? B.BARREL : B.CRATE);
  };
  stall(0, 0, B.FLUFF, B.PUMPKIN);
  stall(10, 0, B.FLUFF + 3, B.MELON);
  stall(0, 8, B.FLUFF + 1, B.CRATE_SMALL);
  stall(10, 8, B.FLUFF + 2, B.HAY);
  addChest(...Object.values(f.at(1, 1, 9)), 1);
  for (const [u, v] of [[4, 0], [9, 10], [3, 10]]) f.put(u, 1, v, r() < 0.5 ? B.BARREL : B.CRATE_SMALL);
  for (let v = 0; v < 11; v++) for (let u = 0; u < 13; u++) if (f.get(u, 0, v) === B.TURF && r() < 0.55) f.put(u, 0, v, r() < 0.6 ? B.PATH : B.COBBLE);
  return f.at(6, 1, -1);
}
market.W = 13; market.D = 11; market.label = 'Old Market';

function ruin(w, r, f, addChest) {
  const W = 9;
  const mat = () => (r() < 0.45 ? B.BRICKS_MOSSY : r() < 0.6 ? B.COBBLE : B.STONE);
  for (let v = 0; v < W; v++) for (let u = 0; u < W; u++) {
    const edge = u === 0 || v === 0 || u === W - 1 || v === W - 1;
    if (r() < 0.75) f.put(u, 0, v, r() < 0.5 ? B.STONE_TILES : B.COBBLE);
    if (!edge) continue;
    const hgt = Math.max(0, Math.floor(r() * 5) - (u + v) % 3);
    for (let y = 1; y <= hgt; y++) f.put(u, y, v, mat());
  }
  for (let y = 1; y <= 4; y++) { f.put(4, y, 0, B.AIR); f.put(0, y, 4, B.AIR); }
  // Broken inner wall with an arch, a pillar stump, cobwebs and a hidden chest.
  for (let u = 1; u <= 7; u++) if (u !== 4) for (let y = 1; y <= 1 + Math.floor(r() * 3); y++) f.put(u, y, 5, mat());
  f.put(2, 1, 2, B.PILLAR); f.put(2, 2, 2, B.PILLAR); f.put(6, 1, 2, B.PILLAR);
  f.put(7, 1, 7, B.COBWEB); f.put(1, 2, 7, B.COBWEB);
  addChest(...Object.values(f.at(6, 1, 7)), 2);
  f.put(1, 1, 6, B.BARREL); f.put(7, 1, 6, B.CRATE_SMALL);
  return f.at(4, 1, -1);
}
ruin.W = 9; ruin.D = 9; ruin.label = 'Ruins';

function dock(w, r, f, addChest, H, reserved) {
  // A plank pier out over the lake on posts, a fishing shed at the land end.
  for (let v = -2; v < 11; v++) for (let u = 0; u < 5; u++) {
    const pier = u >= 1 && u <= 3;
    if (v >= 0 && !pier) continue;
    const { x, z } = f.at(u, 0, v);
    if (x < 1 || z < 1 || x >= S - 1 || z >= S - 1) continue;
    reserved[z * S + x] = 1;
    f.put(u, 0, v, B.PLANKS);
    for (let y = -1; y >= -6; y--) { const id = f.get(u, y, v); if (id !== B.WATER && id !== B.AIR) break; if ((u === 1 || u === 3) && v % 3 === 0) f.put(u, y, v, B.LOG_DARK); }
    for (let y = 1; y <= 4; y++) if (f.get(u, y, v) !== B.AIR && !BLOCKS[f.get(u, y, v)].liquid) f.put(u, y, v, B.AIR);
    if (v > 0 && (u === 1 || u === 3) && v % 3 === 0) { f.put(u, 1, v, B.FENCE); }
  }
  f.put(1, 2, 9, B.FENCE); f.put(1, 3, 9, B.LANTERN);
  f.put(3, 1, 10, B.BARREL); f.put(3, 1, 8, B.ROPE_COIL); f.put(1, 1, 7, B.CRATE_SMALL);
  addChest(...Object.values(f.at(2, 1, 10)), 1);
  void H;
}

// A ruined castle: curtain walls with breaches, four corner towers with
// ladders, a gatehouse and a three-storey keep at the back.
function castle(w, r, f, addChest) {
  const W = 25, D = 25;
  const mat = () => { const k = r(); return k < 0.3 ? B.BRICKS_MOSSY : k < 0.5 ? B.COBBLE : k < 0.92 ? B.BRICKS : B.STONE; };
  for (let v = 0; v < D; v++) for (let u = 0; u < W; u++) {
    const k = r();
    f.put(u, 0, v, k < 0.55 ? B.COBBLE : k < 0.75 ? B.GRAVEL : k < 0.9 ? B.STONE_TILES : B.MOSS);
    for (let y = 1; y <= 15; y++) f.put(u, y, v, B.AIR);
  }
  // Curtain walls, two thick, crenellated.
  for (let v = 0; v < D; v++) for (let u = 0; u < W; u++) {
    if (!(u < 2 || v < 2 || u >= W - 2 || v >= D - 2)) continue;
    for (let y = 1; y <= 6; y++) f.put(u, y, v, mat());
    const outer = u === 0 || v === 0 || u === W - 1 || v === D - 1;
    if (outer && (u + v) % 2 === 0) f.put(u, 7, v, mat());
  }
  // Breaches.
  for (let i = 0; i < 5; i++) {
    const side = Math.floor(r() * 4), t = 7 + Math.floor(r() * (W - 14)), wd = 2 + Math.floor(r() * 2), top = 2 + Math.floor(r() * 4);
    for (let s = 0; s < wd; s++) for (let y = top; y <= 7; y++) for (let k = 0; k < 2; k++) {
      const [u, v] = side === 0 ? [t + s, k] : side === 1 ? [k, t + s] : side === 2 ? [W - 1 - k, t + s] : [t + s, D - 1 - k];
      f.put(u, y, v, B.AIR);
    }
    for (let s = 0; s < 3; s++) { const u = 3 + Math.floor(r() * (W - 6)), v = 3 + Math.floor(r() * (D - 6)); if (f.get(u, 1, v) === B.AIR) f.put(u, 1, v, r() < 0.5 ? B.SLAB_STONE : mat()); }
  }
  // Corner towers.
  const towerAt = (u0, v0, loot) => {
    for (let y = 1; y <= 10; y++) for (let v = 0; v < 5; v++) for (let u = 0; u < 5; u++) {
      const edge = u === 0 || v === 0 || u === 4 || v === 4;
      f.put(u0 + u, y, v0 + v, edge ? mat() : B.AIR);
    }
    for (let v = 0; v < 5; v++) for (let u = 0; u < 5; u++) if ((u === 0 || v === 0 || u === 4 || v === 4) && (u + v) % 2 === 0) f.put(u0 + u, 11, v0 + v, mat());
    f.fill(u0 + 1, 5, v0 + 1, u0 + 3, 5, v0 + 3, B.PLANKS);
    f.fill(u0 + 1, 10, v0 + 1, u0 + 3, 10, v0 + 3, B.PLANKS);
    for (let y = 1; y <= 10; y++) f.ladder(u0 + 2, y, v0 + 1, 0, 1);
    // Door toward the courtyard, arrow slits.
    const du = u0 < 12 ? 4 : 0;
    f.put(u0 + du, 1, v0 + 2, B.AIR); f.put(u0 + du, 2, v0 + 2, B.AIR);
    f.put(u0 + 2, 7, v0 + (v0 < 12 ? 0 : 4), B.AIR); f.put(u0 + (u0 < 12 ? 0 : 4), 7, v0 + 2, B.AIR);
    f.put(u0 + 3, 1, v0 + 3, B.BARREL);
    if (loot) addChest(...Object.values(f.at(u0 + 3, 11, v0 + 3)), 2);
    else f.put(u0 + 1, 6, v0 + 3, B.COBWEB);
  };
  towerAt(0, 0, true); towerAt(W - 5, 0, false); towerAt(0, D - 5, false); towerAt(W - 5, D - 5, true);
  // Gatehouse.
  for (let y = 1; y <= 4; y++) for (let u = 11; u <= 13; u++) for (let v = 0; v < 2; v++) f.put(u, y, v, B.AIR);
  for (let u = 10; u <= 14; u++) { f.put(u, 5, 0, B.POLISHED); f.put(u, 8, 0, mat()); f.put(u, 7, 0, mat()); f.put(u, 6, 0, mat()); }
  f.put(11, 4, 0, B.IRON_BARS); f.put(13, 4, 0, B.IRON_BARS);
  f.put(10, 3, -1, B.LANTERN); f.put(14, 3, -1, B.LANTERN);
  // The keep.
  const ku = 8, kv = 13, KW = 9;
  for (let y = 1; y <= 13; y++) for (let v = 0; v < KW; v++) for (let u = 0; u < KW; u++) {
    const edge = u === 0 || v === 0 || u === KW - 1 || v === KW - 1;
    f.put(ku + u, y, kv + v, edge ? mat() : B.AIR);
  }
  for (const y of [5, 9, 13]) f.fill(ku + 1, y, kv + 1, ku + KW - 2, y, kv + KW - 2, B.PLANKS_DARK);
  for (let v = 0; v < KW; v++) for (let u = 0; u < KW; u++) if ((u === 0 || v === 0 || u === KW - 1 || v === KW - 1) && (u + v) % 2 === 0) f.put(ku + u, 14, kv + v, mat());
  for (let y = 1; y <= 13; y++) f.ladder(ku + 4, y, kv + KW - 2, 0, -1);
  f.put(ku + 4, 1, kv, B.AIR); f.put(ku + 4, 2, kv, B.AIR);
  for (const y of [3, 7, 11]) { f.put(ku, y, kv + 4, B.PANE); f.put(ku + KW - 1, y, kv + 4, B.PANE); }
  f.put(ku + 2, 1, kv + 2, B.TABLE); f.chair(ku + 2, 1, kv + 3, 0, -1); f.put(ku + 6, 1, kv + 2, B.BOOKSHELF); f.put(ku + 6, 1, kv + 3, B.BOOKSHELF);
  f.put(ku + 4, 4, kv + 4, B.LANTERN_HANG); f.put(ku + 4, 8, kv + 4, B.LANTERN_HANG);
  addChest(...Object.values(f.at(ku + 2, 1, kv + 6)), 2);
  addChest(...Object.values(f.at(ku + 6, 6, kv + 6)), 2);
  addChest(...Object.values(f.at(ku + 2, 10, kv + 6)), 3);
  f.put(ku + 6, 10, kv + 2, B.CRATE); f.put(ku + 1, 6, kv + 1, B.COBWEB);
  // Courtyard: a well, crates, a training dummy.
  f.put(5, 1, 8, B.CRATE); f.put(5, 1, 9, B.BARREL); f.put(6, 1, 8, B.CRATE_SMALL); f.put(5, 2, 8, B.CRATE_SMALL);
  f.put(19, 1, 8, B.HAY); f.put(19, 2, 8, B.HAY); f.put(18, 1, 8, B.FENCE); f.put(18, 2, 8, B.PUMPKIN);
  addChest(...Object.values(f.at(6, 1, 9)), 1);
  return f.at(12, 1, -1);
}
castle.W = 25; castle.D = 25; castle.label = 'Ruined Castle';

// A striped lighthouse on the coast with a lamp room and gallery.
function lighthouse(w, r, f, addChest) {
  const TOPY = 20;
  for (let y = 0; y <= TOPY; y++) for (let v = 0; v < 7; v++) for (let u = 0; u < 7; u++) {
    const d = Math.hypot(u - 3, v - 3);
    if (d > 3.4) continue;
    if (y === 0) f.put(u, 0, v, B.COBBLE);
    else if (d > 2.3) f.put(u, y, v, Math.floor((y - 1) / 3) % 2 ? B.RED_BRICK : B.WHITE_BRICKS);
    else f.put(u, y, v, B.AIR);
  }
  f.put(3, 1, 0, B.AIR); f.put(3, 2, 0, B.AIR);
  for (let y = 1; y <= TOPY; y++) f.ladder(3, y, 5, 0, -1);
  for (const y of [10, TOPY]) for (let v = 1; v < 6; v++) for (let u = 1; u < 6; u++) if (Math.hypot(u - 3, v - 3) <= 2.3 && !(u === 3 && v === 5)) f.put(u, y, v, B.PLANKS);
  for (const y of [5, 14]) { f.put(0, y, 3, B.PANE); f.put(6, y, 3, B.PANE); }
  // Gallery and lamp room.
  for (let v = -1; v < 8; v++) for (let u = -1; u < 8; u++) {
    const d = Math.hypot(u - 3, v - 3);
    if (d <= 4.4 && d > 2.3) { f.put(u, TOPY, v, B.POLISHED); if (d > 3.4) f.put(u, TOPY + 1, v, B.FENCE); }
  }
  for (let y = TOPY + 1; y <= TOPY + 3; y++) for (let v = 2; v <= 4; v++) for (let u = 2; u <= 4; u++) f.put(u, y, v, u === 3 && v === 3 ? (y === TOPY + 1 ? B.GOLD_BLOCK : B.LANTERN) : B.GLASS);
  for (let v = 0; v < 7; v++) for (let u = 0; u < 7; u++) { const d = Math.hypot(u - 3, v - 3); if (d <= 3.4) f.put(u, TOPY + 4, v, B.ROOF); if (d <= 2) f.put(u, TOPY + 5, v, B.ROOF); }
  f.put(3, TOPY + 6, 3, B.LANTERN);
  addChest(...Object.values(f.at(1, TOPY + 1, 3)), 2);
  addChest(...Object.values(f.at(1, 11, 3)), 1);
  f.put(5, 1, 3, B.BARREL); f.put(1, 1, 2, B.ROPE_COIL);
  return f.at(3, 1, -1);
}
lighthouse.W = 7; lighthouse.D = 7; lighthouse.label = 'Lighthouse';

// Mine: a timber shaft house over a ladder shaft down to a chamber with three
// propped tunnels (rails, lanterns, ore in the walls, a chest at each end).
function mine(w, r, f, addChest, ctx) {
  f.fill(0, 0, 0, 6, 0, 6, B.PLANKS_DARK);
  for (let y = 1; y <= 4; y++) for (let v = 0; v < 7; v++) for (let u = 0; u < 7; u++) {
    const edge = u === 0 || v === 0 || u === 6 || v === 6;
    const corner = (u === 0 || u === 6) && (v === 0 || v === 6);
    f.put(u, y, v, corner ? B.LOG_DARK : edge ? (y === 4 ? B.LOG_DARK : B.PLANKS) : B.AIR);
  }
  f.fill(-1, 5, -1, 7, 5, 7, B.SLAB_PLANK); f.fill(1, 5, 1, 5, 5, 5, B.PLANKS_DARK); f.fill(2, 6, 2, 4, 6, 4, B.SLAB_PLANK);
  f.put(3, 1, 0, B.AIR); f.put(3, 2, 0, B.AIR);
  f.put(1, 2, 0, B.PANE); f.put(5, 2, 0, B.PANE);
  f.put(5, 1, 5, B.BARREL); f.put(5, 1, 4, B.ROPE_COIL); f.put(1, 1, 1, B.CRATE); f.put(5, 1, 1, B.CRAFTING);
  f.put(3, 4, 3, B.LANTERN_HANG);
  addChest(...Object.values(f.at(1, 1, 5)), 1);
  const depth = Math.max(6, Math.min(11, f.oy - 5));
  const y0 = -depth;
  f.put(3, 0, 3, B.AIR);
  for (let y = 0; y >= y0; y--) f.ladder(3, y, 3, 0, -1);
  f.put(3, 1, 4, B.FENCE);
  // Chamber.
  for (let y = y0; y <= y0 + 2; y++) for (let v = 1; v <= 5; v++) for (let u = 1; u <= 5; u++) if (!(u === 3 && v === 3)) f.put(u, y, v, u === 3 && v === 4 ? B.LOG_DARK : B.AIR);
  f.put(1, y0, 1, B.CRATE_SMALL); f.put(5, y0, 1, B.BARREL); f.put(5, y0 + 2, 5, B.LANTERN_HANG);
  const ores = [B.COAL_ORE, B.COAL_ORE, B.IRON_ORE, B.IRON_ORE, B.GOLD_ORE];
  const rich = Math.floor(r() * 3);
  [[1, 0], [-1, 0], [0, 1]].forEach(([du, dv], ti) => {
    const len = 12 + Math.floor(r() * 10);
    const pu = dv, pv = du;
    let s = 3, end = null;
    for (; s <= len; s++) {
      const cu = 3 + du * s, cv = 3 + dv * s;
      const [x, z] = f.xz(cu, cv);
      if (x < 4 || z < 4 || x > S - 5 || z > S - 5 || ctx.hAt(x, z) < f.oy + y0 + 6) break;
      for (let o = -1; o <= 1; o++) for (let y = y0; y <= y0 + 2; y++) f.put(cu + pu * o, y, cv + pv * o, B.AIR);
      f.put(cu, y0, cv, B.RAIL);
      if (s % 4 === 0) {
        for (const o of [-1, 1]) { f.put(cu + pu * o, y0, cv + pv * o, B.LOG_DARK); f.put(cu + pu * o, y0 + 1, cv + pv * o, B.LOG_DARK); f.put(cu + pu * o, y0 + 2, cv + pv * o, B.PLANKS_DARK); }
        f.put(cu, y0 + 2, cv, B.LANTERN_HANG);
      }
      if (r() < 0.35) { const o = r() < 0.5 ? -2 : 2; f.put(cu + pu * o, y0 + Math.floor(r() * 3), cv + pv * o, ores[Math.floor(r() * ores.length)]); }
      end = [cu, cv];
    }
    if (!end) return;
    const [eu, ev] = end;
    addChest(...Object.values(f.at(eu, y0, ev)), ti === rich && r() < 0.5 ? 3 : 2);
    f.put(eu + pu, y0, ev + pv, B.CRATE_SMALL);
  });
  return f.at(3, 1, -1);
}
mine.W = 7; mine.D = 7; mine.label = 'Old Mine';

// Windmill: a stone and plank tower, sails facing the valley, a loft.
function windmill(w, r, f, addChest) {
  for (let y = 0; y <= 9; y++) for (let v = 1; v <= 5; v++) for (let u = 1; u <= 5; u++) {
    const edge = u === 1 || v === 1 || u === 5 || v === 5;
    if (y === 0) f.put(u, 0, v, B.COBBLE);
    else f.put(u, y, v, edge ? (y <= 3 ? B.COBBLE : (u === 1 || u === 5) && (v === 1 || v === 5) ? B.LOG_DARK : B.PLANKS) : B.AIR);
  }
  for (let k = 0; k <= 2; k++) f.fill(1 + k, 10 + k, 1 + k, 5 - k, 10 + k, 5 - k, B.PLANKS_DARK);
  f.put(1, 1, 3, B.AIR); f.put(1, 2, 3, B.AIR);
  f.fill(2, 5, 2, 4, 5, 4, B.PLANKS);
  for (let y = 1; y <= 5; y++) f.ladder(4, y, 4, 0, -1);
  f.put(4, 5, 4, B.LADDER + f.face(0, -1));
  f.put(3, 7, 1, B.PANE); f.put(5, 7, 3, B.PANE);
  // Sails on the front wall.
  const hu = 3, hy = 7;
  f.put(hu, hy, 0, B.LOG_DARK);
  for (let k = 1; k <= 4; k++) {
    f.put(hu, hy + k, 0, B.LOG_DARK); f.put(hu + 1, hy + k, 0, B.FLUFF_WHITE);
    if (hy - k >= 2) { f.put(hu, hy - k, 0, B.LOG_DARK); f.put(hu - 1, hy - k, 0, B.FLUFF_WHITE); }
    f.put(hu + k, hy, 0, B.LOG_DARK); f.put(hu + k, hy - 1, 0, B.FLUFF_WHITE);
    f.put(hu - k, hy, 0, B.LOG_DARK); f.put(hu - k, hy + 1, 0, B.FLUFF_WHITE);
  }
  f.put(2, 1, 2, B.HAY); f.put(2, 1, 4, B.HAY); f.put(2, 2, 4, B.HAY); f.put(4, 1, 2, B.BARREL);
  addChest(...Object.values(f.at(3, 1, 4)), 1);
  if (r() < 0.5) addChest(...Object.values(f.at(2, 6, 2)), 1);
  f.put(0, 1, 2, B.HAY); f.put(0, 1, 4, B.CRATE_SMALL);
  return f.at(0, 1, 3);
}
windmill.W = 7; windmill.D = 7; windmill.label = 'Windmill';

// Bunker: a half-buried concrete room with a stair trench; good loot.
function bunker(w, r, f, addChest) {
  f.fill(0, -3, 0, 8, 2, 8, B.CONCRETE_GRAY);
  for (let v = 0; v < 9; v++) for (let u = 0; u < 9; u++) if ((u === 0 || v === 0 || u === 8 || v === 8) && r() < 0.3) f.put(u, 2, v, B.CONCRETE_LIGHT_GRAY);
  f.fill(1, -2, 1, 7, 0, 7, B.AIR);
  f.put(4, -2, 0, B.AIR); f.put(4, -1, 0, B.AIR);
  f.put(4, -3, -1, B.CONCRETE_GRAY); f.put(4, -2, -1, B.AIR); f.put(4, -1, -1, B.AIR); f.put(4, 0, -1, B.AIR);
  f.stair(4, -2, -2, 0, -1); f.put(4, -1, -2, B.AIR); f.put(4, 0, -2, B.AIR);
  f.stair(4, -1, -3, 0, -1); f.put(4, 0, -3, B.AIR);
  f.put(4, 0, 4, B.LANTERN_HANG);
  f.put(1, -2, 1, B.CRATE_STEEL); f.put(1, -1, 1, B.CRATE_STEEL); f.put(7, -2, 1, B.BARREL); f.put(7, -2, 2, B.BARREL);
  f.put(1, -2, 4, B.TABLE); f.chair(2, -2, 4, -1, 0);
  addChest(...Object.values(f.at(2, -2, 7)), 2);
  addChest(...Object.values(f.at(6, -2, 7)), r() < 0.4 ? 3 : 2);
  f.put(7, 3, 7, B.PIPE_STEEL); f.put(1, 3, 6, B.PIPE_STEEL);
  return f.at(4, 1, -5);
}
bunker.W = 9; bunker.D = 9; bunker.label = 'Old Bunker';

const BUILD = { cottage, tower, farm, chapel, camp, market, ruin, castle, lighthouse, mine, windmill, bunker };

// ------------------------------------------------------------ loot

const PIECES = ['helmet', 'chestplate', 'leggings', 'boots'];
const piece = (mat) => `${mat}_${pickR(PIECES)}`;
const has = (id) => !!getItem(id);

function lootFor(tier) {
  const out = [];
  const add = (id, n = 1) => { if (has(id)) out.push({ id, count: n }); };
  const food = () => add(pickR(['bread', 'bread', 'apple', 'steak', 'melon_slice', 'raw_meat']), between(2, 4));
  if (tier === 1) {
    if (chance(0.7)) add(pickR(['wood_sword', 'wood_sword', 'stone_sword', 'wood_axe', 'stone_axe']));
    if (chance(0.55)) add(piece(chance(0.8) ? 'leather' : 'chain'));
    food();
    if (chance(0.3)) add(pickR(['apple', 'bread', 'melon_slice']), between(1, 3));
    if (chance(0.1)) add('pistol_pip');
    if (chance(0.12)) add('ammo');
    if (chance(0.06)) add(pickR(['speed_potion', 'jump_potion']));
  } else if (tier === 2) {
    add(pickR(['stone_sword', 'stone_sword', 'iron_sword', 'stone_axe', 'iron_axe']));
    add(piece(chance(0.55) ? 'chain' : 'iron'));
    if (chance(0.45)) add(piece(chance(0.6) ? 'leather' : 'chain'));
    food();
    if (chance(0.3)) add(pickR(['pistol_pip', 'pistol_pip', 'smg_buzz', 'sg_barnstormer']));
    if (chance(0.3)) add('ammo');
    if (chance(0.2)) add('golden_apple');
    if (chance(0.12)) add(pickR(['speed_potion', 'jump_potion']));
  } else if (tier === 3) {
    const k = Math.random();
    add(k < 0.15 ? 'diamond_sword' : k < 0.6 ? 'iron_sword' : k < 0.8 ? 'iron_axe' : 'stone_sword');
    add(piece(chance(0.2) ? 'diamond' : 'iron'));
    if (chance(0.55)) add(piece(chance(0.5) ? 'iron' : 'chain'));
    add(pickR(['steak', 'bread', 'apple']), between(2, 4));
    if (chance(0.5)) add(pickR(['ar_trailblazer', 'smg_buzz', 'sg_barnstormer', 'pistol_pip', 'pistol_pip', 'dmr_longhorn']));
    if (chance(0.5)) add('ammo', between(1, 2));
    if (chance(0.35)) add('golden_apple');
    if (chance(0.15)) add(pickR(['speed_potion', 'jump_potion']));
  } else {
    add('diamond_sword');
    add(piece('diamond')); add(piece('diamond'));
    add(pickR(['ar_bulldog', 'dmr_longhorn', 'smg_viper', 'sniper', 'sg_twinfang']));
    add('ammo', 3);
    add('golden_apple', 2);
    add('steak', 3);
    add('speed_potion');
    if (chance(0.25)) add('totem_second_wind');   // the supply cache's rare prize
  }
  if ((tier === 2 && chance(0.015)) || (tier === 3 && chance(0.04))) add('totem_second_wind');   // rare chest find
  return out;
}

function scatter(items) {
  const slots = new Array(27).fill(null);
  for (const it of items) {
    let i = Math.floor(Math.random() * 27), n = 0;
    while (slots[i] && n++ < 30) i = (i + 7) % 27;
    if (!slots[i]) slots[i] = it;
  }
  return slots;
}

// ------------------------------------------------------------ gear helpers

const defenseOf = (s) => getItem(s?.id)?.defense ?? 0;

function autoArmor(g, a) {
  const inv = a.inv;
  if (!inv) return;
  let changed = false;
  for (let i = 0; i < 36; i++) {
    const it = getItem(inv.slots[i]?.id);
    if (!it || it.kind !== 'armor') continue;
    if (it.defense > defenseOf(inv.armor[it.slot])) {
      const old = inv.armor[it.slot];
      inv.armor[it.slot] = { id: it.id, count: 1 };
      inv.slots[i] = old;
      changed = true;
    }
  }
  if (changed) { inv.touch(); g.sendInv(a); }
}

// Rough fighting strength: best weapon + armor + health.
function power(a) {
  const inv = a.inv;
  if (!inv) return a.hp;
  let melee = 1, gun = 0;
  for (const s of inv.slots) {
    const it = getItem(s?.id);
    if (!it) continue;
    if (it.kind === 'sword') melee = Math.max(melee, it.damage);
    else if (it.kind === 'axe') melee = Math.max(melee, 3 + it.tier);
    else if (it.kind === 'gun') gun = Math.max(gun, Math.min(9, it.damage * (it.pellets ?? 1) * 4 / Math.max(2, it.cooldown) * GUN_SCALE * 2));
  }
  let armor = 0;
  for (const s of inv.armor) armor += defenseOf(s);
  return Math.max(melee, gun) * 1.6 + armor * 0.7 + a.hp * 0.45;
}

function players(g) { return [...g.actors.values()].filter((a) => a.kind !== 'mob'); }
function aliveList(g) { return players(g).filter((a) => a.alive && !a.spectator); }

// ------------------------------------------------------------ visuals (every machine)

const PERSON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="4.6" fill="#fff" stroke="#0c0826" stroke-width="2"/><path d="M3.5 22c0-5.2 3.8-8.4 8.5-8.4s8.5 3.2 8.5 8.4z" fill="#fff" stroke="#0c0826" stroke-width="2"/></svg>';

const CSS = `
.rd-vs .va { background: linear-gradient(#ffd27a, #e0902a) !important; }
.rd-vs .vb { background: linear-gradient(#c97aff, #7a3ad8) !important; }
.rd-vs .ico { width: 24px; height: 24px; }
.rd-vs .vt small { font-size: 12px; -webkit-text-stroke: 3px #0c0826; margin-right: 4px; color: #ffd23f; }
.rd-map { position: relative; width: 150px; height: 150px; margin: 2px auto 6px; border: 3px solid #0c0826; border-radius: 10px; overflow: hidden; background-size: 100% 100%; image-rendering: pixelated; box-shadow: 0 3px 0 #0c0826; }
.rd-map svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.rd-storm { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .4s; background: radial-gradient(ellipse at center, rgba(120,40,200,0) 35%, rgba(120,40,200,.55) 100%); box-shadow: inset 0 0 120px rgba(170,60,255,.65); }
.rd-storm.on { opacity: 1; animation: rdpulse 1.1s ease-in-out infinite; }
@keyframes rdpulse { 50% { opacity: .65; } }
.rd-bad { color: #ff6b8a !important; }
`;

function ensureStyle(mapURL) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('rd-style');
  if (!el) { el = document.createElement('style'); el.id = 'rd-style'; document.head.appendChild(el); }
  el.textContent = CSS + (mapURL ? `.rd-map { background-image: url(${mapURL}); }` : '');
}

// Top-down picture of the valley for the HUD map.
const MAP_COLORS = {
  [B.TURF]: [104, 176, 72], [B.SAND]: [226, 208, 140], [B.STONE]: [142, 142, 150], [B.COBBLE]: [124, 124, 132], [B.GRAVEL]: [136, 128, 122],
  [B.MOSS]: [86, 148, 64], [B.WATER]: [64, 128, 214], [B.OAK_LEAF]: [56, 124, 50], [B.LEAF]: [96, 156, 72], [B.LEAF_AUTUMN]: [214, 124, 52],
  [B.PATH]: [176, 144, 96], [B.PLANKS]: [180, 138, 86], [B.PLANKS_DARK]: [112, 82, 52], [B.ROOF]: [186, 72, 60], [B.GOLD_BLOCK]: [255, 210, 70],
  [B.SNOW]: [240, 244, 250], [B.WHITE_BRICKS]: [230, 228, 220], [B.RED_BRICK]: [180, 70, 60], [B.BRICKS]: [150, 110, 96], [B.BRICKS_MOSSY]: [110, 130, 90],
  [B.STONE_TILES]: [176, 176, 186], [B.POLISHED]: [196, 196, 204], [B.YELLOW_TRIM]: [255, 200, 70], [B.LOAM]: [128, 92, 62], [B.HAY]: [220, 190, 80],
};
function mapPicture(w) {
  try {
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const x2 = cv.getContext('2d');
    const img = x2.createImageData(S, S);
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      let y = SY - 1, id = 0;
      for (; y > 0; y--) { id = w.get(x, y, z); if (id && id !== B.BARRIER && BLOCKS[id].render !== 'cross') break; }
      let c = MAP_COLORS[id];
      if (!c) { const b = BLOCKS[id]; c = b?.liquid ? [64, 128, 214] : b?.render === 'shape' ? [150, 110, 70] : [150, 140, 130]; }
      const sh = 0.72 + Math.max(0, Math.min(1, (y - 10) / 44)) * 0.4;
      const i = (z * S + x) * 4;
      img.data[i] = Math.min(255, c[0] * sh); img.data[i + 1] = Math.min(255, c[1] * sh); img.data[i + 2] = Math.min(255, c[2] * sh); img.data[i + 3] = 255;
    }
    x2.putImageData(img, 0, 0);
    return cv.toDataURL();
  } catch { return ''; }
}

function stripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  x.fillStyle = 'rgba(180,80,255,0.55)';
  x.fillRect(0, 0, 64, 64);
  x.strokeStyle = 'rgba(255,170,255,0.9)';
  x.lineWidth = 9;
  for (let i = -64; i < 128; i += 22) { x.beginPath(); x.moveTo(i, 64); x.lineTo(i + 64, 0); x.stroke(); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  return t;
}

// Per-machine visual state: the zone wall, storm overlay, supply beam.
function fxState(g) {
  if (g.rdFx) return g.rdFx;
  const st = g.rdFx = { zone: { cx: C, cz: C, r: R0, nx: C, nz: C, nr: STAGES[0].r, shrink: 0 }, wall: null, tex: null, overlay: null, beam: null, t: 0 };
  g.frameHooks.push((dt) => frameFx(g, dt));
  return st;
}

function frameFx(g, dt) {
  const st = g.rdFx;
  if (!st || g.disposed) return;
  st.t += dt;
  const z = st.zone;
  if (!st.wall) {
    st.tex = stripeTexture();
    const mat = new THREE.MeshBasicMaterial({ map: st.tex, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, fog: true });
    st.wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 72, 160, 1, true), mat);
    st.wall.position.y = 32;
    st.wall.renderOrder = 6;
    g.fx.add(st.wall);
  }
  st.wall.position.x = z.cx; st.wall.position.z = z.cz;
  st.wall.scale.set(Math.max(0.5, z.r), 1, Math.max(0.5, z.r));
  st.tex.repeat.set(Math.max(1, Math.round(z.r * Math.PI * 2 / 7)), 8);
  st.tex.offset.x = (st.t * 0.12) % 1;
  st.tex.offset.y = (st.t * 0.05) % 1;
  // Storm overlay when the camera's player is outside.
  const me = g.me;
  if (me && g.ctx?.root) {
    if (!st.overlay || !st.overlay.isConnected) { st.overlay = document.createElement('div'); st.overlay.className = 'rd-storm'; g.ctx.root.prepend(st.overlay); }
    const out = me.alive && !me.spectator && Math.hypot(me.body.pos.x - z.cx, me.body.pos.z - z.cz) > z.r;
    st.overlay.classList.toggle('on', !!out && g.state === 'playing');
  }
  if (st.beam) {
    st.beam.material.opacity = 0.35 + Math.sin(st.t * 5) * 0.15;
    st.beam.rotation.y += dt * 0.8;
  }
}

function setBeam(g, at) {
  const st = fxState(g);
  if (st.beam) { g.fx.remove(st.beam); st.beam.geometry.dispose(); st.beam.material.dispose(); st.beam = null; }
  if (!at) return;
  st.beam = new THREE.Mesh(new THREE.BoxGeometry(0.7, 60, 0.7), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  st.beam.position.set(at.x + 0.5, at.y + 30, at.z + 0.5);
  g.fx.add(st.beam);
}

// ------------------------------------------------------------ zone (host)

function newZone() {
  const z = { cx: C, cz: C, r: R0, nx: C, nz: C, nr: STAGES[0].r, stage: 0, state: 'hold', t: 0, from: null };
  pickNext(z);
  return z;
}

function pickNext(z) {
  const st = STAGES[z.stage];
  if (!st) { z.nx = z.cx; z.nz = z.cz; z.nr = z.r; return; }
  const nr = st.r;
  const room = Math.max(0, z.r - nr) * (z.stage === 0 ? 0.3 : 0.5);
  for (let i = 0; i < 20; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * room;
    const nx = z.cx + Math.cos(a) * d, nz = z.cz + Math.sin(a) * d;
    if (nx - nr < 6 || nz - nr < 6 || nx + nr > S - 6 || nz + nr > S - 6) { if (i < 19) continue; }
    z.nx = nx; z.nz = nz; z.nr = nr;
    return;
  }
}

function zoneMsg(z) { return { k: 'rd_zone', z: [+z.cx.toFixed(2), +z.cz.toFixed(2), +z.r.toFixed(2), +z.nx.toFixed(2), +z.nz.toFixed(2), +z.nr.toFixed(2), z.state === 'shrink' ? 1 : 0] }; }

function zoneTick(g) {
  const d = g.data, z = d.z;
  z.t++;
  const st = STAGES[z.stage];
  if (!st) return;
  if (z.state === 'hold') {
    const left = st.hold * TPS - z.t;
    if (left === 10 * TPS) g.fxAll({ k: 'callout', html: '<b>THE ZONE CLOSES IN 10 SECONDS</b>' });
    if (left <= 0) {
      z.state = 'shrink'; z.t = 0; z.from = { cx: z.cx, cz: z.cz, r: z.r };
      g.fxAll({ k: 'callout', html: `<b style="color:#d68aff">THE ZONE IS CLOSING</b> <i>get inside the circle</i>` });
      g.sound('roar');
      g.fxAll(zoneMsg(z));
    }
    return;
  }
  const k = Math.min(1, z.t / (st.shrink * TPS));
  const e = k * k * (3 - 2 * k) * 0.25 + k * 0.75;
  z.cx = z.from.cx + (z.nx - z.from.cx) * e;
  z.cz = z.from.cz + (z.nz - z.from.cz) * e;
  z.r = z.from.r + (z.nr - z.from.r) * e;
  if (k >= 1) {
    z.stage++; z.state = 'hold'; z.t = 0;
    pickNext(z);
    g.fxAll({ k: 'callout', html: z.stage >= STAGES.length ? '<b style="color:#d68aff">FINAL ZONE</b> <i>fight!</i>' : `<b>ZONE ${z.stage + 1}</b> <i>the next circle is on your map</i>` });
  }
  if (z.t % 10 === 0 || k >= 1) g.fxAll(zoneMsg(z));
}

const zoneDmg = (z) => (STAGES[z.stage]?.dmg ?? FINAL_DMG);

// ------------------------------------------------------------ the mode

export default {
  id: 'raid',
  name: 'The Hunger Games',   // id stays 'raid' (saved stats); the open-world mode is 'openraid'
  world: { size: [S, SY, S], sky: 'day', fog: [70, 200] },
  players: 24,          // 24 tributes
  minPlayers: 2,
  refillBots: false,
  music: 'raid',
  rules: { build: false, pvp: true, fall: true, hunger: true, regen: true, respawn: false, dropOnDeath: true, armorSlots: true, hpBar: false, lateJoin: false, voidY: -5, killBadge: true, showNames: true },

  generate(w, rand, ctx = {}) {
    this.teamSize = Number(ctx.game?.opts?.teamSize) || 1;   // 1 solo, 2 duos, 4 squads
    const map = buildMap(w, rand);
    const g = ctx.game;
    if (g && typeof document !== 'undefined') {
      ensureStyle(mapPicture(w));
      fxState(g);
    }
    return map;
  },

  setup(g) {
    const list = players(g);
    g.data = { phase: 'drop', t: DROP_T, ft: 0, z: newZone(), start: list.length, called: new Set(), supply: null };
    const order = [...g.map.spawns.keys()];
    // Spread players around the ring when it isn't full.
    const step = list.length ? Math.max(1, Math.floor(16 / list.length)) : 1;
    list.forEach((a, i) => {
      const ts = this.teamSize ?? 1;
      const sp = ts > 1 ? g.map.spawns[order[(Math.floor(i / ts) * Math.max(1, Math.floor(16 / Math.ceil(list.length / ts))) + i % ts) % 16]] : g.map.spawns[order[(i * step + Math.floor(i * step / 16)) % 16]];
      a.team = (this.teamSize ?? 1) > 1 ? Math.floor(i / this.teamSize) % TEAMS.length : -1;
      a.maxHp = 20; a.hp = 20; a.food = 20; a.saturation = 5; a.alive = true; a.spectator = false; a.hidden = false; a.score = 0;
      a.speedMul = 0; a.jumpBoost = 0;
      a.data.rd = null;
      a.data.plinth = sp;
      g.clearInventory(a);
      g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
      g.syncMe(a);
      g.updateActor(a);
    });
    g.title(null, MAP_NAME.toUpperCase(), 'Loot fast, stay inside the zone, be the last one standing', 3.5, '#ffd23f');
    g.action(null, 'The Golden Horn in the middle has the best loot; castles, bunkers and mines are worth the trip. Right-click chests to open them', 6);
    g.fxAll(zoneMsg(g.data.z));
  },

  tick(g) {
    const d = g.data;
    if (!d || d.phase === 'over') return;
    if (d.phase === 'drop') {
      d.t--;
      for (const a of aliveList(g)) {
        const sp = a.data.plinth;
        if (sp && Math.hypot(a.body.pos.x - sp.x, a.body.pos.z - sp.z) > 0.6) g.teleport(a, sp.x, sp.y, sp.z);
      }
      if (d.t % TPS === 0 && d.t > 0 && d.t <= 5 * TPS) { g.sound('tick'); g.title(null, String(d.t / TPS), '', 0.9, '#ffd23f'); }
      if (d.t <= 0) {
        d.phase = 'grace'; d.t = GRACE_T;
        for (const a of aliveList(g)) { a.speedMul = 1; g.syncMe(a); a.invuln = 0; }
        g.title(null, 'GO!', 'Grace period: 20 seconds without fighting', 2.2, '#7cf7ff');
        g.sound('go');
      }
      return;
    }
    if (d.phase === 'grace') {
      d.t--;
      if (d.t % TPS === 0 && d.t > 0 && d.t <= 5 * TPS) g.sound('tick');
      if (d.t <= 0) {
        d.phase = 'fight';
        g.title(null, 'FIGHT!', 'Grace period is over', 2, '#ff6b5a');
        g.fxAll({ k: 'music', name: 'boss' });
        g.sound('roar');
      }
      this.checkWin(g);
      return;
    }
    // Fight.
    d.ft++;
    zoneTick(g);
    const z = d.z;
    if (g.tickN % TPS === 0) {
      for (const a of aliveList(g)) {
        const out = Math.hypot(a.body.pos.x - z.cx, a.body.pos.z - z.cz) - z.r;
        if (out <= 0) continue;
        const by = a.lastHurtBy && g.tickN - a.lastHurtAt < 5 * TPS && a.lastHurtBy !== a ? a.lastHurtBy : null;
        g.damage(a, zoneDmg(z), 'zone', by);
        if (a.human && a.alive) g.action(a, `<b style="color:#e08aff">You are outside the zone!</b> Run ${Math.ceil(out)}m toward the circle`, 1.1);
      }
    }
    // Supply cache.
    if (SUPPLY_AT.includes(d.ft)) this.dropSupply(g);
    if (d.supply && !d.supply.done) {
      const s = d.supply;
      if (g.tickN % 15 === 0) g.fxAll({ k: 'burst', x: s.x + 0.5, y: s.y + 1.2, z: s.z + 0.5, rgb: [255, 220, 90], n: 6, o: { spread: 0.4, speed: 2 } });
      const slots = g.chests.get(s.key);
      if (slots && slots.every((x) => !x)) { s.done = true; g.fxAll({ k: 'rd_beam', at: null }); }
    }
    const left = aliveList(g).length;
    for (const n of [10, 5, 3, 2]) if (left === n && !d.called.has(n) && d.start > n) { d.called.add(n); g.fxAll({ k: 'callout', html: `<b>${n} PLAYERS LEFT</b>` }); }
    // Score: survival points every 20 seconds.
    if (d.ft % (20 * TPS) === 0) for (const a of aliveList(g)) a.score += 2;
    this.checkWin(g);
  },

  dropSupply(g) {
    const z = g.data.z;
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * Math.max(4, Math.min(z.r, z.nr + 10) * 0.7);
      const x = Math.floor(z.cx + Math.cos(a) * rr), zz = Math.floor(z.cz + Math.sin(a) * rr);
      if (x < 4 || zz < 4 || x > S - 5 || zz > S - 5) continue;
      const y = g.world.surface(x, zz, SY - 2);
      const below = BLOCKS[g.world.get(x, y - 1, zz)];
      if (y <= SEA + 1 || below.liquid || below.render === 'cutout' || below.render === 'shape') continue;
      if (g.world.get(x, y, zz) !== B.AIR && BLOCKS[g.world.get(x, y, zz)].solid) continue;
      if (g.world.get(x, y + 1, zz) !== B.AIR) continue;
      const key = ckey(x, y, zz);
      g.world.set(x, y, zz, B.CHEST);
      g.broadcastBlock(x, y, zz);
      g.map.chestInfo[key] = 4;
      g.map.chests.push({ x, y, z: zz, key, tier: 4 });
      g.chests.delete(key);
      g.data.supply = { x, y, z: zz, key, done: false };
      g.fxAll({ k: 'boom', x: x + 0.5, y: y + 0.5, z: zz + 0.5 });
      g.fxAll({ k: 'rd_beam', at: { x, y, z: zz } });
      g.title(null, 'SUPPLY CACHE', 'A crate of top loot landed in the zone. Follow the golden beam', 3, '#ffd23f');
      g.sound('levelup');
      return;
    }
  },

  checkWin(g) {
    const d = g.data;
    if (d.phase === 'over' || d.phase === 'drop') return;
    const alive = aliveList(g);
    if ((this.teamSize ?? 1) > 1) {
      if (new Set(alive.map((a) => a.team)).size > 1 || d.start < 2) return;
      const team = alive[0]?.team;
      return this.finish(g, alive[0] ?? null, team == null ? [] : players(g).filter((a) => a.team === team));
    }
    if (alive.length > 1 || d.start < 2) return;
    this.finish(g, alive[0] ?? null);
  },

  finish(g, winner, squad = null) {
    const d = g.data;
    if (d.phase === 'over') return;
    d.phase = 'over';
    if (squad?.length) {
      for (const a of squad) a.score += 40;
      const T = TEAMS[squad[0].team];
      g.fxAll({ k: 'rd_beam', at: null });
      g.end({ winners: squad, winTitle: 'LAST SQUAD STANDING!', loseTitle: `${T.name.toUpperCase()} SQUAD WINS`, text: squad.map((a) => a.name).slice(0, 4).join(', ') });
      return;
    }
    if (winner) winner.score += 40;
    g.fxAll({ k: 'rd_beam', at: null });
    for (const a of players(g)) if (a.human) g.tell(a, `${a === winner ? '<b>Victory!</b> ' : ''}${a.kills} elimination${a.kills === 1 ? '' : 's'} · score <b>${Math.round(a.score)}</b>`);
    g.end({
      winners: winner ? [winner] : [],
      winTitle: 'LAST ONE STANDING!',
      loseTitle: winner ? `${String(winner.name).toUpperCase()} WINS` : 'NOBODY SURVIVED',
      text: winner ? `${winner.name} won the raid with ${winner.kills} elimination${winner.kills === 1 ? '' : 's'}` : 'The zone took everyone',
    });
  },

  isEnemy(g, a, b) { return g.data?.phase === 'fight' && a !== b && b.alive && !b.spectator && a.kind !== 'mob' && b.kind !== 'mob' && (a.team < 0 || a.team !== b.team); },

  onHit(g, a, t, dmg, o) {
    if (g.data?.phase !== 'fight') return false;
    // Bot-on-bot fights run a little longer so a lobby of bots doesn't wipe
    // itself out in the first minute (players hit and get hit normally).
    const k = a.kind === 'bot' && t.kind === 'bot' ? (g.data.ft < 60 * TPS ? 0.5 : 0.7) : 1;
    return (o.gun ? dmg * GUN_SCALE : dmg) * k;
  },

  onDeath(g, t, by) {
    const d = g.data;
    if (!d) return { respawn: false };
    const left = aliveList(g).length;
    const place = left + 1;
    if (by && by !== t) { by.score += 10; if (by.human) g.action(by, `<b style="color:#ffd23f">${esc(t.name)}</b> eliminated · ${left} left`, 2.5); }
    t.score += Math.max(0, 16 - place);
    if (t.human) g.title(t, 'ELIMINATED', `You placed <b>#${place}</b> of ${d.start}${by && by !== t ? ` · by ${esc(by.name)}` : ''}`, 4, '#ff6b5a');
    g.fxAll({ k: 'sound', name: 'kill', at: { x: t.body.pos.x, y: t.body.pos.y, z: t.body.pos.z }, r: 40 });
    return { respawn: false };
  },

  onJoin(g, a) {
    const d = g.data;
    if (!d) return;
    if (d.phase !== 'drop') { a.alive = false; g.setSpectator(a, true); if (a.human) g.title(a, 'RAID IN PROGRESS', 'You are spectating this round', 3, '#ffd23f'); return; }
    const taken = new Set(aliveList(g).map((x) => x.data.plinth));
    const sp = g.map.spawns.find((s) => !taken.has(s)) ?? g.map.spawns[0];
    a.data.plinth = sp;
    a.team = -1; a.maxHp = 20; a.hp = 20; a.food = 20; a.speedMul = 0;
    g.clearInventory(a);
    g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
    g.syncMe(a);
    d.start++;
  },

  onLeave(g) { if (g.data && g.data.phase !== 'over') this.checkWin(g); },

  joinSpawn(g) { return g.map.lobby; },
  spawnPoint(g) { return g.map.lobby; },

  fillChest(g, key) { return scatter(lootFor(g.map.chestInfo?.[key] ?? 1)); },

  onFx(g, fx) {
    if (fx.k === 'rd_zone') {
      const st = fxState(g);
      const [cx, cz, r, nx, nz, nr, sh] = fx.z;
      Object.assign(st.zone, { cx, cz, r, nx, nz, nr, shrink: sh });
    } else if (fx.k === 'rd_beam') setBeam(g, fx.at);
  },

  dispose(g) {
    const st = g.rdFx;
    if (!st) return;
    if (st.wall) { g.fx?.remove(st.wall); st.wall.geometry.dispose(); st.wall.material.dispose(); st.tex?.dispose(); }
    if (st.beam) { g.fx?.remove(st.beam); st.beam.geometry.dispose(); st.beam.material.dispose(); }
    st.overlay?.remove();
    g.rdFx = null;
  },

  // ---------------------------------------------------------------- HUD

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const z = d.z;
    const alive = aliveList(g).length;
    let banner = '', boss = null, time = '';
    if (d.phase === 'drop') {
      banner = `<div class="start-banner">RAID STARTS IN <b>${Math.ceil(d.t / TPS)}s</b></div>`;
      time = `${ICON.timer}${Math.ceil(d.t / TPS)}`;
    } else if (d.phase === 'grace') {
      time = `${ICON.timer}${Math.ceil(d.t / TPS)}`;
      boss = { name: `GRACE PERIOD ${Math.ceil(d.t / TPS)}s`, frac: d.t / GRACE_T };
    } else {
      const st = STAGES[z.stage];
      if (!st) { time = 'FINAL'; boss = { name: 'FINAL ZONE · LAST ONE STANDING WINS', frac: 1 }; }
      else if (z.state === 'hold') { const left = st.hold * TPS - z.t; time = `<small>ZONE</small>${fmt(left)}`; boss = { name: `ZONE ${z.stage + 1} CLOSES IN ${fmt(left)}`, frac: left / (st.hold * TPS) }; }
      else { const left = st.shrink * TPS - z.t; time = `<small>ZONE</small>${fmt(left)}`; boss = { name: 'THE ZONE IS CLOSING', frac: left / (st.shrink * TPS) }; }
    }
    const objective = banner + `<div class="vs rd-vs"><div class="va">${PERSON}${alive}</div><div class="vt">${time}</div><div class="vb">${ICON.skull}${a.kills}</div></div>`;
    // Map: current zone, next zone, supply, me.
    const p = a.body.pos;
    const fixed = (v) => v.toFixed(1);
    const ar = `<g transform="translate(${fixed(p.x)} ${fixed(p.z)}) rotate(${(-a.yaw * 180 / Math.PI).toFixed(0)}) scale(${MK})"><path d="M0 -7 L5 5 L0 2 L-5 5 Z" fill="#fff" stroke="#0c0826" stroke-width="1.6"/></g>`;
    const showNext = d.phase === 'fight' && STAGES[z.stage];
    const sup = d.supply && !d.supply.done ? `<rect x="${d.supply.x - 3 * MK}" y="${d.supply.z - 3 * MK}" width="${6 * MK}" height="${6 * MK}" fill="#ffd23f" stroke="#0c0826" stroke-width="${1.4 * MK}" transform="rotate(45 ${d.supply.x} ${d.supply.z})"/>` : '';
    const svg = `<svg viewBox="0 0 ${S} ${S}"><path d="M0 0H${S}V${S}H0Z M${fixed(z.cx - z.r)} ${fixed(z.cz)} a${fixed(z.r)} ${fixed(z.r)} 0 1 0 ${fixed(z.r * 2)} 0 a${fixed(z.r)} ${fixed(z.r)} 0 1 0 ${fixed(-z.r * 2)} 0Z" fill="rgba(130,40,210,.45)" fill-rule="evenodd"/>`
      + `<circle cx="${fixed(z.cx)}" cy="${fixed(z.cz)}" r="${fixed(z.r)}" fill="none" stroke="#e08aff" stroke-width="${2.4 * MK}"/>`
      + (showNext ? `<circle cx="${fixed(z.nx)}" cy="${fixed(z.nz)}" r="${fixed(z.nr)}" fill="none" stroke="#fff" stroke-width="${1.6 * MK}" stroke-dasharray="${4 * MK} ${3 * MK}"/>` : '')
      + `<circle cx="${C}" cy="${C}" r="${3 * MK}" fill="#ffd23f" stroke="#0c0826" stroke-width="${1.2 * MK}"/>` + sup + (a.alive ? ar : '') + '</svg>';
    const out = Math.hypot(p.x - z.cx, p.z - z.cz) - z.r;
    const status = !a.alive ? '<b>Spectating</b>' : d.phase !== 'fight' ? '<b>Safe</b>' : out > 0 ? `<b class="rd-bad">OUTSIDE ${Math.ceil(out)}m</b>` : '<b>Inside</b>';
    return {
      objective, boss,
      board: {
        title: MAP_NAME.toUpperCase(),
        rows: [
          `<div class="rd-map">${svg}</div>`,
          `Alive <b>${alive} / ${d.start}</b>`,
          `Eliminations <b>${a.kills}</b>`,
          `Zone <b>${Math.round(z.r)}m</b>`,
          `Status ${status}`,
        ],
      },
    };
  },

  // ---------------------------------------------------------------- bots

  botThink(g, a, bot) {
    const d = g.data;
    if (!d || d.phase === 'over') return { type: 'hold' };
    if (d.phase === 'drop') return { type: 'hold', look: { x: C + 0.5, y: G + 3, z: C + 0.5 } };
    const m = a.data.rd ??= { looted: new Set(), style: pickR(['rush', 'loot', 'loot', 'sneak']), aggro: 0.7 + Math.random() * 0.6, chest: null, chestT: 0, open: 0, eatT: 0 };
    const p = a.body.pos;
    if ((g.tickN + bot.slot) % 20 === 0) autoArmor(g, a);
    const z = d.z;
    // Which circle to stay in: the next one once it is about to close.
    const st = STAGES[z.stage];
    const soon = d.phase === 'fight' && st && (z.state === 'shrink' || st.hold * TPS - z.t < 18 * TPS);
    const zx = soon ? z.nx : z.cx, zz = soon ? z.nz : z.cz, zr = soon ? z.nr : z.r;
    const fromZ = Math.hypot(p.x - zx, p.z - zz);
    const bounds = { x: zx, z: zz, r: Math.max(2, zr - 2) };
    const enemy = d.phase === 'fight' ? bot.nearestEnemy(34) : null;
    const ed = enemy ? Math.hypot(enemy.body.pos.x - p.x, enemy.body.pos.z - p.z) : Infinity;
    const hpf = a.hp / a.maxHp;
    const hurtBy = a.lastHurtBy && g.tickN - a.lastHurtAt < 60 && a.lastHurtBy.alive ? a.lastHurtBy : null;
    // Keep eating once started if nothing is in our face.
    if (a.eating >= 0 && (!enemy || ed > 7)) return { type: 'hold', look: enemy ? { x: enemy.body.pos.x, y: enemy.body.pos.y + 1.4, z: enemy.body.pos.z } : null };

    // 1. Outside (or at the edge of) the zone: run in.
    const edge = d.phase === 'fight' ? Math.max(3, Math.min(8, zr * 0.2)) : 0;
    if (d.phase === 'fight' && fromZ > zr - edge) {
      if (enemy && ed < 2.8 && hpf > 0.45) return { type: 'fight', target: enemy, noRetreat: true };
      const ang = Math.atan2(p.z - zz, p.x - zx);
      const tr = Math.max(0, zr * 0.45);
      const tx = zx + Math.cos(ang) * tr, tz = zz + Math.sin(ang) * tr;
      const ty = g.map.H ? g.map.H[Math.max(0, Math.min(S - 1, Math.floor(tz))) * S + Math.max(0, Math.min(S - 1, Math.floor(tx)))] + 1 : p.y;
      return { type: 'goto', x: tx, y: ty, z: tz, near: 2.5, sprint: true };
    }
    // 2. Hurt: break off, then patch up.
    const early = d.ft < 110 * TPS;
    if (hpf < (early ? 0.55 : 0.4)) {
      if (enemy && ed < 15) {
        if (ed < 2.6 && (enemy.hp < a.hp || bot.stuck > 2)) return { type: 'fight', target: enemy, noRetreat: true };
        return { type: 'flee', from: enemy, bounds };
      }
      if (this.botEat(a, bot, true)) return { type: 'hold' };
    }
    // 3. Hungry and safe: eat.
    if ((a.food < 13 || (hpf < 0.7 && a.food < 18)) && (!enemy || ed > 16) && g.tickN > (m.eatT ?? 0)) {
      m.eatT = g.tickN + 30;
      if (this.botEat(a, bot, false)) return { type: 'hold' };
    }
    // 4. Fight what we see when it makes sense.
    if (enemy) {
      const mine = power(a) * m.aggro, theirs = power(enemy);
      const armed = a.inv.findIndex((s, it) => it && (it.kind === 'sword' || it.kind === 'axe' || it.kind === 'gun')) >= 0;
      // Early on most bots would rather loot than brawl (and don't chase
      // far); later they get bold.
      const strong = armed && mine >= theirs * (early ? 1.6 : 0.95) && hpf > 0.5 && (!early || ed < 5);
      const chasing = early && hurtBy !== enemy && ed > 5;
      if (hurtBy === enemy && early && theirs > mine * 1.3 && hpf < 0.75 && ed > 1.5) return { type: 'flee', from: enemy, bounds };
      if (!chasing && (hurtBy === enemy || ed < (early ? 2 : 4) || strong || (armed && enemy.hp < 6 && hpf > 0.4 && ed < 14))) return { type: 'fight', target: enemy };
      if (ed < 10 && bot.visibleNow(enemy) && theirs > mine * 1.15) return { type: 'flee', from: enemy, bounds };
    }
    // 5. Pick up loot lying close by (dead players' gear).
    if (!enemy && g.drops.size) {
      let best = null, bd = 12;
      for (const dr of g.drops.values()) {
        const dd = Math.hypot(dr.x - p.x, dr.z - p.z) + Math.abs(dr.y - p.y) * 2;
        if (dd < bd && Math.hypot(dr.x - zx, dr.z - zz) < zr) { bd = dd; best = dr; }
      }
      if (best) return { type: 'goto', x: best.x, y: Math.floor(best.y), z: best.z, near: 0.6, sprint: true };
    }
    // 6. Supply cache.
    const sup = d.supply;
    if (sup && !sup.done && !m.looted.has(sup.key) && hpf > 0.55 && Math.hypot(sup.x - p.x, sup.z - p.z) < 160 && Math.hypot(sup.x - zx, sup.z - zz) < zr) {
      const r = this.botChest(g, a, bot, m, { x: sup.x, y: sup.y, z: sup.z, key: sup.key });
      if (r) return r;
    }
    // 7. Loot chests.
    if (g.tickN > m.chestT || !m.chest || m.looted.has(m.chest.key)) {
      m.chestT = g.tickN + 40;
      const prev = m.chest;
      m.chest = this.pickChest(g, a, m, zx, zz, zr, d);
      if (m.chest !== prev) m.chestSince = g.tickN;
    }
    // Can't get to it (a tower top, a crowd, a bad path): give up after a while.
    if (m.chest && g.tickN - (m.chestSince ?? g.tickN) > 32 * TPS) { m.looted.add(m.chest.key); m.chest = null; }
    if (m.chest) {
      const r = this.botChest(g, a, bot, m, m.chest);
      if (r) return r;
    }
    // 8. Nothing left to loot: hunt late in the game, else drift toward the zone centre.
    const alive = aliveList(g).length;
    if (d.phase === 'fight' && (alive <= 3 || z.stage >= STAGES.length - 3 || (power(a) > 30 && alive <= 6))) {
      const t = bot.nearestEnemy(260);
      if (t) return { type: 'fight', target: t };
    }
    // Otherwise hold a building inside the zone (bots spread out instead of
    // all drifting to the middle).
    if (!m.home || Math.hypot(m.home.x - zx, m.home.z - zz) > zr - 3 || g.tickN > m.homeT) { m.home = this.pickHome(g, a, zx, zz, zr); m.homeT = g.tickN + (40 + Math.random() * 40) * TPS; }
    return { type: 'wander', center: m.home, radius: Math.max(3, Math.min(7, zr * 0.3)) };
  },

  pickHome(g, a, zx, zz, zr) {
    const p = a.body.pos;
    const taken = new Map();
    for (const o of g.actors.values()) if (o !== a && o.alive && o.data.rd?.home) { const k = `${Math.round(o.data.rd.home.x)},${Math.round(o.data.rd.home.z)}`; taken.set(k, (taken.get(k) ?? 0) + 1); }
    let best = null, bs = Infinity;
    for (const s of g.map.sites ?? []) {
      const x = (s.door?.x ?? s.x) + 0.5, z = (s.door?.z ?? s.z) + 0.5;
      if (Math.hypot(x - zx, z - zz) > zr - 4) continue;
      const sc = Math.hypot(x - p.x, z - p.z) * 0.5 + (taken.get(`${Math.round(x)},${Math.round(z)}`) ?? 0) * 25 + Math.random() * 12;
      if (sc < bs) { bs = sc; best = { x, y: s.door?.y ?? s.y ?? p.y, z }; }
    }
    if (best) return best;
    // No building in the circle: a spot on our side of it.
    const ang = Math.atan2(p.z - zz, p.x - zx) + (Math.random() - 0.5) * 0.8;
    const rr = Math.max(1, zr * 0.5);
    const x = zx + Math.cos(ang) * rr, z = zz + Math.sin(ang) * rr;
    const y = g.map.H ? g.map.H[Math.max(0, Math.min(S - 1, Math.floor(z))) * S + Math.max(0, Math.min(S - 1, Math.floor(x)))] + 1 : p.y;
    return { x, y, z };
  },

  // Walk to a chest and empty it into the bag (a short "opening" pause first).
  botChest(g, a, bot, m, ch) {
    const p = a.body.pos;
    const dd = Math.hypot(ch.x + 0.5 - p.x, ch.z + 0.5 - p.z);
    if (dd < 2.4 && Math.abs(ch.y - p.y) < 2.2) {
      bot.lookAt(ch.x + 0.5, ch.y + 0.5, ch.z + 0.5);
      // Loot like a player: open, then take one wanted item every ~half second,
      // only a few per chest (and never junk we already have plenty of).
      m.open++;
      // Opening and looking through a chest takes a moment, like a player.
      m.openT ??= 22 + Math.floor(Math.random() * 14);
      if (m.open < m.openT) return { type: 'hold' };
      m.take ??= 2 + Math.floor(Math.random() * 3);
      if ((m.open - m.openT) % 16 !== 0) return { type: 'hold' };
      const slots = g.chestSlots(ch.key);
      const want = (st) => {
        const it = getItem(st.id);
        if (!it) return -1;
        if (it.kind === 'block') return a.inv.count(st.id) >= 32 ? -1 : 1;
        if (it.kind === 'food') return a.inv.count(st.id) >= 8 ? -1 : 3;
        if (it.kind === 'armor') return a.inv.armor[it.slot] ? 1 : 5;
        return ['sword', 'gun', 'bow', 'axe'].includes(it.kind) ? 4 : 2;
      };
      let pick = -1, bestW = 0;
      for (let i = 0; i < slots.length; i++) { const st = slots[i]; if (!st) continue; const w = want(st) + Math.random(); if (w > bestW) { bestW = w; pick = i; } }
      if (pick >= 0 && m.take > 0) {
        const st = slots[pick];
        const left = a.inv.add(st.id, st.count ?? 1);
        slots[pick] = left > 0 ? { ...st, count: left } : null;
        g.chests.set(ch.key, slots);
        m.take--;
        autoArmor(g, a);
        g.fxAll({ k: 'sound', name: 'pop', at: { x: ch.x, y: ch.y, z: ch.z }, r: 12 });
        return { type: 'hold' };
      }
      m.open = 0; m.take = null; m.openT = null;
      bot.selfCare?.();
      m.looted.add(ch.key);
      m.chest = null;
      return { type: 'hold' };
    }
    m.open = 0;
    if (bot.stuck > 6 && Math.random() < 0.1) { m.looted.add(ch.key); m.chest = null; return null; }
    return { type: 'goto', x: ch.x + 0.5, y: ch.y, z: ch.z + 0.5, near: 1.8, sprint: true };
  },

  pickChest(g, a, m, zx, zz, zr, d) {
    const p = a.body.pos;
    const claimed = new Map();
    for (const o of g.actors.values()) if (o !== a && o.data.rd?.chest) claimed.set(o.data.rd.chest.key, (claimed.get(o.data.rd.chest.key) ?? 0) + 1);
    let best = null, bs = Infinity;
    for (const ch of g.map.chests) {
      if (m.looted.has(ch.key)) continue;
      const slots = g.chests.get(ch.key);
      if (slots && slots.every((s) => !s)) continue;
      if (Math.hypot(ch.x - zx, ch.z - zz) > zr - 2) continue;
      const dist = Math.hypot(ch.x - p.x, ch.z - p.z) + Math.abs(ch.y - p.y) * 1.5;
      const others = claimed.get(ch.key) ?? 0;
      // Don't join a crowd at one chest, and don't cross the map for one box.
      if (others >= 2 || (others >= 1 && d.phase === 'fight') || (d.phase === 'fight' && dist > 90)) continue;
      let s = dist;
      if (ch.tier >= 3) s -= m.style === 'rush' ? 40 : m.style === 'sneak' ? -45 : (d.phase === 'grace' ? -12 : 2);
      if (m.style === 'sneak' && d.phase === 'grace' && Math.hypot(ch.x - C, ch.z - C) < 24) s += 30;
      if (ch.tier === 2) s -= 8;
      s += (claimed.get(ch.key) ?? 0) * 30;
      if (s < bs) { bs = s; best = ch; }
    }
    return best;
  },

  // Eat something: golden apples when hurt, plain food when just hungry.
  botEat(a, bot, hurt) {
    const inv = a.inv;
    let pick = -1, ps = -1;
    for (let i = 0; i < 36; i++) {
      const it = getItem(inv.slots[i]?.id);
      if (!it || it.kind !== 'food') continue;
      const s = it.golden ? (hurt ? 100 : 1) : it.food + (hurt ? 0 : 5);
      if (s > ps) { ps = s; pick = i; }
    }
    if (pick < 0) return false;
    if (pick > 8) { const tmp = inv.slots[8]; inv.slots[8] = inv.slots[pick]; inv.slots[pick] = tmp; pick = 8; }
    if (inv.selected !== pick) { inv.selected = pick; inv.touch(); }
    if (a.eating < 0) a.eating = 0;
    void bot;
    return true;
  },
};
