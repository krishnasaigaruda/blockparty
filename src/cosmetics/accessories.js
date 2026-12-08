// More voxel accessories, all built from boxes (our own designs):
//   MORE_HATS / MORE_FACES / MORE_BACKS  merged into hats.js
//   createShoulder(id) -> { torso?, armR?, armL? } groups (pets ride the torso, pads ride the arms)
//   createHands(id)    -> [right, left] groups for the arms
//   createBoots(id)    -> [right, left] groups for the legs
// Each group may carry userData.tick(t, speed, airborne) for idle motion.
//
// Frames (blocks): head  origin at the neck, cube y 0..0.45, x/z +-0.225, front -z
//                  torso origin at the hips, box y 0..0.675, x +-0.225, z +-0.1125 (back +z)
//                  arm   pivot at the shoulder, box y -0.5625..0.1125, x/z +-0.1125
//                  leg   pivot at the hip, box y -0.675..0, x/z +-0.1125
import * as THREE from 'three';
import { lambert } from '../engine/render/models.js';
import { EVENT_SHOULDERS } from './eventmodels.js';   // seasonal event buddies

const TOP = 0.45, HW = 0.225, FZ = -HW - 0.012;

function bx(g, w, h, d, color, x = 0, y = 0, z = 0, emissive = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color, emissive));
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
const glassCache = new Map();
function glass(g, w, h, d, color, x, y, z, opacity = 0.55, emissive = 0.2) {
  const k = `${color}|${opacity}|${emissive}`;
  if (!glassCache.has(k)) glassCache.set(k, new THREE.MeshLambertMaterial({ color, transparent: true, opacity, emissive: new THREE.Color(color), emissiveIntensity: emissive, depthWrite: false }));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassCache.get(k));
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
const grp = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

