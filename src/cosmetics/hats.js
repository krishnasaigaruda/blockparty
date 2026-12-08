// 3D hats and capes, built from boxes. Hats attach to PlayerModel.head
// (origin at the neck; the head cube spans y 0..0.45, x/z -0.225..0.225,
// front is -z). Capes attach to the torso.
import * as THREE from 'three';
import { glowSprite, lambert } from '../engine/render/models.js';
import { MORE_BACKS, MORE_FACES, MORE_HATS } from './accessories.js';
import { EVENT_HATS } from './eventmodels.js';   // seasonal event hats (Blender models)

const S = 1.8 / 32;          // one skin pixel
const TOP = 8 * S;           // top of the head
const HW = 4 * S;            // half head width

function b(w, h, d, color, x = 0, y = 0, z = 0, emissive = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color, emissive));
  m.position.set(x, y, z);
  return m;
}

const HATS = {
  crown(g) {
    const gold = 0xffcf3a;
    g.add(b(HW * 2 + 0.04, 0.09, HW * 2 + 0.04, gold, 0, TOP + 0.04, 0));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      g.add(b(0.07, 0.1, 0.07, gold, x * (HW - 0.01), TOP + 0.13, z * (HW - 0.01)));
    }
    g.add(b(0.07, 0.07, 0.03, 0xe8323a, 0, TOP + 0.05, -HW - 0.03, 0.3));
    g.add(b(0.05, 0.05, 0.03, 0x3fe0e0, -0.12, TOP + 0.05, -HW - 0.03, 0.3));
    g.add(b(0.05, 0.05, 0.03, 0x4fd65a, 0.12, TOP + 0.05, -HW - 0.03, 0.3));
  },
  tophat(g) {
    g.add(b(0.62, 0.03, 0.62, 0x1d1d24, 0, TOP + 0.015, 0));
    g.add(b(0.38, 0.34, 0.38, 0x23232c, 0, TOP + 0.2, 0));
    g.add(b(0.385, 0.06, 0.385, 0xd8323a, 0, TOP + 0.07, 0));
  },
  wizard(g) {
    g.add(b(0.66, 0.03, 0.66, 0x5a2fa0, 0, TOP + 0.015, 0));
    const steps = [[0.42, 0.14], [0.32, 0.14], [0.22, 0.14], [0.13, 0.12], [0.06, 0.1]];
    let y = TOP + 0.03, x = 0;
    for (const [w, h] of steps) { g.add(b(w, h, w, 0x5a2fa0, x, y + h / 2, x * 0.5)); y += h; x += 0.025; }
    g.add(b(0.06, 0.06, 0.02, 0xffd23f, 0, TOP + 0.12, -0.215, 0.5));
    g.add(b(0.04, 0.04, 0.02, 0xffd23f, 0.1, TOP + 0.22, -0.165, 0.5));
  },
  cowboy(g) {
    g.add(b(0.72, 0.03, 0.62, 0x8a5a2a, 0, TOP + 0.02, 0));
    g.add(b(0.08, 0.06, 0.62, 0x8a5a2a, -0.33, TOP + 0.06, 0));
    g.add(b(0.08, 0.06, 0.62, 0x8a5a2a, 0.33, TOP + 0.06, 0));
    g.add(b(0.4, 0.2, 0.4, 0x9a6a3a, 0, TOP + 0.13, 0));
    g.add(b(0.405, 0.04, 0.405, 0x3a2a1a, 0, TOP + 0.06, 0));
  },
  viking(g) {
    g.add(b(HW * 2 + 0.04, 0.16, HW * 2 + 0.04, 0xa8aeb9, 0, TOP - 0.02, 0));
    g.add(b(0.06, 0.04, HW * 2 + 0.05, 0x7d8492, 0, TOP + 0.08, 0));
    for (const s of [-1, 1]) {
      g.add(b(0.08, 0.08, 0.08, 0xf0ead8, s * 0.29, TOP + 0.02, 0));
      g.add(b(0.07, 0.12, 0.07, 0xf0ead8, s * 0.34, TOP + 0.1, 0));
      g.add(b(0.05, 0.1, 0.05, 0xf0ead8, s * 0.34, TOP + 0.2, 0));
    }
  },
  halo(g) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 20), lambert(0xfff3a0, 1.2));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = TOP + 0.18;
    g.add(ring);
    const glow = glowSprite(0xffe27a, 0.7);
    glow.position.y = TOP + 0.18;
    g.add(glow);
    g.userData.spin = ring;
  },
  headphones(g) {
    g.add(b(0.04, 0.06, 0.06, 0x2a2a34, 0, TOP + 0.03, 0));
    g.add(b(HW * 2 + 0.06, 0.04, 0.06, 0x2a2a34, 0, TOP + 0.03, 0));
    for (const s of [-1, 1]) {
      g.add(b(0.04, 0.24, 0.05, 0x2a2a34, s * (HW + 0.04), TOP - 0.1, 0));
      g.add(b(0.07, 0.15, 0.15, 0xff3fd0, s * (HW + 0.06), 0.2, 0, 0.2));
    }
  },
  party(g) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.42, 8), lambert(0x3fb8ff));
    cone.position.set(0.04, TOP + 0.2, 0);
    cone.rotation.z = -0.15;
    g.add(cone);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), lambert(0xffd23f, 0.3));
    pom.position.set(0.075, TOP + 0.42, 0);
    g.add(pom);
    for (let i = 0; i < 3; i++) g.add(b(0.31 - i * 0.08, 0.03, 0.02, [0xff4b4b, 0x4fd65a, 0xffd23f][i], 0.04, TOP + 0.06 + i * 0.1, -0.13 + i * 0.03));
  },
  bunny(g) {
    for (const s of [-1, 1]) {
      g.add(b(0.08, 0.32, 0.05, 0xf6f6fa, s * 0.1, TOP + 0.16, 0.02));
      g.add(b(0.04, 0.26, 0.02, 0xffa8c8, s * 0.1, TOP + 0.16, -0.005));
    }
    g.add(b(0.4, 0.03, 0.1, 0xf6f6fa, 0, TOP + 0.01, 0.02));
  },
  catears(g) {
    for (const s of [-1, 1]) {
      g.add(b(0.12, 0.1, 0.05, 0x2a2a34, s * 0.13, TOP + 0.05, 0));
      g.add(b(0.07, 0.06, 0.05, 0x2a2a34, s * 0.13, TOP + 0.12, 0));
      g.add(b(0.06, 0.05, 0.02, 0xff7ad9, s * 0.13, TOP + 0.06, -0.03));
    }
  },
  chef(g) {
    g.add(b(HW * 2 + 0.03, 0.1, HW * 2 + 0.03, 0xf6f6fa, 0, TOP + 0.03, 0));
    g.add(b(0.5, 0.18, 0.5, 0xffffff, 0, TOP + 0.17, 0));
  },
  propeller(g) {
    g.add(b(HW * 2 + 0.03, 0.08, HW * 2 + 0.03, 0xff4b4b, 0, TOP + 0.02, 0));
    g.add(b(HW * 2 + 0.04, 0.08, HW + 0.02, 0xffd23f, 0, TOP + 0.02, -HW / 2));
    g.add(b(0.03, 0.1, 0.03, 0x2a2a34, 0, TOP + 0.11, 0));
    const blades = new THREE.Group();
    blades.position.y = TOP + 0.16;
    blades.add(b(0.5, 0.015, 0.07, 0x3f7bff));
    blades.add(b(0.07, 0.015, 0.5, 0x4fd65a));
    g.add(blades);
    g.userData.spin = blades;
    g.userData.spinSpeed = 14;
  },
  santa(g) {
    g.add(b(HW * 2 + 0.05, 0.08, HW * 2 + 0.05, 0xffffff, 0, TOP + 0.02, 0));
    g.add(b(0.4, 0.14, 0.4, 0xd8323a, 0, TOP + 0.13, 0));
    g.add(b(0.26, 0.12, 0.26, 0xd8323a, 0.05, TOP + 0.26, 0.04));
    g.add(b(0.14, 0.12, 0.14, 0xd8323a, 0.14, TOP + 0.3, 0.12));
    g.add(b(0.1, 0.1, 0.1, 0xffffff, 0.2, TOP + 0.28, 0.2));
  },
  devil(g) {
    for (const s of [-1, 1]) {
      g.add(b(0.07, 0.1, 0.07, 0xd8323a, s * 0.15, TOP + 0.05, -0.05));
      g.add(b(0.05, 0.08, 0.05, 0xd8323a, s * 0.18, TOP + 0.13, -0.07));
    }
  },
  flowers(g) {
    const cols = [0xff7ad9, 0xffd23f, 0xffffff, 0xff4b4b, 0x3fb8ff];
    g.add(b(HW * 2 + 0.04, 0.04, HW * 2 + 0.04, 0x4fbf4a, 0, TOP + 0.01, 0));
    let i = 0;
    for (const [x, z] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) {
      g.add(b(0.08, 0.06, 0.08, cols[i++ % cols.length], x * HW, TOP + 0.05, z * HW, 0.2));
    }
  },
  pumpkin(g) {
    g.add(b(0.52, 0.52, 0.52, 0xef8a1f, 0, 4 * S, 0));
    g.add(b(0.1, 0.08, 0.01, 0x2a1a08, -0.1, 0.27, -0.262, 0));
    g.add(b(0.1, 0.08, 0.01, 0x2a1a08, 0.1, 0.27, -0.262, 0));
    g.add(b(0.28, 0.05, 0.01, 0x2a1a08, 0, 0.13, -0.262, 0));
    g.add(b(0.06, 0.08, 0.06, 0x5a7a2a, 0, 0.5, 0));
  },
  astro(g) {
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), new THREE.MeshLambertMaterial({ color: 0xbfe7ff, transparent: true, opacity: 0.35, depthWrite: false }));
    bubble.position.y = 4 * S;
    g.add(bubble);
    g.add(b(0.04, 0.16, 0.04, 0xc9ccd6, 0.18, TOP + 0.14, 0.1));
    g.add(b(0.06, 0.06, 0.06, 0xe8323a, 0.18, TOP + 0.24, 0.1, 0.8));
  },
  band(g) {
    g.add(b(HW * 2 + 0.03, 0.07, HW * 2 + 0.03, 0xd8323a, 0, 0.32, 0));
    g.add(b(0.06, 0.18, 0.03, 0xd8323a, 0.06, 0.24, HW + 0.03));
    g.add(b(0.06, 0.16, 0.03, 0xd8323a, -0.04, 0.23, HW + 0.04));
  },
  beanie(g) {
    g.add(b(HW * 2 + 0.04, 0.16, HW * 2 + 0.04, 0x3fb8a0, 0, TOP - 0.03, 0));
    g.add(b(HW * 2 + 0.05, 0.05, HW * 2 + 0.05, 0x2a8a78, 0, TOP - 0.1, 0));
    g.add(b(0.1, 0.1, 0.1, 0xffffff, 0, TOP + 0.1, 0));
  },
  antlers(g) {
    for (const s of [-1, 1]) {
      g.add(b(0.04, 0.16, 0.04, 0x8a5a2a, s * 0.12, TOP + 0.08, 0));
      g.add(b(0.14, 0.04, 0.04, 0x8a5a2a, s * 0.18, TOP + 0.16, 0));
      g.add(b(0.04, 0.1, 0.04, 0x8a5a2a, s * 0.24, TOP + 0.22, 0));
      g.add(b(0.04, 0.08, 0.04, 0x8a5a2a, s * 0.14, TOP + 0.24, 0));
    }
  },
};

