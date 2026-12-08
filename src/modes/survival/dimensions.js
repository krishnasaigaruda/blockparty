// Survival dimensions, gameplay side: the Ember Depths (reached through a
// Rift Portal you build from obsidian and light with a Spark Striker) and the
// Far Isles (reached through the Far Gate in a stronghold's portal room once
// its twelve Seeker Frames hold a Seeker Eye). The Far Isles' main island has
// ten obsidian pillars topped by Heart Crystals that heal the Void Dragon;
// when the dragon falls the exit gate opens, a Wyrm Egg appears and a gateway
// leads to the outer islands: plateaus, crystal fields, dark highlands and
// driftreed forests, joined by stepping stones, with violet spires, ruins
// and sky docks guarded by Shellboxes (their homing bullets make you float).
// The ships at the docks hold vault chests with Glider Wings. Eating a Drift
// Fruit (from driftreed pods) blinks you a short way in a random direction.
//
// Storage: see dimgen.js (one world, a band of x per dimension). The dimension
// of anything is dimOfX(x), so saving a player's position saves where they
// are; joiners and clients follow automatically.
//
// Host: portals, travel, spawning, the dimension mobs' AI (they move their
// own bodies: MOBS[k].selfMoved), projectiles, clouds. Every machine: sky and
// fog per dimension, music, crystal beams, projectile and cloud visuals.
import * as THREE from 'three';
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { setMusic } from '../../engine/audio.js';
import { ITEMS } from '../../engine/game/items.js';
import { MOBS, findSpawnSpot } from '../../game/mobs.js';
import { buildCreature, wrapModel } from '../../cosmetics/pets.js';
import { getModel } from '../../cosmetics/glb.js';
import { applyEffect, launch } from './throwables.js';
import { strikeFire } from './fluids.js';
import {
  ARRIVAL_SPOT, EX, EZ, LAVA_Y, MAIN_TOP, NETHER_MAX_X, OUTER_ARRIVAL, dimOfX, gatewayCells, toNether, toOver, wrapDimensions,
} from './dimgen.js';

export { dimOfX } from './dimgen.js';
export const DIM_NAMES = { over: 'Overworld', nether: 'Ember Depths', end: 'Far Isles' };

// ====================================================================== mobs
// Every creature here is a Blender model (assets/models/<kind>.glb, made by
// tools/blender/dimmobs.py, already sized in blocks) whose named parts the
// animations below move. Until that model has loaded, the box model listed
// with it stands in (units are 1/16 of `unit` blocks), and it swaps itself
// for the real one as soon as the model is ready.
function glbCreature(kind, def) {
  const scene = getModel(kind);
  if (!scene) return null;
  const c = wrapModel(scene, def, { shadowR: def.width * 0.6, flags: def.anim ?? {} });
  scene.traverse((o) => { if (o !== scene && o.name && !c.parts[o.name]) c.parts[o.name] = o; });
  // Parts that hang off other parts (exported side by side): the dragon's
  // head rides on its neck, the jaw on the head, the tail tip on the tail,
  // each outer wing on the inner one.
  for (const [child, parent] of [['head', 'neck'], ['jaw', 'head'], ['tail2', 'tail'], ['wingL2', 'wingL'], ['wingR2', 'wingR']]) {
    const a = c.parts[child], b = c.parts[parent];
    if (a && b && a.parent !== b) b.attach(a);
  }
  if (def.fly || def.noShadow) c.root.userData.shadow.visible = false;
  c.glb = true;
  return c;
}

// fallback: a box model def (buildCreature) or a function building one.
function dimModel(kind, fallback, extra) {
  return (def) => {
    const make = () => (typeof fallback === 'function' ? fallback(def) : buildCreature(fallback, { unit: def.unit }));
    const outer = new THREE.Group();
    let c = glbCreature(kind, def) ?? make();
    outer.add(c.root);
    let t = Math.random() * 10, check = 0, vy = 0, first = true;
    const last = new THREE.Vector3(), now = new THREE.Vector3();
    const view = {
      root: outer, model: c, def,
      animate: (dt, o) => {
        t += dt;
        if (!c.glb && (check -= dt) <= 0) {
          check = 1;
          const g = glbCreature(kind, def);
          if (g) { outer.remove(c.root); c = g; view.model = c; outer.add(c.root); }
        }
        outer.getWorldPosition(now);
        if (!first && dt > 0) vy += ((now.y - last.y) / dt - vy) * Math.min(1, dt * 4);
        first = false; last.copy(now);
        if (o.attack) c.body.userData.attack = 1;
        extra(c, t, dt, o, vy);
        if (c.body.userData.attack) c.body.userData.attack = Math.max(0, c.body.userData.attack - dt * 2);
      },
    };
    return view;
  };
}

const DRAGON = {
  boxes: [
    [10, 8, 18, 0x3e2c62, 0, 5, 0], [8, 2, 16, 0x7a5aa8, 0, 0.6, 0],
    ...[-6, -2, 2, 6].map((z) => [1.2, 2.6, 2, 0xc080ff, 0, 10, z]),
    [5, 5, 7, 0x3e2c62, 0, 7, -11, 'head'], [6, 5, 8, 0x3e2c62, 0, 8, -18, 'head'], [5, 3, 5, 0x4a3670, 0, 7, -23.5, 'head'],
    [4.6, 1.4, 6, 0x7a5aa8, 0, 5.4, -21, 'head'], [1.3, 1.1, 0.6, 0xff4ad8, -2.2, 9.4, -21.8, 'head'], [1.3, 1.1, 0.6, 0xff4ad8, 2.2, 9.4, -21.8, 'head'],
    [1, 1, 5, 0xd8c8f0, -2, 11, -15, 'head'], [1, 1, 5, 0xd8c8f0, 2, 11, -15, 'head'], [1.2, 2, 1.2, 0xc080ff, 0, 11, -12, 'head'],
    [6, 6, 10, 0x3e2c62, 0, 5, 13, 'tail'], [4, 4, 10, 0x3e2c62, 0, 5, 22, 'tail'], [2.5, 2.5, 9, 0x4a3670, 0, 5, 31, 'tail'],
    [0.6, 4, 5, 0xc080ff, 0, 7.5, 34, 'tail'], [1, 2, 2, 0xc080ff, 0, 9, 14, 'tail'], [1, 2, 2, 0xc080ff, 0, 8, 22, 'tail'],
    [3, 5, 3, 0x3e2c62, -4, -0.5, -5, 'legFL'], [3, 5, 3, 0x3e2c62, 4, -0.5, -5, 'legFR'], [3, 5, 3, 0x3e2c62, -4, -0.5, 6, 'legBL'], [3, 5, 3, 0x3e2c62, 4, -0.5, 6, 'legBR'],
    [22, 1.4, 2, 0x2a1c40, -16, 9, -4, 'wingL'], [22, 0.5, 14, 0x5e3c96, -16, 8.6, 3, 'wingL'], [16, 0.4, 9, 0x6e48a8, -32, 8.6, 0, 'wingL'], [1.2, 1.2, 12, 0x2a1c40, -26, 9, 1, 'wingL'],
    [22, 1.4, 2, 0x2a1c40, 16, 9, -4, 'wingR'], [22, 0.5, 14, 0x5e3c96, 16, 8.6, 3, 'wingR'], [16, 0.4, 9, 0x6e48a8, 32, 8.6, 0, 'wingR'], [1.2, 1.2, 12, 0x2a1c40, 26, 9, 1, 'wingR'],
  ],
};
const WISP = {
  glow: 0xff8a2a,
  boxes: [
    [8, 8, 8, 0xffb43a, 0, 14, 0], [5, 5, 5, 0xfff0a0, 0, 14, 0],
    ...[[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]].map(([x, z]) => [1.2, 11, 1.2, 0x2a1a14, x, 14, z]),
    [10, 1.2, 10, 0x2a1a14, 0, 19.6, 0], [10, 1.2, 10, 0x2a1a14, 0, 8.4, 0],
    [3, 3, 3, 0xff6a1a, 0, 22, 0], [2, 2, 2, 0xffd04a, 1.5, 23.5, 1], [1.6, 2.4, 1.6, 0xff6a1a, -1.5, 21.4, -1.5],
    [1.2, 0.8, 0.4, 0x3a0a04, -1.4, 15, -4.1], [1.2, 0.8, 0.4, 0x3a0a04, 1.4, 15, -4.1],
    ...[[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5]].map(([x, z], i) => [1, 5 + (i % 2) * 2, 1, 0xd8501a, x, 5 - (i % 2), z, 'tail']),
  ],
};
const SHELL = {
  boxes: [
    [16, 7, 16, 0x6a3a8a, 0, 3.5, 0], [14, 1, 14, 0x4a2a62, 0, 7.4, 0],
    [9, 6, 9, 0xe8e0c8, 0, 7, 0, 'jaw'], [2, 2, 0.4, 0x3ac87a, 0, 8, -4.6, 'jaw'],
    [16, 7, 16, 0x7a46a0, 0, 11, 0, 'head'], [12, 1, 12, 0x8a56b0, 0, 14.8, 0, 'head'],
  ],
};
const CHARRED = {
  boxes: [
    [2, 13, 2, 0x2e2826, -2, 6.5, 0, 'legFL'], [2, 13, 2, 0x2e2826, 2, 6.5, 0, 'legFR'],
    [6, 2, 3, 0x3e3532, 0, 13.5, 0], [2, 7, 2, 0x3e3532, 0, 18, 0], [8, 6, 4, 0x3a312e, 0, 21, 0],
    [1, 1, 4.2, 0xff6a1a, -2, 20, 0], [1, 1, 4.2, 0xff6a1a, 2, 22, 0], [10, 2, 4, 0x3e3532, 0, 25, 0],
    [2, 12, 2, 0x2e2826, -6, 19, 0, 'legBL'], [2, 12, 2, 0x2e2826, 6, 19, 0, 'legBR'], [1, 11, 1, 0x6a6a72, 6, 13, -3, 'legBR'], [3, 1, 1, 0x4a3a2a, 6, 18, -3, 'legBR'],
    [7, 7, 7, 0x4a403c, 0, 29.5, 0, 'head'], [1.6, 1.2, 0.4, 0xff8a1a, -1.6, 30, -3.6, 'head'], [1.6, 1.2, 0.4, 0xff8a1a, 1.6, 30, -3.6, 'head'], [5, 1.5, 4, 0x2e2826, 0, 26.4, -1, 'head'],
  ],
};