// ============================================================ hats (head frame)
export const MORE_HATS = {
  spider(g) {
    const P = 0x5a2a8a, D = 0x2e1648;
    bx(g, 0.3, 0.2, 0.34, P, 0, TOP + 0.12, 0.05);
    bx(g, 0.09, 0.02, 0.14, 0xff4a3a, 0, TOP + 0.225, 0.05, 0.3);
    bx(g, 0.04, 0.02, 0.05, 0xff4a3a, 0, TOP + 0.225, 0.05, 0.3);
    bx(g, 0.18, 0.14, 0.15, D, 0, TOP + 0.09, -0.16);
    for (const [x, y] of [[-0.05, 0.12], [0.05, 0.12], [-0.03, 0.07], [0.03, 0.07]]) bx(g, 0.035, 0.035, 0.02, 0xff3a3a, x, TOP + y, -0.24, 0.9);
    bx(g, 0.03, 0.05, 0.03, 0xf0e6d8, -0.04, TOP + 0.03, -0.24); bx(g, 0.03, 0.05, 0.03, 0xf0e6d8, 0.04, TOP + 0.03, -0.24);
    const legs = [];
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const L = grp(g, s * 0.13, TOP + 0.13, -0.13 + i * 0.09);
      const up = bx(L, 0.2, 0.04, 0.04, D, s * 0.09, 0.04, 0); up.rotation.z = s * 0.45;
      bx(L, 0.04, 0.2, 0.04, D, s * 0.19, -0.04, 0);
      L.rotation.y = s * (i - 1.5) * -0.22;
      legs.push(L);
    }
    g.userData.tick = (t) => legs.forEach((L, i) => { L.rotation.x = Math.sin(t * 9 + i * 1.7) * 0.12; });
  },
  zombiehead(g) {
    const G = 0x6fae4a, DG = 0x4a7a32;
    bx(g, 0.52, 0.52, 0.52, G, 0, 0.235, 0);
    for (const [x, y, z, w, h, d] of [[-0.1, 0.42, 0.1, 0.16, 0.04, 0.2], [0.14, 0.2, 0.2, 0.06, 0.18, 0.14], [-0.2, 0.08, -0.05, 0.1, 0.1, 0.3]]) bx(g, w, h, d, DG, x, y, z);
    bx(g, 0.2, 0.05, 0.18, 0xff8aa8, -0.08, 0.5, -0.04); bx(g, 0.05, 0.02, 0.12, 0xd85a7a, -0.08, 0.53, -0.04);
    bx(g, 0.11, 0.09, 0.02, 0x1a1a1a, -0.1, 0.28, -0.262); bx(g, 0.11, 0.09, 0.02, 0x1a1a1a, 0.1, 0.28, -0.262);
    bx(g, 0.04, 0.04, 0.02, 0xff4a3a, 0.1, 0.28, -0.266, 0.8);
    bx(g, 0.26, 0.06, 0.02, 0x2a1414, 0, 0.12, -0.262);
    for (const x of [-0.08, 0, 0.08]) bx(g, 0.035, 0.035, 0.02, 0xf4f0e0, x, 0.135, -0.266);
    for (let i = 0; i < 3; i++) bx(g, 0.02, 0.07, 0.02, 0x2a3a1a, 0.2 - i * 0.03, 0.42 - i * 0.02, -0.262);
  },
  monsterhood(g) {
    const C = 0x4fd65a, T = 0x2f9a3a;
    bx(g, 0.56, 0.08, 0.56, C, 0, TOP + 0.03, 0);
    bx(g, 0.56, 0.52, 0.06, C, 0, 0.24, 0.26);
    for (const s of [-1, 1]) bx(g, 0.06, 0.44, 0.52, C, s * 0.28, 0.25, -0.01);
    for (let i = 0; i < 9; i++) bx(g, 0.04, 0.06, 0.03, 0xffffff, -0.24 + i * 0.06, TOP - 0.02, -0.27);
    for (const s of [-1, 1]) { bx(g, 0.07, 0.12, 0.07, 0xffd23f, s * 0.18, TOP + 0.13, 0.02); bx(g, 0.045, 0.07, 0.045, 0xffe98a, s * 0.2, TOP + 0.22, 0.02); }
    bx(g, 0.16, 0.12, 0.03, 0xffffff, 0, TOP + 0.06, -0.28); bx(g, 0.07, 0.07, 0.02, 0xd8323a, 0, TOP + 0.06, -0.297, 0.3); bx(g, 0.03, 0.03, 0.02, 0x111111, 0, TOP + 0.06, -0.306);
    for (const z of [-0.1, 0.06, 0.2]) bx(g, 0.05, 0.05, 0.05, T, 0, TOP + 0.095, z);
  },
  eyeball(g) {
    const e = grp(g, 0, TOP + 0.2, 0);
    bx(e, 0.4, 0.4, 0.4, 0xf6f2ea);
    bx(e, 0.24, 0.24, 0.02, 0xd8323a, 0, 0, -0.205, 0.15);
    bx(e, 0.18, 0.18, 0.02, 0xa81a2a, 0, 0, -0.209);
    bx(e, 0.1, 0.1, 0.02, 0x101014, 0, 0, -0.213);
    bx(e, 0.05, 0.05, 0.02, 0xffffff, -0.05, 0.05, -0.217, 0.5);
    for (const [x, y, w, h] of [[0.205, 0.05, 0.02, 0.2], [-0.205, -0.06, 0.02, 0.16], [0.06, 0.205, 0.18, 0.02]]) bx(e, w, h, w === 0.02 ? 0.12 : 0.02, 0xd83a3a, x, y, 0.02);
    g.userData.tick = (t) => { e.rotation.y = Math.sin(t * 0.7) * 0.5; e.rotation.x = Math.sin(t * 1.3) * 0.15; };
  },
  witch(g) {
    const H = 0x2c1c3e, band = 0xff8a2a;
    bx(g, 0.72, 0.03, 0.72, H, 0, TOP + 0.02, 0);
    let y = TOP + 0.035, x = 0, z = 0;
    for (const [w, h] of [[0.42, 0.13], [0.33, 0.12], [0.25, 0.12], [0.17, 0.1], [0.1, 0.09], [0.06, 0.08]]) { bx(g, w, h, w, H, x, y + h / 2, z); y += h; x += 0.018; z += 0.03; }
    bx(g, 0.425, 0.05, 0.425, band, 0, TOP + 0.07, 0);
    bx(g, 0.08, 0.07, 0.02, 0xffd23f, 0, TOP + 0.07, -0.215, 0.3); bx(g, 0.04, 0.03, 0.022, H, 0, TOP + 0.07, -0.216);
    bx(g, 0.05, 0.05, 0.05, 0x8a4fc7, 0.12, y - 0.04, z + 0.06, 0.6);
  },
  gamerset(g) {
    const K = 0x22222c;
    bx(g, 0.52, 0.045, 0.09, K, 0, TOP + 0.03, 0.02);
    for (const s of [-1, 1]) { bx(g, 0.045, 0.2, 0.09, K, s * 0.255, TOP - 0.08, 0.02); bx(g, 0.08, 0.17, 0.17, K, s * 0.26, 0.24, 0.02); bx(g, 0.02, 0.12, 0.12, 0x3ae0ff, s * 0.305, 0.24, 0.02, 1); }
    const boom = bx(g, 0.03, 0.03, 0.22, K, -0.27, 0.15, -0.1); boom.rotation.y = -0.25;
    bx(g, 0.05, 0.05, 0.05, 0xff3a6a, -0.24, 0.14, -0.21, 0.8);
  },
  mushroom(g) {
    const R = 0xd8323a;
    bx(g, 0.6, 0.15, 0.6, R, 0, TOP + 0.08, 0);
    bx(g, 0.46, 0.09, 0.46, R, 0, TOP + 0.19, 0);
    bx(g, 0.3, 0.06, 0.3, R, 0, TOP + 0.26, 0);
    for (const [x, y, z, s] of [[0.12, 0.29, 0.05, 0.08], [-0.1, 0.24, -0.14, 0.07], [-0.12, 0.24, 0.14, 0.06], [0.301, 0.09, -0.08, 0.08], [-0.301, 0.1, 0.06, 0.07], [0.1, 0.1, -0.301, 0.07], [-0.12, 0.08, 0.301, 0.08]]) bx(g, s, s, s, 0xfff8ec, x, TOP + y, z);
    bx(g, 0.56, 0.02, 0.56, 0xf0dcc0, 0, TOP + 0.005, 0);
  },
  frog(g) {
    const G = 0x58c24a, L = 0xc8f08a;
    const f = grp(g, 0, TOP, 0.02);
    bx(f, 0.3, 0.15, 0.3, G, 0, 0.085, 0);
    bx(f, 0.24, 0.02, 0.2, L, 0, 0.17, -0.02);
    for (const s of [-1, 1]) {
      bx(f, 0.1, 0.1, 0.1, G, s * 0.09, 0.2, -0.1); bx(f, 0.07, 0.07, 0.02, 0xffffff, s * 0.09, 0.21, -0.151); bx(f, 0.035, 0.05, 0.02, 0x111111, s * 0.09, 0.205, -0.158);
      bx(f, 0.08, 0.08, 0.16, G, s * 0.16, 0.05, 0.06); bx(f, 0.09, 0.03, 0.08, G, s * 0.15, 0.015, -0.14);
    }
    bx(f, 0.18, 0.02, 0.02, 0x2a5a1a, 0, 0.11, -0.151);
    bx(f, 0.05, 0.03, 0.02, 0xff7a9a, 0.05, 0.13, -0.152);
    g.userData.tick = (t) => { f.position.y = TOP + Math.max(0, Math.sin(t * 3)) * 0.03; };
  },
  antennae(g) {
    const B = 0x2a2a34;
    bx(g, 0.47, 0.04, 0.06, B, 0, TOP - 0.015, -0.05);
    const st = [];
    for (const s of [-1, 1]) {
      const a = grp(g, s * 0.1, TOP, -0.05);
      bx(a, 0.03, 0.22, 0.03, B, 0, 0.11, 0);
      bx(a, 0.075, 0.075, 0.075, 0xffd23f, 0, 0.24, 0, 0.9);
      a.rotation.z = -s * 0.3;
      st.push(a);
    }
    g.userData.tick = (t) => st.forEach((a, i) => { a.rotation.x = Math.sin(t * 4 + i) * 0.18; });
  },
  tricorn(g) {
    const K = 0x2a2026, gold = 0xffcf3a;
    bx(g, 0.4, 0.17, 0.4, K, 0, TOP + 0.09, 0);
    for (const [x, z, ry] of [[0, 0.22, 0], [-0.19, -0.1, 1.05], [0.19, -0.1, -1.05]]) {
      const w = bx(g, 0.56, 0.14, 0.05, K, x, TOP + 0.08, z); w.rotation.y = ry;
      const t = bx(g, 0.56, 0.025, 0.055, gold, x, TOP + 0.15, z); t.rotation.y = ry;
    }
    const fe = grp(g, 0.14, TOP + 0.17, 0.08);
    for (let i = 0; i < 4; i++) bx(fe, 0.05, 0.08, 0.03, i % 2 ? 0xff4a4a : 0xffffff, i * 0.03, i * 0.06, i * 0.035);
  },
  knighthelm(g) {
    const S = 0xb4bccb, D = 0x7d8492;
    bx(g, 0.52, 0.5, 0.52, S, 0, 0.235, 0);
    bx(g, 0.54, 0.05, 0.54, D, 0, 0.36, 0);
    bx(g, 0.4, 0.045, 0.02, 0x15151a, 0, 0.27, -0.262);
    for (const x of [-0.1, -0.05, 0.05, 0.1]) bx(g, 0.025, 0.025, 0.02, 0x15151a, x, 0.15, -0.262);
    bx(g, 0.05, 0.3, 0.02, D, 0, 0.12, -0.264);
    for (let i = 0; i < 5; i++) bx(g, 0.06, 0.08, 0.12, 0xd8323a, 0, TOP + 0.08 + Math.sin(i * 0.6) * 0.08, -0.12 + i * 0.09);
  },
  ufo(g) {
    const u = grp(g, 0, TOP + 0.32, 0);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.18, 0.07, 14), lambert(0xa8b4c8));
    u.add(disc);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8af0ff, transparent: true, opacity: 0.7, emissive: 0x3ac0e0, emissiveIntensity: 0.4 }));
    dome.position.y = 0.03; u.add(dome);
    bx(u, 0.06, 0.06, 0.06, 0x7cff5a, 0, 0.07, 0, 0.6);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; bx(u, 0.04, 0.03, 0.04, i % 2 ? 0xffd23f : 0xff4ad8, Math.cos(a) * 0.23, -0.01, Math.sin(a) * 0.23, 1); }
    glass(u, 0.08, 0.26, 0.08, 0xc8ffd0, 0, -0.17, 0, 0.25, 0.6);
    g.userData.spin = u; g.userData.spinSpeed = 2.2;
    g.userData.tick = (t) => { u.position.y = TOP + 0.32 + Math.sin(t * 2) * 0.03; };
  },
  cake(g) {
    bx(g, 0.44, 0.13, 0.44, 0xff9ac8, 0, TOP + 0.07, 0);
    for (let i = 0; i < 8; i++) bx(g, 0.055, 0.04 + (i % 3) * 0.02, 0.45, 0xfffaf0, -0.19 + i * 0.055, TOP + 0.12, 0);
    bx(g, 0.28, 0.1, 0.28, 0x8a4a2a, 0, TOP + 0.185, 0);
    bx(g, 0.29, 0.03, 0.29, 0xfffaf0, 0, TOP + 0.235, 0);
    for (const [x, z, c] of [[0.08, 0.06, 0xd8323a], [-0.06, -0.08, 0x4fd65a], [-0.08, 0.08, 0x3f7bff]]) bx(g, 0.04, 0.03, 0.04, c, x, TOP + 0.26, z);
    bx(g, 0.035, 0.12, 0.035, 0x7ac8ff, 0, TOP + 0.31, 0);
    const fl = bx(g, 0.04, 0.06, 0.04, 0xffb43a, 0, TOP + 0.4, 0, 1.4);
    g.userData.tick = (t) => { fl.scale.y = 0.8 + Math.sin(t * 17) * 0.25; };
  },
  sprout(g) {
    bx(g, 0.03, 0.14, 0.03, 0x4a9a32, 0.02, TOP + 0.07, 0);
    const l1 = bx(g, 0.14, 0.03, 0.07, 0x7ad84a, 0.08, TOP + 0.15, 0); l1.rotation.z = 0.35;
    const l2 = bx(g, 0.12, 0.03, 0.06, 0x6ac83a, -0.04, TOP + 0.13, 0); l2.rotation.z = -0.4;
  },
};