Object.assign(HATS, MORE_HATS, EVENT_HATS);

export function createHat(id) {
  const fn = HATS[id];
  if (!fn) return null;
  const g = new THREE.Group();
  fn(g);
  g.userData.hat = id;
  let t = Math.random() * 6;
  g.userData.update = (dt) => {
    t += dt;
    g.userData.tick?.(t);
    if (g.userData.spin) g.userData.spin.rotation[g.userData.spinSpeed ? 'y' : 'z'] += dt * (g.userData.spinSpeed ?? 1.5);
  };
  return g;
}

// ------------------------------------------------------------ capes

function capeTexture(pattern, c1, c2) {
  const cv = document.createElement('canvas');
  cv.width = 10; cv.height = 16;
  const ctx = cv.getContext('2d');
  const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = hex(c1); ctx.fillRect(0, 0, 10, 16);
  ctx.fillStyle = hex(c2);
  if (pattern === 'stripes') for (let y = 1; y < 16; y += 4) ctx.fillRect(0, y, 10, 2);
  if (pattern === 'star') { ctx.fillRect(4, 3, 2, 7); ctx.fillRect(2, 5, 6, 2); ctx.fillRect(3, 8, 1, 2); ctx.fillRect(6, 8, 1, 2); }
  if (pattern === 'flame') for (let x = 0; x < 10; x++) { const h = 5 + ((x * 7) % 5); ctx.fillRect(x, 16 - h, 1, h); }
  if (pattern === 'split') ctx.fillRect(5, 0, 5, 16);
  if (pattern === 'check') for (let y = 0; y < 16; y += 2) for (let x = (y / 2) % 2; x < 10; x += 2) ctx.fillRect(x, y, 1, 2);
  if (pattern === 'rainbow') ['#ff4b4b', '#ff8a2a', '#ffd23f', '#4fd65a', '#3f7bff', '#8a4fc7'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, i * 16 / 6, 10, 16 / 6 + 0.5); });
  if (pattern === 'galaxy') { for (let i = 0; i < 18; i++) { ctx.fillStyle = i % 3 ? '#ffffff' : '#ff9af0'; ctx.fillRect((i * 7) % 10, (i * 11) % 16, 1, 1); } }
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.strokeRect(0.5, 0.5, 9, 15);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createCape(def) {
  if (!def) return null;
  const pivot = new THREE.Group();
  pivot.position.set(0, 12 * S, 2.2 * S);   // shoulders, behind the back
  const mat = new THREE.MeshLambertMaterial({ map: capeTexture(def.pattern, def.c1, def.c2) });
  const edge = lambert(def.c1);
  const geo = new THREE.BoxGeometry(10 * S, 16 * S, 0.6 * S);
  const mats = [edge, edge, edge, edge, mat, mat];
  const m = new THREE.Mesh(geo, mats);
  m.position.y = -8 * S;
  pivot.add(m);
  pivot.rotation.x = -0.1;          // hangs slightly away from the back (models face -z)
  pivot.userData.sway = 0.1;
  return pivot;
}