const LAVA_SLIME = {
  hop: true, squish: true,
  boxes: [
    [13, 13, 13, 0xff8a1a, 0, 7, 0], [15, 3.5, 15, 0x3a2420, 0, 13, 0], [15, 1.6, 15, 0x2a1a16, 0, 0.8, 0], [14, 8, 1.6, 0x3a2420, 0, 8.5, -7.2],
    [2.4, 2, 0.4, 0xffe23a, -3.4, 10, -8.1], [2.4, 2, 0.4, 0xffe23a, 3.4, 10, -8.1],
  ],
};
const MAGMA_GOLEM = {
  boxes: [
    [6, 16, 6.4, 0x3e3230, -4.2, 8.5, 0, 'legFL'], [6, 16, 6.4, 0x3e3230, 4.2, 8.5, 0, 'legFR'],
    [13, 4, 8, 0x4a3a34, 0, 18.5, 0], [10, 6, 6.6, 0xff8a1a, 0, 22.5, -0.4], [18, 10, 11, 0x3e3230, 0, 30, 0.6],
    [8, 7, 7, 0x4a3c36, 0, 38.6, -2.6, 'head'], [5.6, 1.2, 0.6, 0xffcf4a, 0, 39.8, -6.2, 'head'],
    [7, 26, 7, 0x4a3a34, 11.4, 23, 0.6, 'armL'], [7, 26, 7, 0x4a3a34, -11.4, 23, 0.6, 'armR'],
  ],
};
const WALKER = {
  boxes: [
    [2.4, 23, 2.4, 0x2e2246, 2.1, 11.5, 0, 'legFL'], [2.4, 23, 2.4, 0x2e2246, -2.1, 11.5, 0, 'legFR'],
    [6, 15, 3.6, 0x241a3a, 0, 30.5, 0], [6, 9, 6, 0xd8d0e8, 0, 42.6, 0, 'head'], [5.2, 0.9, 0.5, 0xe0a0ff, 0, 42.6, -3.2, 'head'],
    [2.4, 24, 2.4, 0x2e2246, 4.6, 24, 0, 'armL'], [2.4, 24, 2.4, 0x2e2246, -4.6, 24, 0, 'armR'],
  ],
};

// Heart Crystal stand-in: a glowing core in two clear shells.
function crystalBoxes() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), new THREE.MeshBasicMaterial({ color: 0xff6ae0 }));
  const mk = (s, c, o) => new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }));
  const shell1 = mk(1.0, 0xe8c8ff, 0.35), shell2 = mk(1.35, 0xb070ff, 0.22);
  body.add(core, shell1, shell2);
  return { root, body, parts: { core, shell1, shell2 } };
}

// The standard walk animator (legs, arms, hop and squish from def.anim),
// plus a little extra per kind.
const walker = (more) => (c, t, dt, o) => {
  const u = c.body.userData, atk = u.attack;
  c.update?.(dt, o.speed ?? 0);
  u.attack = atk;          // the attack fades in dimModel, not twice as fast here
  more?.(c, t, dt, o);
};

const swingA = (atk) => Math.sin(Math.min(1, atk) * Math.PI);   // 0 -> 1 -> 0 over one blow

Object.assign(MOBS, {
  // Ember Depths. Fire and lava do not hurt anything that lives there.
  ember_wisp: {
    name: 'Ember Wisp', unit: 1 / 16, width: 1.2, height: 1.6, hp: 18, damage: 0, speed: 1, hostile: 'always', reach: 1, xp: 10, fly: true, selfMoved: true, fireImmune: true,
    drops: [['ember_rod', 0, 1], ['ember_dust', 0, 2]],
    // Bobbing flame spirit: the rods orbit the glowing core (faster while it
    // shoots), the core pulses, the flame tail sways, the head rears back.
    customModel: dimModel('ember_wisp', WISP, (c, t, dt) => {
      const u = c.body.userData, atk = u.attack ?? 0, P = c.parts;
      c.body.position.y = Math.sin(t * 1.8) * 0.12;
      c.body.rotation.y = Math.sin(t * 0.7) * 0.4;
      u.rodA = (u.rodA ?? 0) + dt * (1.4 + atk * 7);
      if (P.rods) { P.rods.rotation.y = u.rodA; P.rods.position.y = (P.rods.userData.y0 ??= P.rods.position.y) + Math.sin(t * 2.4) * 0.05; }
      if (P.core) P.core.scale.setScalar(1 + Math.sin(t * 5) * 0.08 + atk * 0.3);
      if (P.tail) { P.tail.rotation.x = Math.sin(t * 3) * 0.25; P.tail.rotation.z = Math.sin(t * 2.3) * 0.2; }
      if (P.head && c.glb) P.head.rotation.x = swingA(atk) * 0.35 + Math.sin(t * 1.2) * 0.04;
    }),
  },
  charred: {
    name: 'Charred Bones', unit: 1 / 16, width: 0.6, height: 2.1, hp: 24, damage: 5, speed: 0.85, hostile: 'always', reach: 1.7, xp: 12, fireImmune: true,
    drops: [['bone', 1, 3], ['coal', 0, 2], [`block:${B.OBSIDIAN}`, 0, 1]],
    // Legs and arms swing with the walk; the cleaver arm chops on attack.
    customModel: dimModel('charred', CHARRED, (c, t, dt, o) => {
      const P = c.parts, s = Math.min(1, (o.speed ?? 0) / 3), w = Math.sin(t * 8) * 0.7 * s, atk = c.body.userData.attack ?? 0;
      if (P.legFL) P.legFL.rotation.x = w;
      if (P.legFR) P.legFR.rotation.x = -w;
      const armL = P.armL ?? P.legBL, armR = P.armR ?? P.legBR;
      if (armL) armL.rotation.x = -w * 0.8;
      if (armR) armR.rotation.x = w * 0.8 + (c.glb ? swingA(atk) * 1.9 : -atk * 1.6);
      if (P.head) P.head.rotation.y = Math.sin(t * 0.9) * 0.15;
      if (c.glb) c.body.position.y = Math.abs(Math.sin(t * 8)) * 0.03 * s;
    }),
  },
  lava_slime: {
    name: 'Lava Slime', unit: 1 / 16, width: 1.0, height: 1.0, hp: 16, damage: 3, speed: 0.7, hostile: 'always', reach: 1.5, xp: 8, hop: true, squish: true, fireImmune: true,
    anim: { hop: true, squish: true },
    drops: [['ember_dust', 0, 2], ['coal', 0, 1]],
    customModel: dimModel('lava_slime', LAVA_SLIME, walker()),
  },
  magma_golem: {
    name: 'Magma Golem', unit: 1 / 16, width: 1.4, height: 2.7, hp: 60, damage: 8, speed: 0.6, hostile: 'always', reach: 2.3, xp: 25, fireImmune: true, step: 1.1,
    drops: [['ember_dust', 1, 3], ['coal', 1, 3], [`block:${B.OBSIDIAN}`, 0, 2]],
    // A heavy stride: the body rocks side to side; both fists slam down on attack.
    customModel: dimModel('magma_golem', MAGMA_GOLEM, walker((c, t, dt, o) => {
      const s = Math.min(1, (o.speed ?? 0) / 3);
      c.body.rotation.z = Math.sin(t * 6) * 0.05 * s;
      const atk = swingA(c.body.userData.attack ?? 0);
      if (atk && c.parts.armL) { c.parts.armL.rotation.x = 2.2 * atk; c.parts.armR.rotation.x = 2.2 * atk; }
    })),
  },
  // Far Isles.
  shellbox: {
    name: 'Shellbox', unit: 1 / 16, width: 1.0, height: 1.0, hp: 30, damage: 0, speed: 0, hostile: 'always', reach: 1, xp: 10, selfMoved: true,
    drops: [['shell_shard', 1, 2]],
    // The lid tips open on its back hinge while it shoots and the creature
    // inside peeks out, then it slowly closes again.
    customModel: dimModel('shellbox', SHELL, (c, t, dt) => {
      const u = c.body.userData, P = c.parts;
      u.open = (u.attack ?? 0) > 0.5 ? 1 : Math.max(0, (u.open ?? 0) - dt * 0.8);
      const lid = P.lid ?? P.head;
      if (lid) {
        lid.userData.y0 ??= lid.position.y;
        lid.position.y = lid.userData.y0 + u.open * (P.lid ? 0.12 : 0.4) + Math.sin(t * 2) * 0.01;
        if (P.lid) lid.rotation.x = u.open * 0.6;
      }
      if (P.inner) {
        P.inner.userData.y0 ??= P.inner.position.y;
        P.inner.position.y = P.inner.userData.y0 + u.open * 0.18;
        P.inner.rotation.y = Math.sin(t * 1.5) * 0.35 * u.open;
      }
    }),
  },
  heart_crystal: {
    name: 'Heart Crystal', width: 1.2, height: 2.0, hp: 1, damage: 0, speed: 0, hostile: 'never', reach: 1, xp: 0, selfMoved: true, drops: [], noShadow: true,
    // Floats over its pillar; the core and the two shells spin different
    // ways and the core's glow pulses.
    customModel: dimModel('heart_crystal', crystalBoxes, (c, t) => {
      const P = c.parts;
      c.body.position.y = 1.0 + Math.sin(t * 2) * 0.25;
      P.core?.rotation.set(t * 1.3, t * 0.9, 0);
      P.shell1?.rotation.set(-t * 0.8, t * 1.1, t * 0.4);
      P.shell2?.rotation.set(t * 0.5, -t * 0.7, t * 0.9);
      if (c.glb && P.core) {
        const k = 0.75 + Math.sin(t * 4) * 0.25;
        P.core.scale.setScalar(1 + Math.sin(t * 4) * 0.06);
        P.core.traverse((m) => { if (m.isMesh && m.material.emissive) m.material.emissiveIntensity = k; });
      }
    }),
  },
  void_walker: {
    name: 'Void Walker', unit: 1 / 16, width: 0.6, height: 2.9, hp: 40, damage: 6, speed: 0.95, hostile: 'provoked', reach: 1.9, xp: 15, step: 1.1,
    drops: [['ender_pearl', 0, 1], ['shell_shard', 0, 1]],
    // Long strides; the head tilts as if listening.
    customModel: dimModel('void_walker', WALKER, walker((c, t) => { if (c.parts.head) c.parts.head.rotation.z = Math.sin(t * 0.6) * 0.12; })),
  },
  void_dragon: {
    name: 'Void Dragon', unit: 1 / 4, width: 4.5, height: 2.8, hp: 200, damage: 6, speed: 1, hostile: 'always', reach: 4, xp: 400, boss: true, fly: true, selfMoved: true,
    drops: [['wyrm_scale', 4, 8]],
    customModel: dimModel('void_dragon', DRAGON, (c, t, dt, o, vy) => {
      const P = c.parts, u = c.body.userData, atk = u.attack ?? 0;
      const perched = Math.abs(vy) < 0.3 && (o.speed ?? 0) < 1;
      u.fa = (u.fa ?? 0) + dt * (perched ? 1.2 : 3.1);
      const flap = perched ? Math.sin(u.fa) * 0.12 : Math.sin(u.fa) * 0.6;
      // Nose down when diving, up when climbing.
      c.body.rotation.x += (Math.max(-0.5, Math.min(0.5, vy * 0.05)) - c.body.rotation.x) * Math.min(1, dt * 3);
      if (!c.glb) {
        if (P.wingL) P.wingL.rotation.z = -flap - (perched ? 0.5 : 0);
        if (P.wingR) P.wingR.rotation.z = flap + (perched ? 0.5 : 0);
        if (P.tail) P.tail.rotation.y = Math.sin(t * 1.4) * 0.3;
        if (P.head) P.head.rotation.x = Math.sin(t * 1.1) * 0.08 - atk * 0.3;
        for (const k of ['legFL', 'legFR', 'legBL', 'legBR']) if (P[k]) P[k].rotation.x = perched ? 0 : 0.9;
        return;
      }
      // Wings: big strokes in flight with the outer half lagging behind;
      // perched, the arms lift and sweep back and the outer halves fold
      // back along the body.
      const fold = u.fold = (u.fold ?? 0) + ((perched ? 1 : 0) - (u.fold ?? 0)) * Math.min(1, dt * 2);
      const lag = Math.sin(u.fa - 0.7) * (perched ? 0.1 : 0.45);
      for (const [w, w2, sd] of [[P.wingL, P.wingL2, 1], [P.wingR, P.wingR2, -1]]) {
        if (w) { w.rotation.z = sd * (flap * (1 - fold) + fold * 0.35); w.rotation.y = -sd * fold * 0.6; }
        if (w2) { w2.rotation.z = sd * (lag * (1 - fold) - fold * 0.35); w2.rotation.y = -sd * fold * 2.2; }
      }
      // The body rises a little on each down stroke.
      c.body.position.y = 0.6 + (perched ? 0 : -Math.sin(u.fa) * 0.15);
      // Neck looks around; the head lifts and the jaw gapes to breathe or bite.
      if (P.neck) { P.neck.rotation.x = Math.sin(t * 1.1) * 0.08 - swingA(atk) * 0.15; P.neck.rotation.y = Math.sin(t * 0.5) * 0.3; }
      if (P.head) P.head.rotation.x = Math.sin(t * 1.3) * 0.06 + swingA(atk) * 0.3;
      if (P.jaw) P.jaw.rotation.x = -(0.05 + Math.max(0, Math.sin(t * 1.3)) * 0.08 + swingA(atk) * 0.7);
      if (P.tail) { P.tail.rotation.y = Math.sin(t * 1.4) * 0.3; P.tail.rotation.x = Math.sin(t * 0.9) * 0.08; }
      if (P.tail2) P.tail2.rotation.y = Math.sin(t * 1.4 - 0.8) * 0.4;
      for (const k of ['legFL', 'legFR', 'legBL', 'legBR']) if (P[k]) P[k].rotation.x += ((perched ? 0 : -0.8) - P[k].rotation.x) * Math.min(1, dt * 3);
    }),
  },
});
const SELF_AI = { void_dragon: dragonAI, ember_wisp: wispAI, shellbox: shellAI, heart_crystal: () => {} };