// ============================================================ face things (head frame)
export const MORE_FACES = {
  goggles(g) {
    const K = 0x23232c;
    for (const s of [-1, 1]) bx(g, 0.02, 0.06, 0.47, K, s * 0.236, 0.24, 0);
    bx(g, 0.47, 0.06, 0.02, K, 0, 0.24, 0.236);
    bx(g, 0.44, 0.15, 0.03, 0xf4f4f8, 0, 0.24, FZ - 0.005);
    glass(g, 0.4, 0.11, 0.02, 0xff9a2a, 0, 0.24, FZ - 0.02, 0.85, 0.35);
    bx(g, 0.1, 0.025, 0.022, 0xffffff, -0.11, 0.27, FZ - 0.031, 0.6);
  },
  pixelshades(g) {
    const K = 0x111116;
    bx(g, 0.46, 0.045, 0.02, K, 0, 0.28, FZ);
    for (const s of [-1, 1]) {
      bx(g, 0.17, 0.05, 0.02, K, s * 0.11, 0.24, FZ); bx(g, 0.11, 0.05, 0.02, K, s * 0.11 + s * -0.03, 0.195, FZ);
      bx(g, 0.03, 0.03, 0.022, 0xffffff, s * 0.11 - 0.05, 0.255, FZ - 0.002); bx(g, 0.03, 0.03, 0.022, 0xffffff, s * 0.11 - 0.02, 0.225, FZ - 0.002);
    }
  },
  eyepatch(g) {
    bx(g, 0.13, 0.12, 0.02, 0x15151a, 0.1, 0.235, FZ - 0.002);
    const s1 = bx(g, 0.34, 0.025, 0.02, 0x15151a, -0.04, 0.3, FZ - 0.001); s1.rotation.z = -0.32;
    for (const x of [-1, 1]) bx(g, 0.02, 0.025, 0.47, 0x15151a, x * 0.236, x > 0 ? 0.25 : 0.36, 0);
  },
  snorkel(g) {
    const T = 0x1fb8b0;
    bx(g, 0.42, 0.17, 0.03, T, 0, 0.235, FZ - 0.005);
    glass(g, 0.36, 0.12, 0.02, 0xbff4ff, 0, 0.235, FZ - 0.02, 0.6, 0.3);
    for (const s of [-1, 1]) bx(g, 0.02, 0.05, 0.47, T, s * 0.236, 0.24, 0);
    bx(g, 0.05, 0.05, 0.05, 0xff8a2a, 0.24, 0.12, -0.12);
    bx(g, 0.05, 0.4, 0.05, 0xff8a2a, 0.27, 0.32, -0.08);
    bx(g, 0.07, 0.06, 0.07, 0x1fb8b0, 0.27, 0.54, -0.08);
  },
  bandana(g) {
    const R = 0xd8323a;
    bx(g, 0.47, 0.13, 0.02, R, 0, 0.1, FZ - 0.002);
    bx(g, 0.26, 0.06, 0.02, R, 0, 0.02, FZ - 0.003); bx(g, 0.1, 0.05, 0.02, R, 0, -0.03, FZ - 0.004);
    for (const [x, y] of [[-0.15, 0.12], [0.02, 0.08], [0.16, 0.13], [-0.05, 0.03]]) bx(g, 0.025, 0.025, 0.022, 0xffffff, x, y, FZ - 0.005);
    for (const s of [-1, 1]) bx(g, 0.02, 0.1, 0.47, R, s * 0.236, 0.12, 0);
    bx(g, 0.08, 0.08, 0.05, R, 0, 0.14, 0.255); bx(g, 0.04, 0.14, 0.03, R, 0.03, 0.06, 0.27);
  },
};