// ------------------------------------------------------------ back add-ons (wings & more)
// Attach to the torso (origin at the hips; torso box spans y 0..0.675,
// back face at z = +0.1125). Wings flap; faster when moving or falling.

function feathers(g, side, colors, n = 5, len = 0.5, emissive = 0) {
  const wing = new THREE.Group();
  wing.position.set(side * 0.08, 0.52, 0.14);
  for (let i = 0; i < n; i++) {
    const l = len * (1 - i * 0.12);
    const f = b(l, 0.09, 0.03, colors[i % colors.length], side * l / 2, -i * 0.085, 0, emissive);
    f.rotation.z = side * (-0.15 - i * 0.08);
    wing.add(f);
  }
  g.add(wing);
  return wing;
}

function membrane(g, side, color, bone, w = 0.55, h = 0.42) {
  const wing = new THREE.Group();
  wing.position.set(side * 0.08, 0.55, 0.14);
  wing.add(b(w, 0.035, 0.035, bone, side * w / 2, 0, 0));
  for (let i = 0; i < 3; i++) {
    const x = side * (w * (0.35 + i * 0.3));
    const seg = b(0.03, h * (1 - i * 0.2), 0.03, bone, x, -h * (1 - i * 0.2) / 2, 0);
    wing.add(seg);
    wing.add(b(w * 0.3, h * (1 - i * 0.2) * 0.9, 0.012, color, x - side * w * 0.15, -h * (1 - i * 0.2) * 0.45, 0.005));
  }
  g.add(wing);
  return wing;
}