// ====================================================================== looks
const LOOK = {
  nether: { key: 'nether', sky: 'night', fog: [4, 80], zenith: '#2a0806', horizon: '#6a1c0e', bottom: '#1a0503', fogColor: '#5a1a0e', sun: '#8a4428', cloud: '#5a1a10', clouds: 0, stars: 0, fill: ['#ffd0a0', '#c0502a'], light: 1.6, sunDir: [0.1, 1, 0.2], exposure: 1.2 },
  end: { key: 'end', sky: 'night', fog: [50, 190], zenith: '#07020f', horizon: '#241238', bottom: '#030108', fogColor: '#1a0c2a', sun: '#9a88c0', cloud: '#2a1a40', clouds: 0, stars: 1, fill: ['#d8c4ff', '#4a3a60'], light: 0.85, sunDir: [0.3, 0.9, 0.2], exposure: 1.0 },
};
// mode.atmosphereAt: the fixed look of the dimension the local camera is in.
export function atmosphereFor(g) {
  if (!g.world?.chunked || !g.me) return null;
  return LOOK[dimOfX(g.me.body.pos.x)] ?? null;
}

// ====================================================================== install
export function installDimensions(g, world, terrain, seed, opts = {}) {
  const gen = wrapDimensions(world, terrain, seed, opts);
  world.setGenerator(gen.fill);
  // Height / biome callers (spawning, despawning, tips) see sensible values
  // outside the Overworld: the Ember Depths count as deep underground.
  const h0 = terrain.height;
  terrain.height = (x, z) => { const d = dimOfX(x); return d === 'over' ? h0(x, z) : d === 'nether' ? 200 : 0; };
  // The main island's gateway (opens when the dragon falls).
  const ga = gen.end.gate.a, gx = gen.end.gate.x, gz = gen.end.gate.z;
  const gate1 = { x: gx, y: (gen.end.mainAt(gx, gz)?.top ?? MAIN_TOP) + 1, z: gz, a: ga };
  g.dims = { gen, gate1, proj: new Map(), clouds: new Map(), vis: new Map(), cvis: new Map(), seq: 0, beams: [], viewDim: null, musicKey: null, rift: 0 };
  g.frameHooks.push((dt) => { try { frame(g, dt); } catch (e) { console.warn('[dims]', e); } });
  return gen;
}

export function disposeDimensions(g) {
  const D = g.dims;
  if (!D) return;
  for (const v of D.vis.values()) { v.mesh.parent?.remove(v.mesh); v.mesh.geometry.dispose(); v.mesh.material.dispose(); }
  for (const l of D.beams) { l.parent?.remove(l); l.geometry.dispose(); l.material.dispose(); }
  document.getElementById('dim-rift')?.remove();
  g.dims = null;
}

export function dimState(g) {
  return (g.data.dim ??= { portals: [], dragonDead: false, crystals: new Array(10).fill(true), cityKilled: {}, dragonHp: null });
}
export function restoreDims(g, s) {
  const d = dimState(g);
  if (!s) return;
  d.portals = Array.isArray(s.portals) ? s.portals : [];
  d.dragonDead = !!s.dragonDead;
  if (Array.isArray(s.crystals) && s.crystals.length === 10) d.crystals = s.crystals.map(Boolean);
  d.cityKilled = s.cityKilled ?? {};
  d.dragonHp = s.dragonHp ?? null;
}
export function saveDims(g) {
  const d = dimState(g);
  for (const a of g.actors.values()) if (a.mob === 'void_dragon' && a.alive) d.dragonHp = a.hp;
  return { portals: d.portals.slice(-64), dragonDead: d.dragonDead, crystals: d.crystals, cityKilled: d.cityKilled, dragonHp: d.dragonHp };
}

// ====================================================================== helpers
const humans = (g) => [...g.actors.values()].filter((a) => a.human && a.alive && !a.spectator);
const solid = (g, x, y, z) => !!BLOCKS[g.world.get(x, y, z)]?.solid;
// Host: change blocks and tell everyone (survival's 'blocks' fx applies them on clients).
function setBlocks(g, list) {
  if (!list.length) return;
  for (let i = 0; i < list.length; i += 4) g.world.set(list[i], list[i + 1], list[i + 2], list[i + 3], true);
  g.fxAll({ k: 'blocks', list });
}
function genAround(g, x, z, r = 2) {
  const cx = Math.floor(x) >> 4, cz = Math.floor(z) >> 4;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) g.world.column(cx + dx, cz + dz);
}

// ====================================================================== portals
const RIFT = () => B.RIFT_PORTAL, GATE = () => B.FAR_GATE;