// ============================================================ backs (torso frame)
// A back function returns wing pivots that flap (or []).
export const MORE_BACKS = {
  bigpack(g) {
    const B = 0x8a5a32, D = 0x6a4224;
    bx(g, 0.36, 0.42, 0.17, B, 0, 0.36, 0.2);
    bx(g, 0.37, 0.14, 0.18, D, 0, 0.5, 0.2);
    bx(g, 0.06, 0.05, 0.02, 0xffcf3a, 0, 0.45, 0.295);
    for (const s of [-1, 1]) bx(g, 0.07, 0.16, 0.12, D, s * 0.215, 0.28, 0.2);
    bx(g, 0.46, 0.11, 0.11, 0x4a8a3a, 0, 0.62, 0.2); bx(g, 0.47, 0.03, 0.115, 0x2a2a34, 0.12, 0.62, 0.2); bx(g, 0.47, 0.03, 0.115, 0x2a2a34, -0.12, 0.62, 0.2);
    bx(g, 0.22, 0.12, 0.04, D, 0, 0.24, 0.3);
    return [];
  },
  turtle(g) {
    bx(g, 0.44, 0.52, 0.11, 0xd8c08a, 0, 0.36, 0.17);
    bx(g, 0.4, 0.46, 0.08, 0x3f8a3a, 0, 0.36, 0.25);
    for (const [x, y] of [[0, 0.36], [-0.11, 0.5], [0.11, 0.5], [-0.11, 0.22], [0.11, 0.22], [0, 0.56], [0, 0.16]]) bx(g, 0.1, 0.1, 0.02, 0x6ac24a, x, y, 0.295);
    return [];
  },
  guitar(g) {
    const r = grp(g, 0, 0.36, 0.17);
    r.rotation.z = 0.65;
    bx(r, 0.3, 0.2, 0.08, 0xd8323a, 0, -0.14, 0); bx(r, 0.24, 0.16, 0.08, 0xd8323a, 0, 0.03, 0);
    bx(r, 0.08, 0.06, 0.085, 0x15151a, 0, -0.05, 0.001);
    bx(r, 0.18, 0.04, 0.086, 0xf4f4f8, 0, -0.16, 0.001);
    bx(r, 0.05, 0.48, 0.04, 0x7a4a22, 0, 0.34, -0.01);
    bx(r, 0.09, 0.1, 0.045, 0x15151a, 0, 0.62, -0.01);
    return [];
  },
  quiver(g) {
    const q = grp(g, 0.04, 0.38, 0.18);
    q.rotation.z = -0.45;
    bx(q, 0.13, 0.42, 0.13, 0x8a5a32, 0, 0, 0); bx(q, 0.135, 0.04, 0.135, 0xffcf3a, 0, 0.16, 0); bx(q, 0.135, 0.04, 0.135, 0xffcf3a, 0, -0.16, 0);
    for (const [x, z, c] of [[-0.03, -0.02, 0xff4a4a], [0.03, 0.02, 0x3f7bff], [0, 0.03, 0xffffff]]) { bx(q, 0.02, 0.2, 0.02, 0xd8b88a, x, 0.3, z); bx(q, 0.05, 0.08, 0.02, c, x, 0.4, z); }
    return [];
  },
  balloons(g) {
    const b = grp(g, 0.12, 0.5, 0.15);
    const cols = [0xff4a6a, 0x3fb8ff, 0xffd23f];
    const tops = [[-0.15, 0.85, 0.05], [0.1, 0.95, -0.02], [0.02, 0.72, 0.12]];
    tops.forEach(([x, y, z], i) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), new THREE.MeshLambertMaterial({ color: cols[i], emissive: cols[i], emissiveIntensity: 0.12 }));
      s.scale.y = 1.15; s.position.set(x, y, z); b.add(s);
      bx(b, 0.03, 0.04, 0.03, cols[i], x, y - 0.18, z);
      const dir = new THREE.Vector3(x, y - 0.2, z), len = dir.length();
      const str = bx(b, 0.008, len, 0.008, 0xf4f4f8, x / 2, (y - 0.2) / 2, z / 2);
      str.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    });
    g.userData.tick = (t, speed) => { b.rotation.z = Math.sin(t * 1.4) * 0.08 - Math.min(0.4, speed * 0.04); b.rotation.x = 0.1 + Math.min(0.5, speed * 0.05); };
    return [];
  },
  katana(g) {
    const k = grp(g, 0, 0.36, 0.16);
    k.rotation.z = -0.75;
    bx(k, 0.06, 0.58, 0.045, 0x1d1d24, 0, -0.05, 0);
    bx(k, 0.065, 0.03, 0.05, 0xc8323a, 0, 0.12, 0); bx(k, 0.065, 0.03, 0.05, 0xc8323a, 0, -0.25, 0);
    bx(k, 0.14, 0.03, 0.08, 0xffcf3a, 0, 0.25, 0);
    for (let i = 0; i < 4; i++) bx(k, 0.05, 0.035, 0.05, i % 2 ? 0xf4f4f8 : 0x1d1d24, 0, 0.29 + i * 0.035, 0);
    return [];
  },
  mechwings(g) {
    const make = (side) => {
      const w = grp(g, side * 0.08, 0.5, 0.15);
      bx(w, 0.5, 0.06, 0.03, 0x9aa6b8, side * 0.25, 0, 0);
      bx(w, 0.4, 0.05, 0.03, 0x7d8492, side * 0.2, -0.08, 0);
      bx(w, 0.28, 0.05, 0.03, 0x9aa6b8, side * 0.14, -0.16, 0);
      bx(w, 0.06, 0.04, 0.035, 0xff7a2a, side * 0.48, 0, 0.005, 0.8);
      return w;
    };
    bx(g, 0.2, 0.28, 0.1, 0x5a6270, 0, 0.42, 0.17);
    for (const s of [-1, 1]) bx(g, 0.07, 0.07, 0.07, 0x3ae0ff, s * 0.05, 0.27, 0.2, 1.2);
    return [make(1), make(-1)];
  },
  slimepack(g) {
    const s = grp(g, 0, 0.38, 0.24);
    glass(s, 0.34, 0.34, 0.24, 0x6ae04a, 0, 0, 0, 0.7, 0.2);
    bx(s, 0.14, 0.14, 0.1, 0x3a9a2a, 0, -0.03, 0);
    for (const x of [-0.07, 0.07]) { bx(s, 0.06, 0.06, 0.02, 0x15151a, x, 0.06, 0.125); bx(s, 0.02, 0.02, 0.022, 0xffffff, x - 0.01, 0.07, 0.13); }
    g.userData.tick = (t) => { const k = Math.sin(t * 5) * 0.05; s.scale.set(1 + k, 1 - k, 1 + k); };
    return [];
  },
};