const BACKS = {
  angel(g) { return [feathers(g, 1, [0xffffff, 0xf2f6ff, 0xe6ecf8]), feathers(g, -1, [0xffffff, 0xf2f6ff, 0xe6ecf8])]; },
  bat(g) { return [membrane(g, 1, 0x3a2a4a, 0x1d1d24), membrane(g, -1, 0x3a2a4a, 0x1d1d24)]; },
  dragon(g) { return [membrane(g, 1, 0xd8323a, 0x7a1a1a, 0.7, 0.5), membrane(g, -1, 0xd8323a, 0x7a1a1a, 0.7, 0.5)]; },
  butterfly(g) {
    const make = (side) => {
      const w = new THREE.Group();
      w.position.set(side * 0.06, 0.45, 0.14);
      w.add(b(0.34, 0.3, 0.012, 0x3fb8ff, side * 0.19, 0.1, 0, 0.15));
      w.add(b(0.12, 0.1, 0.014, 0xffd23f, side * 0.24, 0.12, 0.002, 0.3));
      w.add(b(0.24, 0.22, 0.012, 0xff7ad9, side * 0.14, -0.14, 0, 0.15));
      g.add(w);
      return w;
    };
    return [make(1), make(-1)];
  },
  fairy(g) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xc8f4ff, transparent: true, opacity: 0.55, emissive: 0x6fd6ff, emissiveIntensity: 0.4, depthWrite: false });
    const make = (side) => {
      const w = new THREE.Group();
      w.position.set(side * 0.06, 0.5, 0.14);
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.01), mat); a.position.set(side * 0.2, 0.08, 0); a.rotation.z = side * 0.4; w.add(a);
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.01), mat); c.position.set(side * 0.14, -0.1, 0); c.rotation.z = side * -0.4; w.add(c);
      g.add(w);
      return w;
    };
    const s = glowSprite(0x9ff0ff, 0.6); s.position.set(0, 0.45, 0.2); g.add(s);
    return [make(1), make(-1)];
  },
  phoenix(g) { return [feathers(g, 1, [0xff4b2a, 0xff8a2a, 0xffd23f], 6, 0.6, 0.6), feathers(g, -1, [0xff4b2a, 0xff8a2a, 0xffd23f], 6, 0.6, 0.6)]; },
  crystal(g) { return [feathers(g, 1, [0x9ff0ff, 0xb06bff, 0x5ef0ff], 5, 0.55, 0.5), feathers(g, -1, [0x9ff0ff, 0xb06bff, 0x5ef0ff], 5, 0.55, 0.5)]; },
  jetpack(g) {
    for (const s of [-1, 1]) {
      g.add(b(0.14, 0.34, 0.14, 0xc9ccd6, s * 0.1, 0.38, 0.2));
      g.add(b(0.1, 0.06, 0.1, 0x6c727e, s * 0.1, 0.18, 0.2));
      const flame = b(0.07, 0.12, 0.07, 0xffa62b, s * 0.1, 0.1, 0.2, 1.2);
      g.add(flame);
      g.userData.flames = [...(g.userData.flames ?? []), flame];
    }
    g.add(b(0.08, 0.2, 0.06, 0xe8323a, 0, 0.42, 0.17));
    return [];
  },
  backpack(g) {
    g.add(b(0.36, 0.38, 0.16, 0x3f7bff, 0, 0.36, 0.2));
    g.add(b(0.3, 0.14, 0.04, 0x2f5fd8, 0, 0.26, 0.29));
    g.add(b(0.06, 0.06, 0.04, 0xffd23f, 0, 0.32, 0.31));
    g.add(b(0.38, 0.06, 0.18, 0x2f5fd8, 0, 0.56, 0.2));
    return [];
  },
  sword(g) {
    const s = new THREE.Group();
    s.position.set(0, 0.36, 0.17);
    s.rotation.z = 0.7;
    s.add(b(0.06, 0.6, 0.03, 0xdfe5ef, 0, 0.12, 0));
    s.add(b(0.2, 0.05, 0.05, 0xffd23f, 0, -0.2, 0));
    s.add(b(0.05, 0.14, 0.05, 0x7a4a22, 0, -0.3, 0));
    g.add(s);
    return [];
  },
  shield(g) {
    g.add(b(0.38, 0.44, 0.04, 0xd8323a, 0, 0.36, 0.16));
    g.add(b(0.3, 0.06, 0.045, 0xffd23f, 0, 0.36, 0.165));
    g.add(b(0.06, 0.36, 0.045, 0xffd23f, 0, 0.36, 0.166));
    return [];
  },
};