// Flood the frame's inside from an air cell, in the x-y or z-y plane; every
// cell must be air and every edge obsidian. Returns the cells or null.
function frameInside(g, sx, sy, sz, axis) {
  const w = g.world, seen = new Set(), cells = [], q = [[sx, sy, sz]];
  const free = (id) => id === B.AIR || id === B.RIFT_PORTAL;
  if (!free(w.get(sx, sy, sz))) return null;
  while (q.length) {
    const [x, y, z] = q.pop();
    const k = `${x},${y},${z}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const id = w.get(x, y, z);
    if (id === B.OBSIDIAN) continue;
    if (!free(id)) return null;
    cells.push([x, y, z]);
    if (cells.length > 64) return null;
    const n = axis === 'x' ? [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]] : [[0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
    for (const [dx, dy, dz] of n) q.push([x + dx, y + dy, z + dz]);
  }
  const ys = cells.map((c) => c[1]), us = cells.map((c) => (axis === 'x' ? c[0] : c[2]));
  const h = Math.max(...ys) - Math.min(...ys) + 1, wd = Math.max(...us) - Math.min(...us) + 1;
  if (h < 3 || wd < 2) return null;
  return cells;
}

export function lightPortal(g, a, x, y, z) {
  for (const axis of ['x', 'z']) {
    const cells = frameInside(g, x, y, z, axis);
    if (!cells) continue;
    const list = [];
    for (const [cx, cy, cz] of cells) list.push(cx, cy, cz, B.RIFT_PORTAL);
    setBlocks(g, list);
    const ys = cells.map((c) => c[1]), xs = cells.map((c) => c[0]), zs = cells.map((c) => c[2]);
    const rec = { d: dimOfX(x), x: Math.min(...xs), y: Math.min(...ys), z: Math.min(...zs), ax: axis, w: axis === 'x' ? Math.max(...xs) - Math.min(...xs) + 1 : Math.max(...zs) - Math.min(...zs) + 1 };
    dimState(g).portals.push(rec);
    g.fxAll({ k: 'sound', name: 'fuse', at: { x, y, z }, r: 20 });
    g.fxAll({ k: 'burst', x: x + 0.5, y: y + 1, z: z + 0.5, rgb: [220, 90, 255], n: 30, o: { spread: 1, speed: 2 } });
    if (a) g.action(a, dimOfX(x) === 'nether' ? 'The <b>Rift Portal</b> hums open · stand in it to go back to the Overworld' : 'The <b>Rift Portal</b> hums open · stand in it to cross to the Ember Depths', 3);
    return true;
  }
  return false;
}

// A portal block was broken (or its frame): close every connected rift cell.
export function portalBroken(g, x, y, z) {
  if (g.role === 'client') return;
  const w = g.world, list = [], seen = new Set(), q = [];
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, 0, 0]]) q.push([x + dx, y + dy, z + dz]);
  while (q.length && list.length < 400) {
    const [cx, cy, cz] = q.pop(), k = `${cx},${cy},${cz}`;
    if (seen.has(k) || w.get(cx, cy, cz) !== B.RIFT_PORTAL) continue;
    seen.add(k);
    list.push(cx, cy, cz, B.AIR);
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) q.push([cx + dx, cy + dy, cz + dz]);
  }
  setBlocks(g, list);
}

function frontOf(g, P) {
  const along = (P.w ?? 2) / 2;
  for (const s of [1, -1]) {
    const fx = P.ax === 'x' ? P.x + along : P.x + 0.5 + s * 1.3, fz = P.ax === 'x' ? P.z + 0.5 + s * 1.3 : P.z + along;
    if (!solid(g, Math.floor(fx), P.y, Math.floor(fz)) && !solid(g, Math.floor(fx), P.y + 1, Math.floor(fz))) {
      const yaw = P.ax === 'x' ? (s > 0 ? Math.PI : 0) : (s > 0 ? -Math.PI / 2 : Math.PI / 2);
      return { x: fx, y: P.y + 0.02, z: fz, yaw };
    }
  }
  return { x: P.ax === 'x' ? P.x + along : P.x + 1.8, y: P.y + 0.02, z: P.ax === 'x' ? P.z + 1.8 : P.z + along, yaw: 0 };
}

function findPortal(g, d, x, z, r) {
  const list = dimState(g).portals;
  let best = null, bd = r;
  for (let i = list.length - 1; i >= 0; i--) {
    const P = list[i];
    if (P.d !== d) continue;
    const dist = Math.hypot(P.x - x, P.z - z);
    if (dist >= bd) continue;
    genAround(g, P.x, P.z, 1);
    if (g.world.get(P.x, P.y, P.z) !== B.RIFT_PORTAL) { list.splice(i, 1); continue; }
    best = P; bd = dist;
  }
  return best;
}

// Build a portal whose inside starts at feet cell (x+1, y, z), facing z.
function buildPortal(g, x, y, z, d) {
  const list = [], floor = d === 'nether' ? B.OBSIDIAN : B.COBBLE;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 4; dx++) {
    const id = g.world.get(x + dx, y - 1, z + dz);
    if (!BLOCKS[id]?.solid || BLOCKS[id]?.liquid || id === B.LAVA) list.push(x + dx, y - 1, z + dz, floor);
    for (let dy = 0; dy <= 3; dy++) if (dz !== 0 || dx < 0 || dx > 3) list.push(x + dx, y + dy, z + dz, B.AIR);
  }
  for (let dx = 0; dx <= 3; dx++) { list.push(x + dx, y - 1, z, B.OBSIDIAN, x + dx, y + 3, z, B.OBSIDIAN); }
  for (let dy = 0; dy <= 2; dy++) { list.push(x, y + dy, z, B.OBSIDIAN, x + 3, y + dy, z, B.OBSIDIAN); list.push(x + 1, y + dy, z, B.RIFT_PORTAL, x + 2, y + dy, z, B.RIFT_PORTAL); }
  setBlocks(g, list);
  const rec = { d, x: x + 1, y, z, ax: 'x', w: 2 };
  dimState(g).portals.push(rec);
  return rec;
}

function netherSpot(g, X, Z) {
  const w = g.world, air = (x, y, z) => w.get(x, y, z) === B.AIR;
  for (let rad = 0; rad <= 16; rad += 4) {
    const n = rad ? 8 : 1;
    for (let k = 0; k < n; k++) {
      const x = Math.floor(X + Math.cos((k / n) * 6.283) * rad), z = Math.floor(Z + Math.sin((k / n) * 6.283) * rad);
      genAround(g, x, z, 1);
      for (let y = LAVA_Y + 4; y < 80; y++) {
        const f = w.get(x + 1, y - 1, z);
        if (!BLOCKS[f]?.solid || f === B.LAVA || !air(x + 1, y, z) || !air(x + 1, y + 1, z) || !air(x + 1, y + 2, z)) continue;
        let ok = true;
        for (let dx = 0; dx <= 3 && ok; dx++) for (let dy = 0; dy <= 3 && ok; dy++) for (let dz = -1; dz <= 1 && ok; dz++) if (!air(x + dx, y + dy, z + dz)) ok = false;
        for (let dx = 0; dx <= 3 && ok; dx++) if (!BLOCKS[w.get(x + dx, y - 1, z)]?.solid || w.get(x + dx, y - 1, z) === B.LAVA) ok = false;
        if (ok) return { x, y, z };
      }
    }
  }
  return null;
}

// ====================================================================== travel (host)
function arrive(g, a, spot, title, sub, color) {
  genAround(g, spot.x, spot.z, 2);
  g.teleport(a, spot.x, spot.y, spot.z, spot.yaw ?? a.yaw);
  const b = a.body;
  b.vel.x = b.vel.y = b.vel.z = 0; b.fallDistance = 0; b.gliding = false;
  a.data.portalCd = g.tickN + 80; a.data.portalT = 0;
  if (title) g.title(a, title, sub ?? '', 3, color ?? '#fff');
  g.fxAll({ k: 'sound', name: 'whoosh', at: { x: spot.x, y: spot.y, z: spot.z }, r: 16 });
  g.fxAll({ k: 'burst', x: spot.x, y: spot.y + 1, z: spot.z, rgb: [200, 120, 255], n: 24, o: { spread: 0.6, speed: 2 } });
}

function travelRift(g, a) {
  const p = a.body.pos;
  if (dimOfX(p.x) === 'over') {
    const t = toNether(p.x, p.z);
    let P = findPortal(g, 'nether', t.x, t.z, 24);
    if (!P) {
      const s = netherSpot(g, Math.floor(t.x), Math.floor(t.z)) ?? { x: Math.floor(t.x), y: LAVA_Y + 12, z: Math.floor(t.z) };
      genAround(g, s.x, s.z, 1);
      P = buildPortal(g, s.x, s.y, s.z, 'nether');
    }
    arrive(g, a, frontOf(g, P), 'The Ember Depths', 'A burning world · coordinates here are 1:8', '#ffb070');
  } else if (dimOfX(p.x) === 'nether') {
    const t = toOver(p.x, p.z);
    let P = findPortal(g, 'over', t.x, t.z, 64);
    if (!P) {
      const x = Math.floor(t.x), z = Math.floor(t.z);
      genAround(g, x, z, 1);
      const sea = g.map.terrain.sea ?? 30;
      const y = Math.min(g.world.sy - 8, Math.max(sea + 1, g.map.terrain.height(x + 1, z) + 1));
      P = buildPortal(g, x, y, z, 'over');
    }
    arrive(g, a, frontOf(g, P), 'The Overworld', '', '#bff4a0');
  }
}

function travelGate(g, a) {
  const D = g.dims, p = a.body.pos, dim = dimOfX(p.x), end = D.gen.end;
  if (dim === 'over' || dim === 'nether') {   // a gate lit in the Ember Depths works too
    const x = ARRIVAL_SPOT.x, z = ARRIVAL_SPOT.z;
    genAround(g, x, z, 2);
    const y = (end.mainAt(x, z)?.top ?? MAIN_TOP) + 1;
    const list = [];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { list.push(x + dx, y - 1, z + dz, B.OBSIDIAN); for (let dy = 0; dy <= 2; dy++) list.push(x + dx, y + dy, z + dz, B.AIR); }
    setBlocks(g, list);
    arrive(g, a, { x: x + 0.5, y, z: z + 0.5, yaw: Math.PI / 2 }, 'The Far Isles', dimState(g).dragonDead ? 'The dragon is gone · the gateway leads to the outer islands' : 'Break the Heart Crystals, then slay the Void Dragon', '#d8b0ff');
    return;
  }
  if (dim !== 'end') return;
  if (Math.hypot(p.x - EX, p.z - EZ) < 10) {
    const sp = g.mode.spawnPoint?.(g, a) ?? g.map.terrain.spawn;
    arrive(g, a, { x: sp.x, y: sp.y + 0.1, z: sp.z, yaw: sp.yaw }, 'Home again', 'The Far Gate carried you back', '#bff4a0');
  } else if (Math.hypot(p.x - OUTER_ARRIVAL.x, p.z - OUTER_ARRIVAL.z) < 12) {
    const G = D.gate1, dx = Math.cos(G.a), dz = Math.sin(G.a);
    const x = Math.round(G.x - dx * 4), z = Math.round(G.z - dz * 4);
    arrive(g, a, { x: x + 0.5, y: (end.mainAt(x, z)?.top ?? MAIN_TOP) + 1, z: z + 0.5 }, 'The main island', '', '#d8b0ff');
  } else {
    const s = end.ARRIVAL_ISLE, x = s.x + 3, z = s.z;
    genAround(g, x, z, 2);
    const y = (end.isleAt(s, x, z)?.top ?? s.y) + 1;
    arrive(g, a, { x: x + 0.5, y, z: z + 0.5, yaw: -Math.PI / 2 }, 'The outer islands', 'Violet towers hold treasure · and Shellboxes', '#d8b0ff');
  }
}

function portalCheck(g, a) {
  const b = a.body, st = a.data, w = g.world;
  // Same test as the swirl: any part of the body in the portal counts.
  const { rift, gate } = touchingPortal(w, b);
  if ((st.portalCd ?? 0) > g.tickN) { st.portalT = 0; return; }
  if (gate) { travelGate(g, a); return; }
  if (rift) {
    st.portalT = (st.portalT ?? 0) + 1;
    if (st.portalT === 1) g.fxAll({ k: 'sound', name: 'fuse', at: { x: b.pos.x, y: b.pos.y, z: b.pos.z }, r: 10 });
    if (st.portalT >= 60) travelRift(g, a);
  } else st.portalT = 0;
}

// Is any part of the body inside a portal block? (Not just its middle: the
// swirl starts the moment you step into the frame.)
function touchingPortal(w, b) {
  let rift = false, gate = false;
  const hw = b.hw ?? 0.3, h = b.h ?? 1.8;
  for (let y = Math.floor(b.pos.y + 0.05); y <= Math.floor(b.pos.y + h - 0.05); y++)
    for (let z = Math.floor(b.pos.z - hw); z <= Math.floor(b.pos.z + hw); z++)
      for (let x = Math.floor(b.pos.x - hw); x <= Math.floor(b.pos.x + hw); x++) {
        const id = w.get(x, y, z);
        if (id === B.RIFT_PORTAL) rift = true; else if (id === B.FAR_GATE) gate = true;
      }
  return { rift, gate };
}

// In a portal: the screen swirls purple and wobbles, growing stronger until
// you cross (about 3 s for a Rift Portal, a quick flash for the Far Gate).
// It starts at a clearly visible strength as soon as you step into the frame.
// Every machine draws its own player's view.
const PORTAL_START = 0.4;
function portalView(g, me, dt) {
  const { rift: inRift, gate: inGate } = touchingPortal(g.world, me.body);
  const V = (g.portalFx ??= { k: 0, t: 0, el: null });
  const want = inRift ? 1 : inGate ? 1 : 0;
  if (want) V.k = Math.min(1, Math.max(V.k, PORTAL_START) + dt / (inGate ? 0.4 : 3));
  else V.k -= V.k * Math.min(1, dt * 4);
  V.t += dt;
  if (!V.el) {
    V.el = document.createElement('div');
    V.el.id = 'portal-fx';
    V.el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;mix-blend-mode:screen;transition:none';
    document.body.appendChild(V.el);
  }
  const k = V.k;
  if (k < 0.01) { if (V.el.style.opacity !== '0') V.el.style.opacity = '0'; if (g.renderer?.camera && V.fov) { g.renderer.camera.fov = V.fov; g.renderer.camera.updateProjectionMatrix(); V.fov = null; } return; }
  const hue = inGate ? 160 : 285, a = (V.t * 60) % 360;
  V.el.style.opacity = String(Math.min(0.92, k * 0.95));
  V.el.style.background = `conic-gradient(from ${a}deg at 50% 50%, hsla(${hue},90%,55%,.55), hsla(${hue + 30},90%,30%,.2), hsla(${hue},90%,60%,.6), hsla(${hue - 30},80%,25%,.25), hsla(${hue},90%,55%,.55)), radial-gradient(circle at 50% 50%, transparent ${Math.round(55 - k * 45)}%, hsla(${hue},90%,40%,.85) 100%)`;
  // A gentle wobble of the view, stronger as you get closer to crossing.
  const cam = g.renderer?.camera;
  if (cam) { V.fov ??= cam.fov; cam.fov = V.fov + Math.sin(V.t * 3) * 4 * k + k * 8; cam.updateProjectionMatrix(); }
}

// ====================================================================== seeker frames
export function fillFrame(g, a, x, y, z) {
  if (g.world.get(x, y, z) !== B.SEEKER_FRAME) return false;
  setBlocks(g, [x, y, z, B.SEEKER_FRAME_EYE]);
  g.fxAll({ k: 'burst', x: x + 0.5, y: y + 1, z: z + 0.5, rgb: [90, 230, 160], n: 12, o: { spread: 0.3, speed: 1.4 } });
  g.fxAll({ k: 'sound', name: 'ding', at: { x, y, z }, r: 16 });
  checkGate(g, x, y, z);
  return true;
}
// A finished ring of twelve filled frames around (x, y, z) opens the gate in
// the middle. Also run when a filled frame is placed straight from the bag.
export function checkGate(g, x, y, z) {
  for (let cz = z - 2; cz <= z + 2; cz++) for (let cx = x - 2; cx <= x + 2; cx++) {
    let ok = true;
    for (let d = -1; d <= 1 && ok; d++) for (const [fx, fz] of [[cx + d, cz - 2], [cx + d, cz + 2], [cx - 2, cz + d], [cx + 2, cz + d]]) if (g.world.get(fx, y, fz) !== B.SEEKER_FRAME_EYE) { ok = false; break; }
    if (!ok) continue;
    const list = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) list.push(cx + dx, y, cz + dz, B.FAR_GATE);
    setBlocks(g, list);
    g.fxAll({ k: 'sound', name: 'roar', at: { x, y, z }, r: 40 });
    g.title(null, '', 'A Far Gate has opened', 3, '#d8b0ff');
    return true;
  }
  return false;
}

// ====================================================================== interaction (local)
export function dimInteract(g, me, t) {
  if (!g.world.chunked || !t) return false;
  const held = me.inv.heldId();
  if (held === 'spark_striker') {
    const x = t.x + (t.nx ?? 0), y = t.y + (t.ny ?? 1), z = t.z + (t.nz ?? 0);
    // Forgiving aim: the cell in front of the clicked face first, then any
    // air cell around the clicked block (clicking the frame itself works too).
    const cands = [[x, y, z]];
    for (let dy = -2; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dy || dz) cands.push([t.x + dx, t.y + dy, t.z + dz]);
    if (g.role === 'client') { for (const [cx, cy, cz] of cands.slice(0, 1)) g.net.send({ t: 'act', kind: 'dimLight', x: cx, y: cy, z: cz, bx: t.x, by: t.y, bz: t.z }); }
    else if (!cands.some(([cx, cy, cz]) => g.world.get(cx, cy, cz) === B.AIR && lightPortal(g, me, cx, cy, cz))) strikeFire(g, t.x, t.y, t.z);   // no frame here: light the block itself
    me.swing = 1;
    return true;
  }
  if (held === 'seeker_eye' && t.id === B.SEEKER_FRAME) {
    me.inv.removeAt(me.inv.selected, 1);
    if (g.role === 'client') g.net.send({ t: 'act', kind: 'dimFrame', x: t.x, y: t.y, z: t.z });
    else fillFrame(g, me, t.x, t.y, t.z);
    me.swing = 1;
    return true;
  }
  return false;
}
export function dimInteractHint(g, me, t) {
  const held = me.inv.heldId();
  if (t.id === B.SEEKER_FRAME) return held === 'seeker_eye' ? 'set the Seeker Eye' : 'a Seeker Frame needs a Seeker Eye';
  if (held === 'spark_striker' && t.id === B.OBSIDIAN) return 'light the frame';
  return null;
}

// mode.onUse (local player): Seeker Eye direction, Sky Rocket boost.
export function dimUse(g, a, it) {
  if (!g.world.chunked || a !== g.me) return false;
  if (it.id === 'seeker_eye') {
    if ((a.data.eyeCd ?? 0) > g.tickN) return true;
    a.data.eyeCd = g.tickN + 20;
    const p = a.body.pos;
    if (dimOfX(p.x) !== 'over') { g.action(a, 'The eye spins in circles · strongholds lie under the Overworld', 2.5); return true; }
    const sh = g.dims.gen.strongholds.nearest(p.x, p.z);
    if (!sh) { g.action(a, 'The eye finds nothing', 2); return true; }
    const dx = sh.portal.x - p.x, dz = sh.portal.z - p.z, d = Math.hypot(dx, dz);
    const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
    const name = dirs[(Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) + 8) % 8];
    for (let k = 1; k <= 10; k++) g.particles?.burst(p.x + (dx / d) * k * 0.8, p.y + 1.6 + k * 0.08, p.z + (dz / d) * k * 0.8, [90, 230, 160], 3, { spread: 0.08, speed: 0.3, gravity: -0.5, size: 0.12, glow: true, life: [0.6, 1.2] });
    g.action(a, d < 24 ? 'The eye sinks into the ground · <b>the stronghold is right below you</b>' : `The eye drifts <b>${name}</b> · about <b>${Math.round(d / 10) * 10}</b> blocks`, 3);
    if (Math.random() < 0.2) { a.inv.removeAt(a.inv.selected, 1); g.action(a, 'The eye shattered', 1.5); }
    return true;
  }
  if (it.id === 'sky_rocket') {
    if ((a.data.rocketCd ?? 0) > g.tickN) return true;
    if (!a.body.gliding) { g.action(a, 'Open your Glider Wings first: jump while falling', 2); return true; }
    a.data.rocketCd = g.tickN + 12;
    a.body.boost = 22;
    a.inv.removeAt(a.inv.selected, 1);
    g.particles?.burst(a.body.pos.x, a.body.pos.y + 0.6, a.body.pos.z, [255, 180, 90], 14, { spread: 0.3, speed: 2, glow: true, size: 0.14 });
    return true;
  }
  return false;
}

// mode.onAction (host) for the messages above.
export function dimAction(g, a, m) {
  if (m.kind === 'dimLight') {
    if (a.netHeld !== 'spark_striker') return true;
    const x = m.x | 0, y = m.y | 0, z = m.z | 0, c = [[x, y, z]];
    for (let dy = -2; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dy || dz) c.push([x + dx, y + dy, z + dz]);
    if (!c.some(([cx, cy, cz]) => g.world.get(cx, cy, cz) === B.AIR && lightPortal(g, a, cx, cy, cz)) && Number.isInteger(m.bx)) strikeFire(g, m.bx, m.by, m.bz);
    return true;
  }
  if (m.kind === 'dimFrame') { fillFrame(g, a, m.x | 0, m.y | 0, m.z | 0); return true; }
  if (m.kind === 'blink') { blink(g, a); return true; }
  return false;
}

// Drift Fruit (host): a hop to a random open spot 4 to 10 blocks away.
function blink(g, a) {
  if (!a?.alive || (a.data.blinkT ?? 0) > g.tickN) return;
  a.data.blinkT = g.tickN + 10;
  const p = a.body.pos;
  for (let t = 0; t < 24; t++) {
    const ang = Math.random() * Math.PI * 2, d = 4 + Math.random() * 6;
    const x = Math.floor(p.x + Math.cos(ang) * d), z = Math.floor(p.z + Math.sin(ang) * d);
    for (let y = Math.floor(p.y) + 5; y >= Math.floor(p.y) - 6; y--) {
      if (!solid(g, x, y - 1, z) || solid(g, x, y, z) || solid(g, x, y + 1, z)) continue;
      g.fxAll({ k: 'burst', x: p.x, y: p.y + 1, z: p.z, rgb: [200, 150, 255], n: 16, o: { spread: 0.5, speed: 2 } });
      g.teleport(a, x + 0.5, y, z + 0.5);
      g.fxAll({ k: 'burst', x: x + 0.5, y: y + 1, z: z + 0.5, rgb: [200, 150, 255], n: 20, o: { spread: 0.5, speed: 2.4 } });
      g.fxAll({ k: 'sound', name: 'whoosh', at: { x, y, z }, r: 20 });
      return;
    }
  }
}

// ====================================================================== spawning (host)
function spawnSelf(g, kind, x, y, z, data = {}) {
  const m = g.spawnMob(kind, x, y, z, { dimKeep: true, ...data });
  m.brain = null;           // moved by SELF_AI below, never by the bot brain
  return m;
}

// Ember Depths monsters near one player: Charred Bones guard the fortresses,
// Ember Wisps drift over the caves, Lava Slimes hop along the shores and now
// and then a Magma Golem stomps by. At most 6 near each player.
const NETHER_MOBS = new Set(['ember_wisp', 'charred', 'lava_slime', 'magma_golem']);
const pickW = (mix) => { let n = Math.random() * mix.reduce((s, m) => s + m[1], 0); for (const [k, w] of mix) if ((n -= w) <= 0) return k; return mix[0][0]; };
function spawnNether(g, h) {
  const p = h.body.pos;
  let near = 0;
  const have = {};
  for (const a of g.actors.values()) {
    if (!a.mob || !a.alive || !NETHER_MOBS.has(a.mob) || Math.hypot(a.body.pos.x - p.x, a.body.pos.z - p.z) > 64) continue;
    near++;
    have[a.mob] = (have[a.mob] ?? 0) + 1;
  }
  if (near >= 6) return;
  const forts = g.dims.gen.nether.fortsNear(p.x, p.z, 24);
  let kind = forts.length ? pickW([['charred', 6], ['ember_wisp', 2], ['magma_golem', 1]]) : pickW([['ember_wisp', 3], ['lava_slime', 3], ['charred', 2], ['magma_golem', 1]]);
  if (kind === 'ember_wisp' && (have.ember_wisp ?? 0) >= 2) kind = forts.length ? 'charred' : 'lava_slime';
  if (kind === 'magma_golem' && (have.magma_golem ?? 0) >= 1) kind = 'charred';
  if (kind === 'ember_wisp') {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.283, d = 18 + Math.random() * 18;
      const x = Math.floor(p.x + Math.cos(a) * d), z = Math.floor(p.z + Math.sin(a) * d), y = Math.floor(p.y + 2 + Math.random() * 12);
      let ok = y > LAVA_Y + 2 && y < 86;
      for (let dy = 0; dy <= 2 && ok; dy++) for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1 && ok; dx++) if (g.world.get(x + dx, y + dy, z + dz) !== B.AIR) ok = false;
      if (ok) { spawnSelf(g, 'ember_wisp', x + 0.5, y, z + 0.5, { dimKeep: false }); return; }
    }
    return;
  }
  let spot = null;
  if (forts.length) {
    const f = forts[0];
    for (let i = 0; i < 6 && !spot; i++) {
      const arm = Math.floor(Math.random() * 4), t = 6 + Math.random() * 28;
      const x = Math.floor(f.x + [1, -1, 0, 0][arm] * t), z = Math.floor(f.z + [0, 0, 1, -1][arm] * t), y = f.y + 1;
      if (g.world.get(x, y, z) === B.AIR && g.world.get(x, y + 1, z) === B.AIR && g.world.get(x, y + 2, z) === B.AIR && solid(g, x, y - 1, z) && Math.hypot(x - p.x, z - p.z) > 12) spot = { x: x + 0.5, y, z: z + 0.5 };
    }
  }
  spot ??= findSpawnSpot(g, kind, p.x, p.y, p.z, 16, 34, { cave: true, tries: 6, loose: kind === 'magma_golem' });
  if (!spot) return;
  // Lava Slimes come in pairs now and then.
  const n = kind === 'lava_slime' && near < 5 && Math.random() < 0.5 ? 2 : 1;
  for (let i = 0; i < n; i++) { const m = g.spawnMob(kind, spot.x + i * 0.8, spot.y, spot.z); m.data.range = 20; }
}

function spawnEnd(g, h) {
  const p = h.body.pos, d = dimState(g);
  if (Math.hypot(p.x - EX, p.z - EZ) < 220 && !d.dragonDead) {
    const have = new Set();
    let dragon = null;
    for (const a of g.actors.values()) {
      if (a.mob === 'heart_crystal' && a.alive) have.add(a.data.pillar);
      if (a.mob === 'void_dragon' && a.alive) dragon = a;
    }
    for (const P of g.dims.gen.end.pillars) {
      if (!d.crystals[P.i] || have.has(P.i)) continue;
      genAround(g, P.x, P.z, 0);
      spawnSelf(g, 'heart_crystal', P.x + 0.5, P.top + 2, P.z + 0.5, { pillar: P.i });
    }
    if (!dragon) {
      const m = spawnSelf(g, 'void_dragon', EX, 78, EZ + 50);
      m.food = 0;      // no natural regeneration: only the crystals heal it
      if (d.dragonHp) m.hp = Math.max(1, Math.min(m.maxHp, d.dragonHp));
      g.title(null, 'The Void Dragon', 'Break the Heart Crystals on the pillars, then bring it down', 3.5, '#d8b0ff');
      g.fxAll({ k: 'sound', name: 'roar', at: { x: EX, y: 70, z: EZ }, r: 200 });
    }
  }
  for (const t of g.dims.gen.end.towersNear(p.x, p.z, 56)) {
    const want = t.spots.length - (d.cityKilled[t.key] ?? 0);
    const alive = new Set();
    for (const a of g.actors.values()) if (a.mob === 'shellbox' && a.alive && a.data.tower === t.key) alive.add(a.data.spot);
    for (let i = 0; i < t.spots.length && alive.size < want; i++) {
      if (alive.has(i)) continue;
      const s = t.spots[i];
      genAround(g, s.x, s.z, 0);
      spawnSelf(g, 'shellbox', s.x, s.y, s.z, { tower: t.key, spot: i });
      alive.add(i);
    }
  }
  // Void Walkers roam the islands (the main island only once the dragon is
  // gone). They leave you alone unless you hit them. At most 3 near a player.
  if ((d.dragonDead || Math.hypot(p.x - EX, p.z - EZ) > 220) && Math.random() < 0.25) {
    let n = 0;
    for (const a of g.actors.values()) if (a.mob === 'void_walker' && a.alive && Math.hypot(a.body.pos.x - p.x, a.body.pos.z - p.z) < 64) n++;
    if (n < 3) {
      const s = findSpawnSpot(g, 'void_walker', p.x, p.y, p.z, 14, 40, { tries: 4 });
      if (s) g.spawnMob('void_walker', s.x, s.y, s.z);
    }
  }
}

function despawnDims(g) {
  const hs = humans(g);
  for (const a of [...g.actors.values()]) {
    if (!a.mob || !a.data.dimKeep) continue;
    let near = Infinity;
    for (const h of hs) near = Math.min(near, Math.hypot(h.body.pos.x - a.body.pos.x, h.body.pos.z - a.body.pos.z));
    if (near > 170) {
      if (a.mob === 'void_dragon') dimState(g).dragonHp = a.hp;
      g.removeActor(a);
    }
  }
}

// ====================================================================== mob AI (host)
function moveSelf(a, vx, vy, vz) {
  const b = a.body;
  b.prev.x = b.pos.x; b.prev.y = b.pos.y; b.prev.z = b.pos.z;
  b.vel.x = vx; b.vel.y = vy; b.vel.z = vz;
  b.pos.x += vx; b.pos.y += vy; b.pos.z += vz;
  b.onGround = false;
  const sp = Math.hypot(vx, vz);
  if (sp > 0.02) a.yaw += Math.atan2(Math.sin(Math.atan2(-vx, -vz) - a.yaw), Math.cos(Math.atan2(-vx, -vz) - a.yaw)) * 0.2;
}
function faceTo(a, x, z) { a.yaw = Math.atan2(-(x - a.body.pos.x), -(z - a.body.pos.z)); }
function canSee(g, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1;
  const hit = g.world.raycast(ax, ay, az, dx / d, dy / d, dz / d, d);
  return !hit || hit.dist > d - 0.6;
}
function nearestHuman(g, a, r) {
  let best = null, bd = r;
  for (const h of humans(g)) { const d = Math.hypot(h.body.pos.x - a.body.pos.x, h.body.pos.y - a.body.pos.y, h.body.pos.z - a.body.pos.z); if (d < bd) { bd = d; best = h; } }
  return best;
}

function wispAI(g, a) {
  const st = a.data, p = a.body.pos;
  const t = nearestHuman(g, a, 44);
  st.cd = (st.cd ?? 80 + Math.random() * 60) - 1;
  let tx = st.home?.x ?? p.x, ty = st.home?.y ?? p.y, tz = st.home?.z ?? p.z;
  st.home ??= { x: p.x, y: p.y, z: p.z };
  if (t) {
    const q = t.body.pos, d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const want = 13;
    tx = q.x + ((p.x - q.x) / d) * want + Math.sin(g.tickN * 0.02 + a.id.length) * 4;
    tz = q.z + ((p.z - q.z) / d) * want + Math.cos(g.tickN * 0.02) * 4;
    ty = q.y + 5;
    faceTo(a, q.x, q.z);
    if (st.cd <= 0 && d < 26 && canSee(g, p.x, p.y + 1, p.z, q.x, q.y + 1.4, q.z)) {
      st.cd = 90 + Math.random() * 60;
      const dx = q.x - p.x, dz = q.z - p.z, dy = q.y + 1 - (p.y + 1.55);
      const yaw = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.14, pitch = -Math.atan2(dy, Math.hypot(dx, dz)) + (Math.random() - 0.5) * 0.06;
      launch(g, a, 'fireball', yaw, pitch);
      a.swing = 1;
    }
  } else { tx += Math.sin(g.tickN * 0.01) * 6; tz += Math.cos(g.tickN * 0.013) * 6; }
  let dx = tx - p.x, dy = ty - p.y, dz = tz - p.z;
  const d = Math.hypot(dx, dy, dz);
  const sp = Math.min(0.14, d * 0.05);
  if (d > 0.01) { dx = (dx / d) * sp; dy = (dy / d) * sp; dz = (dz / d) * sp; } else dx = dy = dz = 0;
  // Never into rock or lava: try straight, then just up / sideways.
  const free = (x, y, z) => { for (const yy of [y, y + 1.4]) { const id = g.world.get(Math.floor(x), Math.floor(yy), Math.floor(z)); if (BLOCKS[id]?.solid || BLOCKS[id]?.liquid) return false; } return true; };
  if (!free(p.x + dx * 4, p.y + dy * 4, p.z + dz * 4)) { if (free(p.x, p.y + 0.5, p.z)) { dx = 0; dz = 0; dy = 0.08; } else { dx = -dx; dz = -dz; dy = -0.05; } }
  moveSelf(a, dx, dy, dz);
  if (t) faceTo(a, t.body.pos.x, t.body.pos.z);
}

function shellAI(g, a) {
  const st = a.data, p = a.body.pos;
  st.cd = (st.cd ?? 30 + Math.random() * 40) - 1;
  if (st.open > 0) st.open--;
  a.body.prev.x = p.x; a.body.prev.y = p.y; a.body.prev.z = p.z;
  if ((g.tickN + a.id.length) % 5) return;
  const t = nearestHuman(g, a, 18);
  if (!t) return;
  const q = t.body.pos;
  faceTo(a, q.x, q.z);
  if (st.cd <= 0 && canSee(g, p.x, p.y + 0.8, p.z, q.x, q.y + 1.4, q.z)) {
    st.cd = 45 + Math.random() * 35; st.open = 40; a.swing = 1;
    shoot(g, a, 'bullet', p.x, p.y + 1.1, p.z, t, 0.3);
  }
}

function dragonAI(g, a) {
  const D = g.dims, st = a.data, b = a.body, p = b.pos;
  st.phase ??= 'circle'; st.t = (st.t ?? 0) + 1; st.ang ??= Math.atan2(p.z - EZ, p.x - EX);
  const hs = humans(g).filter((h) => dimOfX(h.body.pos.x) === 'end' && Math.hypot(h.body.pos.x - EX, h.body.pos.z - EZ) < 170);
  // Crystals heal it while it flies near them.
  let crystals = 0;
  for (const c of g.actors.values()) {
    if (c.mob !== 'heart_crystal' || !c.alive) continue;
    crystals++;
    if (g.tickN % 10 === 0 && a.hp < a.maxHp && Math.hypot(c.body.pos.x - p.x, c.body.pos.y - p.y, c.body.pos.z - p.z) < 52) g.heal(a, 1);
  }
  const go = (ph) => { st.phase = ph; st.t = 0; };
  let tx = p.x, ty = p.y, tz = p.z, speed = 0.6;
  switch (st.phase) {
    case 'circle': {
      st.ang += 0.011;
      tx = EX + Math.cos(st.ang) * 58; tz = EZ + Math.sin(st.ang) * 58; ty = 74 + Math.sin(st.ang * 3) * 6; speed = 0.62;
      if (st.t > (st.dur ??= 140 + Math.random() * 120) && hs.length) {
        st.dur = null;
        const r = Math.random();
        st.target = hs[Math.floor(Math.random() * hs.length)];
        if (crystals === 0 ? r < 0.4 : r < 0.15) go('perch');
        else if (r < (crystals === 0 ? 0.75 : 0.6)) go('swoop');
        else go('spit');
      }
      break;
    }
    case 'swoop': {
      const t = st.target;
      if (!t?.alive || dimOfX(t.body.pos.x) !== 'end') { go('circle'); break; }
      tx = t.body.pos.x; ty = t.body.pos.y + 1; tz = t.body.pos.z; speed = 0.95;
      if (Math.hypot(tx - p.x, ty - p.y, tz - p.z) < 2.5 || st.t > 100) {
        const dx = p.x - EX, dz = p.z - EZ, d = Math.hypot(dx, dz) || 1;
        st.climb = { x: p.x + (dx / d) * 24, y: 80, z: p.z + (dz / d) * 24 };
        go('climb');
      }
      break;
    }
    case 'climb': {
      tx = st.climb.x; ty = st.climb.y; tz = st.climb.z; speed = 0.8;
      if (Math.hypot(tx - p.x, ty - p.y, tz - p.z) < 4 || st.t > 70) { st.ang = Math.atan2(p.z - EZ, p.x - EX); go('circle'); }
      break;
    }
    case 'spit': {
      const t = st.target;
      if (!t?.alive) { go('circle'); break; }
      tx = p.x + b.vel.x * 2; ty = p.y; tz = p.z + b.vel.z * 2; speed = 0.12;
      faceTo(a, t.body.pos.x, t.body.pos.z);
      if (st.t === 22 || st.t === 40) {
        a.swing = 1;
        const fx = p.x - Math.sin(a.yaw) * 4, fz = p.z - Math.cos(a.yaw) * 4;
        shoot(g, a, 'orb', fx, p.y + 1.5, fz, t, 0.75);
        g.fxAll({ k: 'sound', name: 'roar', at: { x: p.x, y: p.y, z: p.z }, r: 60 });
      }
      if (st.t > 55) go('circle');
      break;
    }
    case 'perch': {
      const top = MAIN_TOP + 5;
      tx = EX; tz = EZ; ty = top + (st.perched ? 0 : 3); speed = st.perched ? 0.08 : 0.6;
      if (!st.perched && Math.hypot(EX - p.x, EZ - p.z) < 2.5 && Math.abs(p.y - (top + 3)) < 2.5) { st.perched = true; st.perchHp = a.hp; st.t = 0; }
      if (st.perched) {
        ty = top;
        const t = nearestHuman(g, a, 40);
        if (t) faceTo(a, t.body.pos.x, t.body.pos.z);
        if (t && st.t % 35 === 20) {
          a.swing = 1;
          // Breath lands on the target if close, else a wall of it 9 blocks out.
          const dx = t.body.pos.x - p.x, dz = t.body.pos.z - p.z, d = Math.hypot(dx, dz) || 1, k = d < 16 ? d : 9;
          cloud(g, p.x + (dx / d) * k, groundBelow(g, p.x + (dx / d) * k, top + 2, p.z + (dz / d) * k), p.z + (dz / d) * k, a, 3.2);
          g.fxAll({ k: 'sound', name: 'roar', at: { x: p.x, y: p.y, z: p.z }, r: 50 });
        }
        if (st.t > 220 || a.hp < st.perchHp - 30) { st.perched = false; st.climb = { x: EX + 30, y: 82, z: EZ + 10 }; go('climb'); }
      } else if (st.t > 240) go('circle');
      break;
    }
    default: go('circle');
  }
  // Steer.
  const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z, d = Math.hypot(dx, dy, dz) || 1;
  const want = Math.min(speed, d * 0.25);
  const v = b.vel, k = st.phase === 'swoop' ? 0.12 : 0.07;
  const vx = v.x + ((dx / d) * want - v.x) * k, vy = v.y + ((dy / d) * want - v.y) * k, vz = v.z + ((dz / d) * want - v.z) * k;
  if (st.phase === 'spit' || st.perched) { b.prev.x = p.x; b.prev.y = p.y; b.prev.z = p.z; b.vel.x = vx; b.vel.y = vy; b.vel.z = vz; p.x += vx; p.y += vy; p.z += vz; }
  else moveSelf(a, vx, vy, vz);
  // Wing buffet: knocks players aside when it passes through them.
  st.hitCd ??= {};
  for (const h of hs) {
    const q = h.body.pos;
    if (Math.hypot(q.x - p.x, q.z - p.z) < 3.4 && q.y > p.y - 2 && q.y < p.y + 2.8 && (st.hitCd[h.id] ?? 0) <= g.tickN) {
      st.hitCd[h.id] = g.tickN + 20;
      g.damage(h, st.phase === 'swoop' ? 7 : 4, 'melee', a);
      const hx = q.x - p.x, hz = q.z - p.z, hd = Math.hypot(hx, hz) || 1;
      g.knock(h, hx / hd, hz / hd, 1.3, 0.7);
      a.swing = 1;
    }
  }
}

function groundBelow(g, x, y, z) {
  let Y = Math.floor(y);
  for (let k = 0; k < 12 && Y > 1 && !solid(g, Math.floor(x), Y - 1, Math.floor(z)); k++) Y--;
  return Y;
}

// ====================================================================== projectiles + clouds (host)
function shoot(g, by, kind, x, y, z, target, speed) {
  const D = g.dims, q = target.body.pos;
  const dx = q.x - x, dy = q.y + 1 - y, dz = q.z - z, d = Math.hypot(dx, dy, dz) || 1;
  const id = ++D.seq;
  const p = { id, kind, x, y, z, vx: (dx / d) * speed, vy: (dy / d) * speed, vz: (dz / d) * speed, speed, target, by, age: 0 };
  D.proj.set(id, p);
  g.fxAll({ k: 'dproj', id, kind, x, y, z, vx: p.vx, vy: p.vy, vz: p.vz });
  g.fxAll({ k: 'sound', name: kind === 'orb' ? 'shoot' : 'pop', at: { x, y, z }, r: 24 });
}

function tickProjectiles(g) {
  const D = g.dims;
  for (const p of D.proj.values()) {
    p.age++;
    if (p.kind === 'bullet' && p.target?.alive) {
      const q = p.target.body.pos, dx = q.x - p.x, dy = q.y + 1 - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
      let vx = p.vx * 0.86 + (dx / d) * p.speed * 0.14, vy = p.vy * 0.86 + (dy / d) * p.speed * 0.14, vz = p.vz * 0.86 + (dz / d) * p.speed * 0.14;
      const s = Math.hypot(vx, vy, vz) || 1;
      p.vx = (vx / s) * p.speed; p.vy = (vy / s) * p.speed; p.vz = (vz / s) * p.speed;
      if (p.age % 4 === 0) g.fxAll({ k: 'dprojU', id: p.id, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz });
    }
    p.x += p.vx; p.y += p.vy; p.z += p.vz;
    let hit = null;
    for (const h of humans(g)) {
      const P = h.body.pos;
      if (Math.abs(P.x - p.x) < h.body.hw + 0.35 && Math.abs(P.z - p.z) < h.body.hw + 0.35 && p.y > P.y - 0.2 && p.y < P.y + h.body.h + 0.2) { hit = h; break; }
    }
    const block = !hit && BLOCKS[g.world.get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))]?.solid;
    if (!hit && !block && p.age < (p.kind === 'bullet' ? 170 : 120)) continue;
    D.proj.delete(p.id);
    g.fxAll({ k: 'dprojGone', id: p.id, x: p.x, y: p.y, z: p.z, kind: p.kind });
    if (p.kind === 'bullet') {
      if (hit) { g.damage(hit, 3, 'magic', p.by); applyEffect(g, hit, 'levitate', 50, 1); }
    } else if (p.kind === 'orb') {
      if (hit) g.damage(hit, 5, 'magic', p.by);
      if (hit || block) cloud(g, p.x, groundBelow(g, p.x, p.y + 1, p.z), p.z, p.by, 3);
    }
  }
}

function cloud(g, x, y, z, by, r) {
  const D = g.dims, id = ++D.seq;
  D.clouds.set(id, { id, x, y, z, r, by, until: g.tickN + 110 });
  g.fxAll({ k: 'dcloud', id, x, y, z, r, secs: 5.5 });
}
function tickClouds(g) {
  const D = g.dims;
  for (const c of D.clouds.values()) {
    if (g.tickN >= c.until) { D.clouds.delete(c.id); continue; }
    if (g.tickN % 10) continue;
    for (const h of humans(g)) {
      const P = h.body.pos;
      if (Math.hypot(P.x - c.x, P.z - c.z) < c.r && P.y > c.y - 1.5 && P.y < c.y + 2.5) g.damage(h, 2, 'magic', c.by?.alive ? c.by : null);
    }
  }
}

// ====================================================================== deaths, damage (host)
export function dimDeath(g, v) {
  const d = dimState(g);
  if (v.mob === 'heart_crystal') {
    d.crystals[v.data.pillar] = false;
    const p = v.body.pos;
    g.fxAll({ k: 'burst', x: p.x, y: p.y + 1, z: p.z, rgb: [255, 110, 230], n: 40, o: { spread: 1.2, speed: 6 } });
    g.fxAll({ k: 'sound', name: 'boom', at: { x: p.x, y: p.y, z: p.z }, r: 60 });
    for (const h of humans(g)) if (Math.hypot(h.body.pos.x - p.x, h.body.pos.y - p.y, h.body.pos.z - p.z) < 4) g.damage(h, 6, 'blast');
    const left = d.crystals.filter(Boolean).length;
    g.action(null, left ? `A Heart Crystal shattered · <b>${left}</b> left` : 'Every Heart Crystal is gone · the dragon can no longer heal', 3);
    return true;
  }
  if (v.mob === 'shellbox') { d.cityKilled[v.data.tower] = (d.cityKilled[v.data.tower] ?? 0) + 1; return true; }
  if (v.mob === 'void_dragon') { dragonDefeated(g, v); return true; }
  return false;
}

function dragonDefeated(g, v) {
  const d = dimState(g), D = g.dims;
  if (d.dragonDead) return;
  d.dragonDead = true; d.dragonHp = null;
  const p = v.body.pos;
  for (let i = 0; i < 6; i++) g.fxAll({ k: 'burst', x: p.x + (Math.random() - 0.5) * 6, y: p.y + 1 + Math.random() * 3, z: p.z + (Math.random() - 0.5) * 6, rgb: [200, 120, 255], n: 40, o: { spread: 2, speed: 7 } });
  g.fxAll({ k: 'sound', name: 'roar', at: { x: p.x, y: p.y, z: p.z }, r: 300 });
  g.fxAll({ k: 'sound', name: 'win', at: { x: p.x, y: p.y, z: p.z }, r: 300 });
  // Exit gate in the fountain, the egg on its column, the gateway out.
  genAround(g, EX, EZ, 1);
  const list = [];
  for (let z = EZ - 3; z <= EZ + 3; z++) for (let x = EX - 3; x <= EX + 3; x++) if (Math.hypot(x - EX, z - EZ) <= 2.6 && (x !== EX || z !== EZ)) list.push(x, MAIN_TOP, z, B.FAR_GATE);
  list.push(EX, MAIN_TOP + 5, EZ, B.WYRM_EGG);
  const G = D.gate1;
  genAround(g, G.x, G.z, 1);
  for (const [x, y, z, id] of gatewayCells(G.x, G.y, G.z)) list.push(x, y, z, id);
  setBlocks(g, list);
  for (const c of [...g.actors.values()]) if (c.mob === 'heart_crystal') g.removeActor(c);
  g.title(null, 'The Void Dragon is slain', 'The exit gate is open · a gateway to the outer islands appeared', 5, '#d8b0ff');
}

// mode.onDamage helper: Shellboxes shrug off hits while closed; wisp fireballs are milder than a full blast.
export function dimDamage(g, t, dmg, cause, by) {
  if (t.mob === 'shellbox' && !(t.data.open > 0)) return dmg * 0.35;
  if (cause === 'explosion' && by?.mob === 'ember_wisp') return dmg * 0.4;     // wisp fireballs sting, not one-shot
  return dmg;
}

// ====================================================================== tick (host)
export function dimTick(g) {
  const D = g.dims;
  if (!D || !g.world.chunked) return;
  dimState(g);
  for (const a of humans(g)) portalCheck(g, a);
  if (g.tickN % 20 === 7) for (const h of humans(g)) {
    const dim = dimOfX(h.body.pos.x);
    if (dim === 'nether' && Math.random() < 0.4) spawnNether(g, h);
    else if (dim === 'end') spawnEnd(g, h);
  }
  if (g.tickN % 20 === 11) tickCages(g);
  for (const a of g.actors.values()) if (a.mob && a.alive && SELF_AI[a.mob]) SELF_AI[a.mob](g, a);
  tickProjectiles(g);
  tickClouds(g);
  if (g.tickN % 40 === 21) despawnDims(g);
}

// ====================================================================== Ember Cages (host)
// The spawner blocks in the fortresses (dimgen.js places them): while a
// player is within CAGE_R blocks, each cage calls up an Ember Wisp every
// 6 to 10 seconds, never more than CAGE_MAX of its own alive at once. A
// broken cage (pickaxe) is just gone: the check is on the block itself.
const CAGE_R = 16, CAGE_MAX = 4;
function tickCages(g) {
  const D = g.dims, hs = humans(g).filter((h) => dimOfX(h.body.pos.x) === 'nether');
  if (!hs.length) return;
  const seen = new Set();
  D.cages ??= new Map();
  for (const h of hs) for (const sp of D.gen.nether.spawnersNear(h.body.pos.x, h.body.pos.z, CAGE_R + 1)) {
    const key = `${sp.x},${sp.y},${sp.z}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (g.world.get(sp.x, sp.y, sp.z) !== B.EMBER_SPAWNER) continue;
    if (!hs.some((q) => Math.hypot(q.body.pos.x - sp.x - 0.5, q.body.pos.y + 1 - sp.y - 0.5, q.body.pos.z - sp.z - 0.5) <= CAGE_R)) continue;
    const st = D.cages.get(key) ?? { next: g.tickN + 40 };
    D.cages.set(key, st);
    if (g.tickN < st.next) continue;
    let alive = 0;
    for (const a of g.actors.values()) if (a.mob === 'ember_wisp' && a.alive && a.data.cage === key) alive++;
    if (alive >= CAGE_MAX) { st.next = g.tickN + 40; continue; }
    // A free spot a few blocks round the cage (room for the wisp's body).
    for (let i = 0; i < 10; i++) {
      const x = sp.x + Math.floor(Math.random() * 7) - 3, y = sp.y + Math.floor(Math.random() * 3), z = sp.z + Math.floor(Math.random() * 7) - 3;
      if (g.world.get(x, y, z) !== B.AIR || g.world.get(x, y + 1, z) !== B.AIR) continue;
      const m = spawnSelf(g, 'ember_wisp', x + 0.5, y, z + 0.5, { cage: key, home: { x: sp.x + 0.5, y: sp.y + 2, z: sp.z + 0.5 } });
      g.fxAll({ k: 'burst', x: x + 0.5, y: y + 0.8, z: z + 0.5, rgb: [255, 120, 30], n: 16, o: { spread: 0.5, speed: 2.5, glow: true } });
      g.fxAll({ k: 'sound', name: 'fuse', at: { x: sp.x, y: sp.y, z: sp.z }, r: 18 });
      st.next = g.tickN + 120 + Math.floor(Math.random() * 80);
      void m;
      break;
    }
  }
}