// ============================================================ shoulders
const SHOULDERS = {
  cat(o) {
    const t = grp(o.torso, 0.33, 0.69, 0.02), C = 0x2e2244;
    bx(t, 0.16, 0.11, 0.28, C, 0, 0.05, 0.02);
    const head = grp(t, 0, 0.1, -0.15);
    bx(head, 0.15, 0.13, 0.13, C);
    for (const s of [-1, 1]) { bx(head, 0.04, 0.05, 0.03, C, s * 0.05, 0.085, 0); bx(head, 0.035, 0.035, 0.02, 0x9aff3a, s * 0.035, 0.01, -0.066, 1); }
    bx(head, 0.03, 0.02, 0.02, 0xff9ab8, 0, -0.025, -0.066);
    bx(t, 0.15, 0.04, 0.05, C, 0.03, -0.02, -0.08); bx(t, 0.15, 0.04, 0.05, C, 0.03, -0.02, 0.1);
    bx(t, 0.06, 0.03, 0.06, 0xffcf3a, 0, 0.0, -0.1);
    const tail = grp(t, 0, 0.05, 0.16);
    bx(tail, 0.04, 0.04, 0.16, C, 0, 0, 0.08);
    o.tick = (tt) => { tail.rotation.y = Math.sin(tt * 2.2) * 0.5; head.rotation.y = Math.sin(tt * 0.6) * 0.35; };
  },
  parrot(o) {
    const t = grp(o.torso, 0.33, 0.69, 0.02);
    bx(t, 0.11, 0.16, 0.11, 0xe8323a, 0, 0.1, 0);
    const head = grp(t, 0, 0.22, -0.01);
    bx(head, 0.1, 0.1, 0.1, 0xe8323a); bx(head, 0.04, 0.05, 0.05, 0xffcf3a, 0, -0.01, -0.07);
    for (const s of [-1, 1]) bx(head, 0.02, 0.025, 0.025, 0x111111, s * 0.051, 0.02, -0.02);
    for (const s of [-1, 1]) bx(t, 0.02, 0.13, 0.1, 0x2f6fe8, s * 0.065, 0.09, 0.01);
    bx(t, 0.06, 0.2, 0.03, 0x3fd6ff, 0, -0.04, 0.07);
    bx(t, 0.05, 0.03, 0.04, 0x8a8a8a, -0.02, 0.015, -0.02); bx(t, 0.05, 0.03, 0.04, 0x8a8a8a, 0.02, 0.015, -0.02);
    o.tick = (tt) => { head.rotation.x = Math.max(0, Math.sin(tt * 3)) * 0.4; head.rotation.y = Math.sin(tt * 0.9) * 0.6; };
  },
  owl(o) {
    const t = grp(o.torso, 0.33, 0.69, 0.02), Br = 0x8a6a4a;
    bx(t, 0.17, 0.2, 0.15, Br, 0, 0.11, 0);
    bx(t, 0.12, 0.12, 0.02, 0xe8d8b8, 0, 0.08, -0.076);
    for (const s of [-1, 1]) {
      bx(t, 0.065, 0.065, 0.02, 0xffffff, s * 0.045, 0.16, -0.077); bx(t, 0.035, 0.035, 0.02, 0xffb000, s * 0.045, 0.16, -0.083, 0.4); bx(t, 0.015, 0.015, 0.02, 0x111111, s * 0.045, 0.16, -0.088);
      bx(t, 0.035, 0.05, 0.035, Br, s * 0.06, 0.235, 0); bx(t, 0.02, 0.14, 0.12, 0x6a4a32, s * 0.09, 0.1, 0.01);
    }
    bx(t, 0.025, 0.03, 0.02, 0xffb000, 0, 0.12, -0.085);
    o.tick = (tt) => { t.rotation.y = Math.sin(tt * 0.5) * 0.5; };
  },
  slimebuddy(o) {
    const t = grp(o.torso, 0.33, 0.69, 0.02);
    const s = grp(t, 0, 0.08, 0);
    glass(s, 0.16, 0.16, 0.16, 0x6ae04a, 0, 0, 0, 0.75, 0.2);
    bx(s, 0.07, 0.07, 0.07, 0x3a9a2a, 0, -0.01, 0);
    for (const x of [-0.04, 0.04]) bx(s, 0.03, 0.03, 0.02, 0x15151a, x, 0.03, -0.082);
    bx(s, 0.05, 0.015, 0.02, 0x15151a, 0, -0.02, -0.082);
    o.tick = (tt) => { const h = Math.abs(Math.sin(tt * 3)); s.position.y = 0.08 + h * 0.06; s.scale.set(1 + (1 - h) * 0.1, 1 - (1 - h) * 0.12, 1 + (1 - h) * 0.1); };
  },
  pauldrons(o) {
    for (const [arm, s] of [[o.armR, 1], [o.armL, -1]]) {
      const p = grp(arm, s * 0.015, 0.1, 0);
      bx(p, 0.3, 0.07, 0.3, 0xffcf3a, 0, 0.04, 0);
      bx(p, 0.27, 0.06, 0.29, 0xe0a820, s * 0.02, -0.03, 0);
      bx(p, 0.25, 0.05, 0.28, 0xffcf3a, s * 0.035, -0.09, 0);
      bx(p, 0.06, 0.06, 0.04, 0xd8323a, s * 0.06, 0.04, -0.15, 0.4);
      bx(p, 0.04, 0.09, 0.04, 0xfff0a0, s * 0.11, 0.1, 0);
    }
  },
  dragonling(o) {
    const t = grp(o.torso, 0.33, 0.69, 0.02), O = 0xff7a2a, Y = 0xffd23f;
    bx(t, 0.12, 0.12, 0.2, O, 0, 0.07, 0.02);
    bx(t, 0.08, 0.03, 0.16, Y, 0, 0.015, 0.0);
    const head = grp(t, 0, 0.16, -0.1);
    bx(head, 0.1, 0.09, 0.12, O); bx(head, 0.07, 0.05, 0.06, O, 0, -0.015, -0.08);
    for (const s of [-1, 1]) { bx(head, 0.02, 0.06, 0.02, 0xfff0d0, s * 0.035, 0.07, 0.03); bx(head, 0.025, 0.025, 0.02, 0x111111, s * 0.051, 0.015, -0.03); }
    const wings = [];
    for (const s of [-1, 1]) { const w = grp(t, s * 0.06, 0.12, 0.02); bx(w, 0.16, 0.02, 0.12, 0xd8323a, s * 0.08, 0, 0); wings.push(w); }
    const tail = grp(t, 0, 0.06, 0.12); bx(tail, 0.05, 0.05, 0.16, O, 0, 0, 0.08); bx(tail, 0.06, 0.06, 0.03, Y, 0, 0, 0.17);
    o.tick = (tt) => { wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (0.3 + Math.sin(tt * 9) * 0.5); }); tail.rotation.y = Math.sin(tt * 2) * 0.4; head.rotation.y = Math.sin(tt * 0.7) * 0.4; };
  },
};