Object.assign(BACKS, MORE_BACKS);

export function createBack(id) {
  const fn = BACKS[id];
  if (!fn) return null;
  const g = new THREE.Group();
  const wings = fn(g);
  let t = Math.random() * 6;
  g.userData.update = (dt, speed = 0, airborne = false) => {
    t += dt;
    const rate = airborne ? 16 : 3 + speed * 1.2;
    const amp = airborne ? 0.7 : 0.18 + Math.min(0.3, speed * 0.05);
    const f = Math.sin(t * rate) * amp;
    wings.forEach((w, i) => { w.rotation.y = (i === 0 ? -1 : 1) * (0.35 + f); });
    g.userData.tick?.(t, speed, airborne);
    for (const fl of g.userData.flames ?? []) fl.scale.y = 0.6 + Math.random() * (airborne ? 1.6 : 0.6);
  };
  return g;
}

// ------------------------------------------------------------ face add-ons
// On the head, in front of the face (front is -z at 0.225 + a hair).

const FZ = -HW - 0.012;
const FACES = {
  shades(g) {
    g.add(b(0.18, 0.08, 0.02, 0x1d1d24, -0.1, 0.24, FZ));
    g.add(b(0.18, 0.08, 0.02, 0x1d1d24, 0.1, 0.24, FZ));
    g.add(b(0.46, 0.025, 0.02, 0x1d1d24, 0, 0.27, FZ));
    g.add(b(0.05, 0.02, 0.021, 0xffffff, -0.14, 0.255, FZ - 0.001));
  },
  heart(g) {
    for (const s of [-1, 1]) { g.add(b(0.16, 0.1, 0.02, 0xff3f7a, s * 0.1, 0.24, FZ, 0.2)); g.add(b(0.08, 0.05, 0.021, 0xff3f7a, s * 0.1, 0.18, FZ, 0.2)); }
    g.add(b(0.46, 0.02, 0.02, 0xff3f7a, 0, 0.28, FZ));
  },
  nerd(g) {
    for (const s of [-1, 1]) {
      g.add(b(0.16, 0.02, 0.02, 0x2a2a34, s * 0.1, 0.3, FZ)); g.add(b(0.16, 0.02, 0.02, 0x2a2a34, s * 0.1, 0.19, FZ));
      g.add(b(0.02, 0.12, 0.02, 0x2a2a34, s * 0.02, 0.245, FZ)); g.add(b(0.02, 0.12, 0.02, 0x2a2a34, s * 0.18, 0.245, FZ));
    }
  },
  monocle(g) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14), lambert(0xffcf3a));
    r.position.set(0.11, 0.24, FZ);
    g.add(r);
    g.add(b(0.01, 0.2, 0.01, 0xffcf3a, 0.17, 0.12, FZ));
  },
  mask(g) {
    g.add(b(0.46, 0.18, 0.02, 0xf6f6fa, 0, 0.1, FZ));
    g.add(b(0.3, 0.02, 0.021, 0xc9ccd6, 0, 0.12, FZ - 0.001));
  },
  visor(g) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.03), new THREE.MeshLambertMaterial({ color: 0x3fe0ff, emissive: 0x3fe0ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 }));
    m.position.set(0, 0.25, FZ);
    g.add(m);
  },
  mustache(g) {
    g.add(b(0.2, 0.04, 0.02, 0x3b2418, 0, 0.12, FZ));
    for (const s of [-1, 1]) g.add(b(0.06, 0.06, 0.02, 0x3b2418, s * 0.12, 0.1, FZ));
  },
  stars(g) {
    for (const s of [-1, 1]) { g.add(b(0.14, 0.04, 0.02, 0xffd23f, s * 0.1, 0.24, FZ, 0.5)); g.add(b(0.04, 0.14, 0.02, 0xffd23f, s * 0.1, 0.24, FZ, 0.5)); }
  },
};

Object.assign(FACES, MORE_FACES);

export function createFace(id) {
  const fn = FACES[id];
  if (!fn) return null;
  const g = new THREE.Group();
  fn(g);
  return g;
}