// Players in a dimension other than the Overworld (survival skips its
// Overworld spawning for them).
export const inOverworld = (a) => dimOfX(a.body.pos.x) === 'over';

// The boss bar for players in the Far Isles.
export function dimBoss(g, me) {
  if (!g.world?.chunked || dimOfX(me.body.pos.x) !== 'end') return null;
  for (const a of g.actors.values()) if (a.mob === 'void_dragon' && a.alive) return { name: 'Void Dragon', frac: a.hp / a.maxHp };
  return null;
}

// ====================================================================== visuals (every machine)
export function dimFx(g, fx) {
  const D = g.dims;
  if (!D) return false;
  switch (fx.k) {
    case 'dproj': case 'dprojU': {
      let v = D.vis.get(fx.id);
      if (!v) {
        if (fx.k === 'dprojU') return true;
        const orb = fx.kind === 'orb';
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(orb ? 0.7 : 0.35, orb ? 0.7 : 0.35, orb ? 0.7 : 0.35), new THREE.MeshBasicMaterial({ color: orb ? 0xb050ff : 0xf4e8ff }));
        g.scene.add(mesh);
        v = { mesh, kind: fx.kind };
        D.vis.set(fx.id, v);
      }
      Object.assign(v, { x: fx.x, y: fx.y, z: fx.z, vx: fx.vx, vy: fx.vy, vz: fx.vz });
      return true;
    }
    case 'dprojGone': {
      const v = D.vis.get(fx.id);
      if (v) { v.mesh.parent?.remove(v.mesh); v.mesh.geometry.dispose(); v.mesh.material.dispose(); D.vis.delete(fx.id); }
      if (g.near(fx, 40)) g.particles?.burst(fx.x, fx.y, fx.z, fx.kind === 'orb' ? [180, 80, 255] : [240, 230, 255], 14, { spread: 0.4, speed: 2.4, glow: true, size: 0.14 });
      return true;
    }
    case 'dcloud': D.cvis.set(fx.id, { ...fx, until: performance.now() + fx.secs * 1000 }); return true;
    default: return false;
  }
}