Object.assign(SHOULDERS, EVENT_SHOULDERS);   // seasonal event buddies (Blender models)

export function createShoulder(id) {
  const fn = SHOULDERS[id];
  if (!fn) return null;
  const o = { torso: new THREE.Group(), armR: new THREE.Group(), armL: new THREE.Group(), tick: null };
  fn(o);
  return o;
}

// ============================================================ hands (arm frame, both arms)
const HANDS = {
  firehands(g, s, ticks) {
    const fl = [];
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      fl.push(bx(g, 0.07, 0.12, 0.07, i % 2 ? 0xff7a1a : 0xffd23f, Math.cos(a) * 0.12, -0.5, Math.sin(a) * 0.12, 1.4));
    }
    fl.push(bx(g, 0.1, 0.14, 0.1, 0xffe98a, 0, -0.6, 0, 1.6));
    ticks.push((t) => fl.forEach((f, i) => { const k = 0.6 + Math.abs(Math.sin(t * 11 + i * 1.9)) * 0.9; f.scale.set(1, k, 1); f.position.y = (i === 7 ? -0.6 : -0.5) + k * 0.05; }));
  },
  slimehands(g, s, ticks) {
    glass(g, 0.27, 0.22, 0.27, 0x6ae04a, 0, -0.47, 0, 0.75, 0.25);
    const drips = [[0.08, 0.06], [-0.06, -0.08], [0.02, 0.1]].map(([x, z]) => glass(g, 0.05, 0.08, 0.05, 0x6ae04a, x, -0.61, z, 0.8, 0.25));
    ticks.push((t) => drips.forEach((d, i) => { const k = (t * 0.8 + i * 0.33) % 1; d.scale.y = 0.5 + k * 1.2; d.position.y = -0.6 - k * 0.04; }));
  },
  boxing(g, s) {
    bx(g, 0.28, 0.24, 0.3, 0xd8323a, 0, -0.5, -0.01);
    bx(g, 0.24, 0.12, 0.1, 0xd8323a, 0, -0.47, -0.17);
    bx(g, 0.26, 0.06, 0.26, 0xf4f4f8, 0, -0.36, 0);
    bx(g, 0.1, 0.06, 0.02, 0xffffff, s * 0.06, -0.44, -0.16, 0.3);
  },
  claws(g) {
    bx(g, 0.255, 0.18, 0.255, 0x3a2a4a, 0, -0.47, 0);
    for (let i = 0; i < 6; i++) bx(g, 0.04, 0.05, 0.05, 0x5a4a6a, -0.1 + (i % 3) * 0.1, -0.38, i < 3 ? -0.12 : 0.12);
    for (const x of [-0.08, 0, 0.08]) { const c = bx(g, 0.035, 0.14, 0.035, 0xf4f0e0, x, -0.6, -0.1); c.rotation.x = -0.5; }
  },
  icehands(g, s, ticks) {
    const shards = [];
    for (const [x, y, z, h, r] of [[0.11, -0.45, 0, 0.18, 0.4], [-0.11, -0.5, 0.04, 0.14, -0.5], [0, -0.48, -0.12, 0.16, 0.3], [0.04, -0.44, 0.12, 0.12, -0.3], [0, -0.62, 0, 0.1, 0]]) {
      const m = glass(g, 0.06, h, 0.06, 0xaef0ff, x, y, z, 0.8, 0.5); m.rotation.z = r; m.rotation.x = r * 0.5; shards.push(m);
    }
    ticks.push((t) => shards.forEach((m, i) => { m.material.emissiveIntensity = 0.4 + Math.sin(t * 3 + i) * 0.2; }));
  },
};

export function createHands(id) {
  const fn = HANDS[id];
  if (!fn) return null;
  const ticks = [];
  const out = [1, -1].map((s) => { const g = new THREE.Group(); fn(g, s, ticks); return g; });
  out[0].userData.tick = (t, speed, air) => ticks.forEach((f) => f(t, speed, air));
  return out;
}

// ============================================================ boots (leg frame, both legs)
const BOOTS = {
  rocket(g, s, ticks) {
    bx(g, 0.27, 0.22, 0.3, 0xb4bccb, 0, -0.57, -0.01);
    bx(g, 0.275, 0.05, 0.305, 0xd8323a, 0, -0.5, -0.01);
    bx(g, 0.1, 0.1, 0.08, 0x5a6270, 0, -0.58, 0.18);
    const f = bx(g, 0.07, 0.12, 0.07, 0xff9a2a, 0, -0.66, 0.2, 1.5);
    ticks.push((t, speed, air) => { f.scale.y = (air ? 1.6 : 0.5) + Math.random() * 0.6; f.position.y = -0.66 - f.scale.y * 0.04; });
  },
  cloud(g, s, ticks) {
    const puffs = [[0, -0.64, 0, 0.3], [0.12, -0.6, -0.1, 0.16], [-0.12, -0.61, 0.08, 0.17], [0.05, -0.58, 0.14, 0.14], [-0.06, -0.59, -0.15, 0.15]].map(([x, y, z, w]) => bx(g, w, w * 0.6, w, 0xffffff, x, y, z, 0.25));
    ticks.push((t) => puffs.forEach((p, i) => { p.position.y += Math.sin(t * 2 + i) * 0.0008; }));
  },
  flippers(g) {
    bx(g, 0.26, 0.12, 0.26, 0x3fae4a, 0, -0.62, 0);
    bx(g, 0.3, 0.04, 0.34, 0x58c24a, 0, -0.66, -0.2);
    for (const x of [-0.1, 0, 0.1]) bx(g, 0.03, 0.045, 0.3, 0x2f8a3a, x, -0.655, -0.2);
  },
  skates(g) {
    bx(g, 0.26, 0.2, 0.3, 0xf4f4f8, 0, -0.58, -0.01);
    bx(g, 0.265, 0.05, 0.305, 0xff7ad9, 0, -0.5, -0.01);
    bx(g, 0.24, 0.04, 0.32, 0x3a3a44, 0, -0.68, -0.01);
    for (const z of [-0.11, 0.09]) for (const x of [-0.08, 0.08]) bx(g, 0.05, 0.07, 0.07, 0xffd23f, x, -0.725, z, 0.2);
  },
};

export function createBoots(id) {
  const fn = BOOTS[id];
  if (!fn) return null;
  const ticks = [];
  const out = [1, -1].map((s) => { const g = new THREE.Group(); fn(g, s, ticks); return g; });
  out[0].userData.tick = (t, speed, air) => ticks.forEach((f) => f(t, speed, air));
  return out;
}