function frame(g, dt) {
  const D = g.dims;
  if (!D || !g.me || !g.world?.chunked) return;
  const me = g.me, dim = dimOfX(me.body.pos.x);
  portalView(g, me, dt);
  // Drift Fruit: when one is eaten (the stack shrinks while eating), blink.
  const held = me.inv?.held();
  if (me.eating >= 0 && held && ITEMS[held.id]?.blink) { D.blinkId = held.id; D.blinkN = me.inv.count(held.id); }
  else if (D.blinkId) {
    if (me.inv.count(D.blinkId) < D.blinkN) { if (g.role === 'client') g.net.send({ t: 'act', kind: 'blink' }); else blink(g, me); }
    D.blinkId = null;
  }
  // Sky, fog and light follow the dimension you are in (runtime.setTime asks
  // mode.atmosphereAt); music too.
  if (dim !== D.viewDim) { D.viewDim = dim; g.setTime(g.timeOfDay ?? 0.3); }
  let dragon = null;
  const crystals = [];
  for (const a of g.actors.values()) {
    if (!a.alive) continue;
    if (a.mob === 'void_dragon') dragon = a;
    else if (a.mob === 'heart_crystal') crystals.push(a);
  }
  const music = dim === 'nether' ? 'game' : dim === 'end' ? (dragon ? 'boss' : 'chill') : (g.mode.music ?? 'game');
  if (music !== D.musicKey) { D.musicKey = music; setMusic(music); }
  // Projectiles drift between updates.
  const k = dt * 20;
  for (const v of D.vis.values()) {
    v.x += v.vx * k; v.y += v.vy * k; v.z += v.vz * k;
    v.mesh.position.set(v.x, v.y, v.z);
    v.mesh.rotation.x += dt * 4; v.mesh.rotation.y += dt * 5;
    if (Math.random() < 0.5) g.particles?.burst(v.x, v.y, v.z, v.kind === 'orb' ? [170, 70, 255] : [230, 220, 255], 1, { spread: 0.05, speed: 0.2, gravity: 0, size: 0.1, glow: true, life: [0.3, 0.6] });
  }
  // Breath clouds.
  const now = performance.now();
  for (const [id, c] of D.cvis) {
    if (now > c.until) { D.cvis.delete(id); continue; }
    if (!g.near(c, 60)) continue;
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * c.r;
      g.particles?.burst(c.x + Math.cos(a) * r, c.y + 0.2 + Math.random() * 0.8, c.z + Math.sin(a) * r, [150, 60, 230], 1, { spread: 0.1, speed: 0.3, gravity: -0.6, size: 0.22, glow: true, life: [0.6, 1.2] });
    }
  }
  // Ember Cages near you burn: flames and sparks rise from their cores.
  if (dim === 'nether') {
    if (!D.cageList || now - (D.cageAt ?? 0) > 1000) { D.cageAt = now; D.cageList = D.gen.nether.spawnersNear(me.body.pos.x, me.body.pos.z, 28); }
    for (const sp of D.cageList) {
      if (g.world.get(sp.x, sp.y, sp.z) !== B.EMBER_SPAWNER || Math.random() > dt * 24) continue;
      const hot = Math.random() < 0.7;
      g.particles?.burst(sp.x + 0.15 + Math.random() * 0.7, sp.y + 0.3 + Math.random() * 0.8, sp.z + 0.15 + Math.random() * 0.7, hot ? [255, 120 + Math.floor(Math.random() * 100), 30] : [90, 70, 66], hot ? 2 : 1,
        { spread: 0.08, speed: hot ? 0.7 : 0.4, gravity: hot ? -1.4 : -0.6, size: hot ? 0.15 : 0.2, glow: hot, life: [0.6, 1.2] });
    }
  }
  // Healing beams from the crystals to the dragon.
  let used = 0;
  if (dragon && dim === 'end') for (const c of crystals) {
    const P = c.body.pos, Q = dragon.body.pos;
    if (Math.hypot(P.x - Q.x, P.y - Q.y, P.z - Q.z) > 52) continue;
    let l = D.beams[used];
    if (!l) {
      l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xff7ae8 }));
      l.frustumCulled = false;
      D.beams.push(l);
      g.scene.add(l);
    }
    const pos = l.geometry.attributes.position;
    pos.setXYZ(0, P.x, P.y + 1, P.z); pos.setXYZ(1, Q.x, Q.y + 1.3, Q.z);
    pos.needsUpdate = true;
    l.visible = true;
    used++;
  }
  for (let i = used; i < D.beams.length; i++) D.beams[i].visible = false;
  // In a Rift Portal: the view darkens violet at the edges before you cross
  // (from the first step into the frame, like the swirl).
  const inRift = touchingPortal(g.world, me.body).rift;
  D.rift = inRift ? Math.min(1, Math.max(D.rift, PORTAL_START) + dt / 3) : Math.max(0, D.rift - dt * 2);
  let el = document.getElementById('dim-rift');
  if (D.rift > 0 && !el) {
    el = document.createElement('div');
    el.id = 'dim-rift';
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;background:radial-gradient(ellipse at center, rgba(160,60,220,0.15) 0%, rgba(110,20,170,0.75) 100%);opacity:0;transition:none';
    document.body.appendChild(el);
  }
  if (el) el.style.opacity = String(D.rift * 0.9);
}

// Hud line: which dimension and local coordinates.
export function dimHudRows(g, a) {
  const p = a.body.pos, dim = dimOfX(p.x);
  if (dim === 'nether') return { where: DIM_NAMES.nether, xyz: `${Math.floor(p.x) - 2048} ${Math.floor(p.y)} ${Math.floor(p.z) - 16384}` };
  if (dim === 'end') return { where: DIM_NAMES.end, xyz: `${Math.floor(p.x) - EX} ${Math.floor(p.y)} ${Math.floor(p.z) - EZ}` };
  return null;
}
export { NETHER_MAX_X };
