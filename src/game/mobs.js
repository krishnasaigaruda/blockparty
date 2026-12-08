// Mobs: dinosaurs for Dino Survival, night monsters and farm animals for the
// survival modes. Models are Blender models (assets/models), box creatures
// (same builder as pets) or avatars.
//
// Behaviours (host side, driven through Bot goals from a mode's botThink via
// mobGoal): animals wander, graze and flee when hit; hunters chase and bite
// (raptors and spiders pounce, spiders climb walls, the T-Rex stomps and
// charges, trikes charge when provoked); archers keep their distance and
// shoot real arrows; boomers hiss, swell and explode, breaking blocks. Arrows
// and fuses are drawn on every machine from fx events (installMobFx).
import { createAvatar } from '../cosmetics/avatar.js';
import * as THREE from 'three';
import { getModel } from '../cosmetics/glb.js';
import { buildCreature, wrapModel } from '../cosmetics/pets.js';
import { afterArmor } from '../engine/game/rules.js';
import { B, BLOCKS, dropOf } from '../engine/world/blocks.js';
import { ProjectileRenderer } from '../engine/render/projectiles.js';
import { SB } from '../modes/survival/items.js';
import { play } from '../engine/audio.js';

const legs4 = (c, w, h, sx, sz, y0 = 0) => [
  [w, h, w, c, -sx, y0 + h / 2, -sz, 'legFL'], [w, h, w, c, sx, y0 + h / 2, -sz, 'legFR'],
  [w, h, w, c, -sx, y0 + h / 2, sz, 'legBL'], [w, h, w, c, sx, y0 + h / 2, sz, 'legBR'],
];

export const MOBS = {
  raptor: {
    name: 'Raptor', unit: 1 / 6.5, width: 0.9, height: 1.8, hp: 30, damage: 6, speed: 1.35, hostile: 'always', reach: 1.6, xp: 12, pounce: true,
    drops: [['raw_dino', 1, 2], ['bone', 0, 2]], color: 0x8a6a3a,
    model: { boxes: [
      [4, 4, 9, 0x8a6a3a, 0, 8, 0], [3, 2, 6, 0xd8c08a, 0, 6.4, -0.5],
      [1.6, 6, 2, 0x6a4a2a, -1.6, 3, 1, 'legFL'], [1.6, 6, 2, 0x6a4a2a, 1.6, 3, 1, 'legFR'],
      [1, 2.4, 1, 0x6a4a2a, -1.6, 7, -4, 'legBL'], [1, 2.4, 1, 0x6a4a2a, 1.6, 7, -4, 'legBR'],
      [3.2, 3, 5, 0x8a6a3a, 0, 10.5, -6, 'head'], [3, 1, 4, 0xffffff, 0, 9.3, -7.4, 'head'],
      [0.8, 0.8, 0.4, 0xffd23f, -1.4, 11.2, -8, 'head'], [0.8, 0.8, 0.4, 0xffd23f, 1.4, 11.2, -8, 'head'],
      [0.6, 2, 3, 0xd8323a, 0, 12.4, -5.5, 'head'],
      [2, 2, 8, 0x8a6a3a, 0, 8.5, 8, 'tail'], [1.2, 1.2, 4, 0x6a4a2a, 0, 8.5, 13, 'tail'],
    ] },
  },
  trex: {
    name: 'T-Rex', unit: 1 / 2.7, width: 3.0, height: 6.0, hp: 400, damage: 18, speed: 1.0, hostile: 'always', reach: 4.8, xp: 120, boss: true, step: 1.1, stomp: true,
    drops: [['raw_dino', 6, 9], ['bone', 3, 6], ['rex_fang', 1, 2], ['emerald', 1, 3]], color: 0x5a7a3a,
    model: { boxes: [
      [5, 5.5, 8, 0x5a7a3a, 0, 9, 0], [4, 3, 6, 0xc8b878, 0, 7, -0.5],
      [2, 6, 3, 0x4a6a2a, -2.2, 3, 1, 'legFL'], [2, 6, 3, 0x4a6a2a, 2.2, 3, 1, 'legFR'],
      [0.8, 1.6, 0.8, 0x4a6a2a, -1.8, 9, -4, 'legBL'], [0.8, 1.6, 0.8, 0x4a6a2a, 1.8, 9, -4, 'legBR'],
      [4.4, 4, 6, 0x5a7a3a, 0, 13, -5, 'head'], [4.2, 1.2, 5, 0xffffff, 0, 11.2, -6.4, 'head'],
      [0.9, 0.9, 0.4, 0xff4a1a, -1.8, 14, -8, 'head'], [0.9, 0.9, 0.4, 0xff4a1a, 1.8, 14, -8, 'head'],
      [3, 3, 7, 0x5a7a3a, 0, 9.5, 7, 'tail'], [1.8, 1.8, 6, 0x4a6a2a, 0, 9, 12.5, 'tail'],
    ] },
  },
  trike: {
    name: 'Triceratops', unit: 1 / 3.2, width: 2.5, height: 3.0, hp: 130, damage: 11, speed: 0.85, hostile: 'provoked', reach: 3.6, xp: 40, charge: true, grazer: true,
    drops: [['raw_dino', 3, 5], ['hide', 1, 3], ['bone', 1, 2]], color: 0x5a7ab0,
    model: { boxes: [
      [6, 5, 9, 0x5a7ab0, 0, 6.5, 0], ...legs4(0x4a6a9a, 2, 4, 2.2, 3),
      [5, 4.4, 4, 0x5a7ab0, 0, 7, -6, 'head'], [7, 6, 1, 0xd8a050, 0, 9, -4.2, 'head'],
      [0.8, 0.8, 4, 0xf0ead8, -1.5, 9, -9, 'head'], [0.8, 0.8, 4, 0xf0ead8, 1.5, 9, -9, 'head'], [0.8, 1.6, 1, 0xf0ead8, 0, 7, -8.5, 'head'],
      [0.8, 0.8, 0.4, 0x1d1d24, -1.8, 8, -8, 'head'], [0.8, 0.8, 0.4, 0x1d1d24, 1.8, 8, -8, 'head'],
      [2, 2, 5, 0x5a7ab0, 0, 6.5, 6.5, 'tail'],
    ] },
  },
  stego: {
    name: 'Stegosaurus', unit: 1 / 3.1, width: 2.4, height: 2.9, hp: 100, damage: 8, speed: 0.75, hostile: 'provoked', reach: 3.4, xp: 25, grazer: true,
    drops: [['raw_dino', 2, 4], ['hide', 1, 2]], color: 0x8aa04a,
    model: { boxes: [
      [5, 5, 10, 0x8aa04a, 0, 6.5, 0], ...legs4(0x6a8a3a, 2, 4, 1.8, 3.5),
      [0.8, 3, 2, 0xd8642a, 0, 10, -3], [0.8, 4, 2.4, 0xd8642a, 0, 10.5, 0], [0.8, 3, 2, 0xd8642a, 0, 10, 3],
      [3, 2.6, 3.5, 0x8aa04a, 0, 5.5, -6.5, 'head'], ...[[-1, 0], [1, 0]].map(([s]) => [0.6, 0.6, 0.4, 0x1d1d24, s * 1.1, 6, -8.3, 'head']),
      [2, 2, 6, 0x8aa04a, 0, 6.5, 8, 'tail'], [0.6, 0.6, 2, 0xf0ead8, -1.2, 7, 10.5, 'tail'], [0.6, 0.6, 2, 0xf0ead8, 1.2, 7, 10.5, 'tail'],
    ] },
  },
  ptero: {
    name: 'Pterodactyl', unit: 1 / 4.7, width: 1.1, height: 1.2, hp: 22, damage: 4, speed: 1.4, hostile: 'always', reach: 1.6, xp: 15, fly: true,
    drops: [['raw_bird', 1, 2], ['bone', 0, 1]], color: 0xb0704a,
    model: { fly: true, flyHeight: 0.2, boxes: [
      [3, 3, 6, 0xb0704a, 0, 5, 0], [2.5, 2.5, 4, 0xb0704a, 0, 6, -4, 'head'], [1.2, 1, 4, 0xffd23f, 0, 5.4, -7.5, 'head'], [0.6, 2, 3, 0xd8642a, 0, 7.5, -2.5, 'head'],
      [9, 0.5, 4, 0x8a5030, -6, 5.5, 0, 'wingL'], [9, 0.5, 4, 0x8a5030, 6, 5.5, 0, 'wingR'], [1, 1, 4, 0xb0704a, 0, 5, 4.5, 'tail'],
    ] },
  },
  compy: {
    name: 'Compy', unit: 1 / 14, width: 0.45, height: 0.6, hp: 6, damage: 2, speed: 1.5, hostile: 'always', reach: 1.2, xp: 4, swarm: true,
    drops: [['raw_dino', 0, 1], ['bone', 0, 1]], color: 0x7ab04a,
    model: { boxes: [
      [3, 3, 6, 0x7ab04a, 0, 6, 0], [1, 4, 1.4, 0x5a8a3a, -1, 2.5, 0.5, 'legFL'], [1, 4, 1.4, 0x5a8a3a, 1, 2.5, 0.5, 'legFR'],
      [2.4, 2.4, 3.6, 0x7ab04a, 0, 8, -4, 'head'], ...[-1, 1].map((s) => [0.6, 0.6, 0.4, 0xd8323a, s * 1, 8.6, -5.9, 'head']),
      [1.4, 1.4, 6, 0x7ab04a, 0, 6.5, 6, 'tail'],
    ] },
  },
  zombie: {
    name: 'Zombie', width: 0.6, height: 2.0, hp: 20, damage: 3, speed: 0.75, hostile: 'always', reach: 1.6, xp: 8, humanoid: { outfit: 'zombie' }, reachArms: true,
    drops: [['raw_meat', 0, 1], ['bone', 0, 1]], burnsInDay: true,
  },
  skeleton: {
    name: 'Skeleton', width: 0.6, height: 2.0, hp: 16, damage: 3, speed: 0.75, hostile: 'always', reach: 1.6, xp: 10, humanoid: { outfit: 'skeleton' }, ranged: true,
    drops: [['bone', 1, 3], ['arrow', 0, 3]], burnsInDay: true,
  },
  mummy: {
    name: 'Mummy', width: 0.6, height: 2.0, hp: 26, damage: 4, speed: 0.7, hostile: 'always', reach: 1.6, xp: 12, humanoid: { outfit: 'zombie' }, reachArms: true,
    drops: [['bone', 0, 2], ['silk', 0, 1]], burnsInDay: false, slows: true,
  },
  spider: {
    name: 'Spider', width: 1.3, height: 0.9, hp: 16, damage: 2.5, speed: 0.95, hostile: 'night', reach: 1.6, xp: 10, climbs: true, pounce: true,
    drops: [['silk', 0, 2]],
  },
  boomer: {
    name: 'Boomer', width: 0.6, height: 1.8, hp: 20, damage: 0, speed: 0.8, hostile: 'always', reach: 1.4, xp: 14, explodes: true,
    drops: [['blast_powder', 0, 2]],
  },
  bigslime: {
    name: 'Big Slime', width: 1.0, height: 1.0, hp: 16, damage: 3, speed: 0.6, hostile: 'always', reach: 1.6, xp: 8, hop: true, squish: true,
    drops: [['melon_slice', 0, 2]],
  },
  cow: {
    name: 'Cow', width: 0.9, height: 1.4, hp: 10, damage: 0, speed: 0.6, hostile: 'never', reach: 1, xp: 2, passive: true,
    drops: [['raw_meat', 1, 3], ['hide', 0, 2]],
  },
  sheep: {
    name: 'Sheep', width: 0.9, height: 1.3, hp: 8, damage: 0, speed: 0.6, hostile: 'never', reach: 1, xp: 2, passive: true,
    drops: [['raw_meat', 1, 2], ['block:29', 1, 1]],
  },
  hog: {
    name: 'Hog', width: 0.9, height: 0.9, hp: 10, damage: 0, speed: 0.6, hostile: 'never', reach: 1, xp: 2, passive: true,
    drops: [['raw_meat', 1, 3]],
  },
  chicken: {
    name: 'Chicken', width: 0.45, height: 0.75, hp: 4, damage: 0, speed: 0.6, hostile: 'never', reach: 1, xp: 1, passive: true,
    drops: [['raw_bird', 1, 1], ['egg', 0, 1]],
  },
  // Survival World, second batch (behaviours in modes/survival/creatures.js).
  // animal: true = wildlife that is not passive (counted and despawned with
  // the animals, not the monsters).
  horse: {
    name: 'Horse', width: 1.2, height: 1.75, hp: 22, damage: 0, speed: 0.62, hostile: 'never', reach: 1, xp: 3, passive: true, grazer: true, rideable: true,
    drops: [['hide', 0, 2]],
  },
  wolf: {
    name: 'Wolf', width: 0.7, height: 0.95, hp: 16, damage: 3, speed: 0.92, hostile: 'provoked', reach: 1.5, xp: 4, grazer: true, animal: true,
    drops: [['hide', 0, 1], ['bone', 0, 1]],
  },
  fox: {
    name: 'Fox', width: 0.6, height: 0.7, hp: 8, damage: 0, speed: 0.8, hostile: 'never', reach: 1, xp: 2, passive: true,
    drops: [['hide', 0, 1], ['berries', 0, 1]],
  },
  goat: {
    name: 'Goat', width: 0.8, height: 1.25, hp: 12, damage: 2, speed: 0.7, hostile: 'provoked', reach: 1.4, xp: 3, grazer: true, animal: true, charge: true,
    drops: [['raw_meat', 1, 2], ['hide', 0, 1]],
  },
  bear: {
    name: 'Bear', width: 1.3, height: 1.4, hp: 32, damage: 6, speed: 0.72, hostile: 'provoked', reach: 1.8, xp: 8, grazer: true, animal: true,
    drops: [['raw_meat', 2, 3], ['hide', 1, 2]],
  },
  polarbear: {
    name: 'Snow Bear', width: 1.3, height: 1.4, hp: 32, damage: 6, speed: 0.72, hostile: 'provoked', reach: 1.8, xp: 8, grazer: true, animal: true,
    drops: [['raw_fish', 0, 2], ['hide', 1, 2]],
  },
  bat: {
    name: 'Bat', width: 0.5, height: 0.6, hp: 4, damage: 0, speed: 1.0, hostile: 'never', reach: 1, xp: 1, passive: true, fly: true, cave: true,
    model: { fly: true, flyHeight: 0.4 }, drops: [],
  },
  crawler: {
    name: 'Gloom Crawler', width: 1.1, height: 0.8, hp: 18, damage: 3.5, speed: 0.9, hostile: 'always', reach: 1.6, xp: 12, climbs: true, pounce: true, cave: true,
    drops: [['silk', 0, 2], ['amethyst_shard', 0, 1]],
  },
  hexer: {
    name: 'Hexer', width: 0.6, height: 2.1, hp: 24, damage: 2, speed: 0.75, hostile: 'always', reach: 1.6, xp: 14, caster: true,
    drops: [['glass_bottle', 0, 2], ['blast_powder', 0, 1], ['berries', 0, 2], ['ender_pearl', 0, 1]],
    rareDrops: [['totem_second_wind', 0.12]],   // runtime.kill rolls each [item, chance]
  },
};
// Survival wildlife, third batch: the pet models (assets/models) as wild
// animals, spawned by biome in modes/survival.js. Passive ones run when hit.
Object.assign(MOBS, {
  bunny: { name: 'Rabbit', width: 0.45, height: 0.55, hp: 3, damage: 0, speed: 0.85, hostile: 'never', reach: 1, xp: 1, passive: true, hop: true, drops: [['raw_bird', 0, 1], ['hide', 0, 1]] },
  frog: { name: 'Frog', width: 0.45, height: 0.45, hp: 4, damage: 0, speed: 0.7, hostile: 'never', reach: 1, xp: 1, passive: true, hop: true, drops: [['silk', 0, 1]] },
  penguin: { name: 'Penguin', width: 0.5, height: 0.85, hp: 6, damage: 0, speed: 0.5, hostile: 'never', reach: 1, xp: 1, passive: true, drops: [['raw_bird', 0, 2]] },
  turtle: { name: 'Turtle', width: 0.8, height: 0.45, hp: 12, damage: 0, speed: 0.3, hostile: 'never', reach: 1, xp: 2, passive: true, drops: [['hide', 0, 1]] },
  panda: { name: 'Panda', width: 1.2, height: 1.25, hp: 20, damage: 3, speed: 0.55, hostile: 'provoked', reach: 1.6, xp: 4, grazer: true, animal: true, drops: [['raw_meat', 1, 2], ['hide', 0, 1]] },
  axolotl: { name: 'Axolotl', width: 0.5, height: 0.4, hp: 6, damage: 0, speed: 0.6, hostile: 'never', reach: 1, xp: 1, passive: true, swims: true, drops: [] },
  // Night monster: a shade that only creeps closer while nobody looks at it
  // (behaviour in modes/survival/creatures.js).
  ghost: { name: 'Shade', width: 0.6, height: 1.9, hp: 18, damage: 3, speed: 1.05, hostile: 'night', reach: 1.5, xp: 12, shade: true, drops: [['amethyst_shard', 0, 1], ['silk', 0, 1]] },
});
// Horses come in three coats (each its own model); same animal otherwise.
MOBS.horse_dark = { ...MOBS.horse };
MOBS.horse_pale = { ...MOBS.horse };
// Village folk: one model per profession (trades in survival/creatures.js).
for (const [id, name] of [['farmer', 'Farmer'], ['smith', 'Smith'], ['librarian', 'Scholar'], ['butcher', 'Butcher'], ['healer', 'Healer']]) {
  MOBS[`villager_${id}`] = { name, width: 0.6, height: 2.0, hp: 20, damage: 0, speed: 0.6, hostile: 'never', reach: 1, xp: 0, passive: true, villager: id, drops: [] };
}

// { root, animate(dt, opts) } for a mob kind.
export function createMobModel(kind) {
  const def = MOBS[kind];
  // Mobs that build their own model (Survival dimensions: dragon, wisps...).
  if (def.customModel) return def.customModel(def);
  if (def.humanoid && !getModel(kind)) {
    const m = createAvatar({ name: def.name, look: { outfit: def.humanoid.outfit, color: '#4a6a3a' }, showName: false });
    // Archers carry their bow; others carry what their kind uses.
    const held = def.ranged ? 'bow' : def.humanoid.held ?? null;
    if (held) { try { m.setHeld(held); } catch (e) { /* model without hands */ } }
    return { root: m.root, model: m, animate: (dt, o) => m.animate(dt, o), def };
  }
  // Blender model (assets/models/<kind>.glb), scaled to the mob's height.
  const scene = getModel(kind);
  if (scene) {
    const h = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()).y || 1;
    const s = def.height / h;
    scene.scale.setScalar(s);
    const flags = { fly: def.fly || def.model?.fly, flyHeight: def.model?.flyHeight ?? 0.2, reachArms: def.reachArms, aimArms: def.ranged && !!def.humanoid, hop: def.hop, squish: def.squish, flap: def.model?.flap };
    const c = wrapModel(scene, def, { k: s, shadowR: def.width * 0.75, flags });
    return { root: c.root, model: c, animate: (dt, o) => { if (o.attack) c.body.userData.attack = 1; c.update(dt, o.speed ?? 0); }, def };
  }
  if (!def.model) { const m = createAvatar({ name: def.name, look: {}, showName: false }); return { root: m.root, model: m, animate: (dt, o) => m.animate(dt, o), def }; }
  const c = buildCreature(def.model, { unit: def.unit });
  return { root: c.root, model: c, animate: (dt, o) => c.update(dt, o.speed ?? 0), def };
}

// ============================================================ behaviours (host)

const IDLE = { type: 'hold' };
// Blocks that light up their surroundings: no monsters spawn near them.
export const LIGHT_BLOCKS = new Set([SB.TORCH, SB.CAMPFIRE, B.LAMP, B.AMBER_LAMP, B.SEA_LAMP, B.LANTERN, B.LANTERN_HANG, B.LAVA]);
// What each farm animal follows when a player holds it.
const LURE = { cow: ['apple', 'bread'], sheep: ['apple', 'bread'], hog: ['apple', 'melon_slice'], chicken: ['bread', 'melon_slice'] };

export function nearestPlayer(game, a, range = 64) {
  let best = null, bd = range;
  const p = a.body.pos;
  for (const o of game.actors.values()) {
    if (o.mob || !o.alive || o.spectator || o.hidden || o.data?.creative) continue;   // creative players are left alone
    const q = o.body.pos;
    const d = Math.hypot(q.x - p.x, (q.y - p.y) * 1.4, q.z - p.z);
    if (d < bd) { bd = d; best = o; }
  }
  return { actor: best, dist: best ? bd : Infinity };
}

// Open sky straight above (every solid block, leaves included, is cover).
export function skyExposed(world, x, y, z) {
  const X = Math.floor(x), Z = Math.floor(z);
  for (let yy = Math.floor(y) + 2; yy < world.sy; yy++) { const b = BLOCKS[world.get(X, yy, Z)]; if (b.solid && !b.liquid) return false; }
  return true;
}

export function nearLight(world, x, y, z, r = 7) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  for (let dy = -4; dy <= 4; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (LIGHT_BLOCKS.has(world.get(X + dx, Y + dy, Z + dz))) return true;
  return false;
}

// Dark enough for monsters: away from lights, and either under cover or at night.
export function isDark(game, x, y, z) {
  if (nearLight(game.world, x, y, z)) return false;
  return !skyExposed(game.world, x, y, z) || game.isNight();
}

// Can a mob of this kind stand at cell (x, y, z)?
// loose: only the centre column needs to be clear (big mobs in thick jungle;
// the bot pushes itself out of any wall it overlaps).
export function spawnable(world, kind, x, y, z, loose = false) {
  const d = MOBS[kind];
  const below = BLOCKS[world.get(x, y - 1, z)];
  if (!below.solid || below.liquid || below.render === 'cutout' || below.render === 'cross' || below.damage) return false;
  const r = d.width > 1.05 && !loose ? 1 : 0, hh = Math.ceil(d.height);
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) for (let k = 0; k < hh; k++) {
    const b = BLOCKS[world.get(x + dx, y + k, z + dz)];
    if (b.solid || b.liquid) return false;
  }
  return true;
}

// A random spot rmin..rmax blocks from (cx, cz): on the surface, or on a cave
// floor near height cy (o.cave). o.test(x, y, z) can veto a spot.
export function findSpawnSpot(game, kind, cx, cy, cz, rmin, rmax, o = {}) {
  const w = game.world;
  for (let i = 0; i < (o.tries ?? 6); i++) {
    const ang = Math.random() * Math.PI * 2, dist = rmin + Math.random() * (rmax - rmin);
    const x = Math.floor(cx + Math.cos(ang) * dist), z = Math.floor(cz + Math.sin(ang) * dist);
    if (x < 2 || z < 2 || x >= w.sx - 2 || z >= w.sz - 2) continue;
    let y = -1;
    const top = w.surface(x, z);
    if (o.cave) {
      let yy = Math.min(top - 3, Math.floor(cy + (Math.random() - 0.5) * 28));
      for (let k = 0; k < 12 && yy > 2; k++, yy--) if (spawnable(w, kind, x, yy, z, o.loose)) { y = yy; break; }
    } else if (top > 0 && !BLOCKS[w.get(x, top, z)].liquid && spawnable(w, kind, x, top, z, o.loose)) y = top;
    if (y < 0) continue;
    if (o.test && !o.test(x, y, z)) continue;
    return { x: x + 0.5, y, z: z + 0.5 };
  }
  return null;
}

const provokedBy = (game, a) => (a.lastHurtBy && a.lastHurtBy.alive && !a.lastHurtBy.mob && game.tickN - a.lastHurtAt < 600 ? a.lastHurtBy : null);

// Mode isEnemy helper for a mob looking at actor b.
export function mobHostile(game, a, b) {
  const h = a.def?.hostile;
  if (b.mob) return false;
  if (h === 'always') return true;
  if (h === 'never') return false;
  const prov = a.lastHurtBy === b && game.tickN - a.lastHurtAt < 600;
  if (h === 'provoked') return prov;
  if (h === 'night') return prov || game.isNight() || a.data.inDark === true;
  return false;
}

// Runtime 'sun' damage only hurts monsters standing under the open sky.
export function sunDamage(game, t, dmg) {
  const p = t.body.pos;
  if (t.body.inWater || !skyExposed(game.world, p.x, p.y + t.body.h - 1.5, p.z)) return 0;
  game.fxAll({ k: 'burn', x: p.x, y: p.y + t.body.h * 0.6, z: p.z });
  return dmg;
}

// The goal for a mob this tick (call from mode.botThink for actors with a.mob).
// o: { simRange, wanderRadius, waveRange }
export function mobGoal(game, a, bot, o = {}) {
  const d = a.def;
  if (!d) return null;
  const st = a.data;
  const near = nearestPlayer(game, a, o.simRange ?? 72);
  st.near = near.dist;
  if (!near.actor && !st.wave && !d.boss) { a.speedMul = 1; return IDLE; }   // asleep far from everyone
  if ((game.tickN + bot.slot) % 40 === 0) st.inDark = !skyExposed(game.world, a.body.pos.x, a.body.pos.y, a.body.pos.z);
  if (st.pounceCd > 0) st.pounceCd--;
  st.home ??= { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z };
  if (d.swims) { const sg = swimGoal(game, a, near); if (sg) return sg; }   // mod mobs that live in water / lava
  if (d.passive || (d.grazer && !provokedBy(game, a))) return grazeGoal(game, a, bot, near, o);
  if (d.explodes) return boomerGoal(game, a, bot);
  if (d.ranged) return archerGoal(game, a, bot);
  return hunterGoal(game, a, bot, near, o);
}

// Swimmers (mods: "swims": true) remember the liquid they were last in and
// head back to it, so a lava lizard does not wander off across the land. A
// hostile one still lunges at players right at the shore.
function swimGoal(game, a, near) {
  const st = a.data, p = a.body.pos;
  const inLiq = BLOCKS[game.world.get(Math.floor(p.x), Math.floor(p.y + 0.3), Math.floor(p.z))]?.liquid;
  if (inLiq) { st.pool = { x: p.x, y: p.y, z: p.z }; st.home = st.pool; return a.def.passive || !near.actor || near.dist > 8 ? { type: 'wander', radius: 4, center: st.pool } : null; }
  if (!st.pool) return null;
  if (!a.def.passive && near.actor && near.dist < 3) return null;
  return { type: 'goto', x: st.pool.x, y: st.pool.y, z: st.pool.z, near: 0.6, sprint: true };
}

// Animals (and calm plant-eaters): wander near home, stop to graze and look
// around, follow a player holding food they like, run away when hit.
function grazeGoal(game, a, bot, near, o) {
  const st = a.data, now = game.tickN, p = a.body.pos;
  if (a.def.passive && a.lastHurtBy && now - a.lastHurtAt < 110) {
    a.speedMul = 1.12;
    st.home = null;
    return { type: 'flee', from: a.lastHurtBy };
  }
  a.speedMul = 1;
  if (a.def.passive && near.actor && near.dist < 8) {
    const held = game.heldOf(near.actor);
    if (held && LURE[a.mob]?.includes(held)) return { type: 'follow', target: near.actor, dist: 2.2 };
  }
  if ((st.graze = (st.graze ?? Math.floor(Math.random() * 120)) - 1) <= 0) {
    st.idle = Math.random() < 0.55;
    st.graze = st.idle ? 40 + Math.random() * 140 : 90 + Math.random() * 160;
    st.lookYaw = a.yaw + (Math.random() - 0.5) * 2.6;
    bot.wanderTo = null;
  }
  // Herds: plant-eaters keep near others of their kind.
  if (a.def.grazer && !a.def.rideable && (now + bot.slot) % 40 === 0) {   // horses roam alone
    let sx = 0, sz = 0, n = 0;
    for (const o of game.actors.values()) if (o !== a && o.def?.name === a.def.name && o.alive && Math.hypot(o.body.pos.x - p.x, o.body.pos.z - p.z) < 32) { sx += o.body.pos.x; sz += o.body.pos.z; n++; }
    if (n) { st.home = { x: sx / n, y: p.y, z: sz / n }; st.herded = true; }
  }
  if (st.idle) {
    const dy = Math.atan2(Math.sin(st.lookYaw - a.yaw), Math.cos(st.lookYaw - a.yaw));
    a.yaw += dy * 0.06;
    a.pitch += ((Math.sin(now * 0.05 + bot.slot) > 0.3 ? 0.5 : 0) - a.pitch) * 0.1;
    return { type: 'custom' };
  }
  return { type: 'wander', radius: st.herded ? 5 : (o.wanderRadius ?? 9), center: st.home ?? p };
}

// Melee hunters: chase and bite. Pouncers leap in, climbers scale walls,
// chargers speed up, the boss stomps.
function hunterGoal(game, a, bot, near, o) {
  const d = a.def, st = a.data;
  let t;
  if (d.grazer) {
    t = provokedBy(game, a);
    // The herd defends its own: nearby members of the same kind join in.
    if (t && (game.tickN + bot.slot) % 20 === 0) for (const o of game.actors.values()) {
      if (o === a || o.mob !== a.mob || !o.alive || provokedBy(game, o)) continue;
      if (Math.hypot(o.body.pos.x - a.body.pos.x, o.body.pos.z - a.body.pos.z) < 14) { o.lastHurtBy = t; o.lastHurtAt = game.tickN; }
    }
  }
  else if (st.wave || d.boss) t = near.actor && near.dist < (o.waveRange ?? 220) ? near.actor : null;
  else {
    // Like Minecraft monsters: notice you only with line of sight, then keep
    // chasing ~6 s after losing sight of you.
    const seen = bot.nearestEnemy(st.range ?? 20);
    if (seen && bot.visibleNow?.(seen) !== false) { st.target = seen; st.lostT = game.tickN; }
    t = st.target && st.target.alive && game.tickN - (st.lostT ?? 0) < 120 ? st.target : null;
    if (t && bot.visibleNow?.(t)) st.lostT = game.tickN;
  }
  // Give up once the target is far away: run off and they lose interest
  // (waves and bosses excepted; they hunt the whole arena).
  if (t && !st.wave && !d.boss) {
    const gap = Math.hypot(t.body.pos.x - a.body.pos.x, t.body.pos.z - a.body.pos.z);
    if (gap > Math.max(36, (st.range ?? 20) * 1.8)) { t = null; st.target = null; if (a.lastHurtBy) a.lastHurtBy = null; }
  }
  if (!t || !game.isEnemy(a, t)) {
    a.speedMul = 1;
    if (st.wave && near.actor) { const q = near.actor.body.pos; return { type: 'goto', x: q.x, y: q.y, z: q.z, near: 2, sprint: true }; }
    // Idle: stand a few seconds, then stroll a short way (not constant wandering).
    if ((st.idleT = (st.idleT ?? Math.random() * 80) - 1) <= 0) { st.strolling = !st.strolling; st.idleT = st.strolling ? 60 + Math.random() * 60 : 60 + Math.random() * 120; bot.wanderTo = null; }
    if (!st.strolling) return { type: 'hold', still: true };
    return { type: 'wander', radius: 8, center: st.home };
  }
  const p = a.body.pos, q = t.body.pos;
  const dist = Math.hypot(q.x - p.x, q.z - p.z), dy = q.y - p.y;
  if (d.climbs && a.body.collidedH && bot.wantsMove && dy > -1) { a.body.vel.y = Math.max(a.body.vel.y, 0.2); a.body.fallDistance = 0; }
  if (d.pounce && a.body.onGround && (st.pounceCd ?? 0) <= 0 && dist > 2.2 && dist < 5.5 && Math.abs(dy) < 1.6 && bot.visibleNow(t)) {
    const k = 1 / (dist || 1);
    a.body.vel.x = (q.x - p.x) * k * 0.46; a.body.vel.z = (q.z - p.z) * k * 0.46; a.body.vel.y = 0.4;
    a.body.onGround = false;
    st.pounceCd = 45 + Math.random() * 55;
    game.fxAll({ k: 'sound', name: 'claw', at: { x: p.x, y: p.y, z: p.z }, r: 18 });
  }
  // Raptor packs flank: each one swings out to its own side before closing in.
  if (a.mob === 'raptor' && dist > 4.5 && dist < 26) {
    const side = (bot.slot % 2 ? 1 : -1) * (1 + (bot.slot % 3) * 0.4), ux = (q.x - p.x) / dist, uz = (q.z - p.z) / dist;
    const fx = q.x - ux * 2.5 + -uz * side * 4, fz = q.z - uz * 2.5 + ux * side * 4;
    a.speedMul = 1.15;
    return { type: 'goto', x: fx, y: q.y, z: fz, near: 1.2, sprint: true };
  }
  if (d.charge) a.speedMul = dist > 4 ? 1.3 : 1;
  if (d.stomp) bossMoves(game, a, t, dist);
  if (a.mob === 'compy' && Math.random() < 0.01 && a.body.onGround) a.input.jump = true;
  return { type: 'fight', target: t, noRetreat: true, noGun: true };
}

// T-Rex: roars when it first sees you, charges from afar and stomps the
// ground (hurts and throws everyone close).
function bossMoves(game, a, t, dist) {
  const st = a.data, p = a.body.pos;
  if (!st.roared) { st.roared = true; game.fxAll({ k: 'sound', name: 'roar' }); }
  st.stompCd = (st.stompCd ?? 90) - 1;
  a.speedMul = dist > 9 ? 1.55 : 1;
  if (st.stompCd <= 0 && dist < 6 && a.body.onGround) {
    st.stompCd = 110 + Math.random() * 90;
    game.fxAll({ k: 'stomp', x: p.x, y: p.y, z: p.z });
    for (const o of game.actors.values()) {
      if (o.mob || !o.alive || o.spectator) continue;
      const dx = o.body.pos.x - p.x, dz = o.body.pos.z - p.z, dd = Math.hypot(dx, dz);
      if (dd > 6.5 || Math.abs(o.body.pos.y - p.y) > 3) continue;
      game.damage(o, afterArmor(8 * (1 - dd / 8), o.armorPoints?.() ?? 0), 'stomp', a);
      game.knock(o, dx / (dd || 1), dz / (dd || 1), 1.2, 0.4);
    }
  }
  if (Math.random() < 0.004) game.fxAll({ k: 'sound', name: 'roar', at: { x: p.x, y: p.y, z: p.z }, r: 48 });
}

// Archers keep 5..13 blocks away, strafe, and loose an arrow every ~1.5 s.
function archerGoal(game, a, bot) {
  const st = a.data;
  const t = bot.nearestEnemy(24);
  if (!t) { st.draw = 0; return { type: 'wander', radius: 10, center: st.home }; }
  const p = a.body.pos, q = t.body.pos;
  const dist = Math.hypot(q.x - p.x, q.z - p.z);
  if (!bot.visibleNow(t) || dist > 18) { st.draw = 0; return { type: 'fight', target: t, noRetreat: true, noGun: true }; }
  const err = bot.lookAt(q.x, q.y + t.body.h * 0.7 + dist * 0.05, q.z, 0.45);
  if ((st.strafeT = (st.strafeT ?? 0) - 1) <= 0 || a.body.collidedH) { st.strafeDir = -(st.strafeDir ?? 1); st.strafeT = 25 + Math.random() * 40; }
  const fwd = dist < 5 ? -1 : dist > 13 ? 1 : 0;
  bot.safeMove(fwd, st.strafeDir * 0.7, 3);
  if (a.body.collidedH && a.body.onGround) a.input.jump = true;
  st.draw = (st.draw ?? 0) + 1;
  if (st.draw >= (st.drawNeed ?? 30) && err < 0.25) {
    st.draw = 0;
    st.drawNeed = 30 + Math.random() * 30;
    shootArrow(game, a, { target: t, speed: 1.6, dmg: 2 + Math.random() * 2, spread: 0.035 });
    a.swing = 1;
  }
  return { type: 'custom' };
}

// Boomers walk up to you, hiss and swell for 1.6 s, then blow up (unless you
// got away). Explosions break blocks (o.breakBlocks) and hurt everyone near.
function boomerGoal(game, a, bot) {
  const st = a.data, p = a.body.pos;
  if (st.fuse > 0) {
    const t = st.fuseTarget;
    const tp = t && t.alive ? t.body.pos : null;
    const dd = tp ? Math.hypot(tp.x - p.x, tp.y - p.y, tp.z - p.z) : 99;
    if (dd > 6.5) { st.fuse = 0; game.fxAll({ k: 'fuse', id: a.id, on: false }); }
    else if (++st.fuse >= 32) {
      st.fuse = 0;
      a.alive = false; a.hp = 0;
      explode(game, p.x, p.y + 0.8, p.z, game.mobRules?.boomPower ?? 3, { by: a, self: a, ...(game.mobRules?.boom ?? {}) });
      game.removeActor(a);
      return IDLE;
    }
    if (tp) bot.lookAt(tp.x, tp.y + 1, tp.z, 0.4);
    return { type: 'custom' };
  }
  const t = bot.nearestEnemy(18);
  if (!t) return { type: 'wander', radius: 10, center: st.home };
  const q = t.body.pos;
  const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
  if (d < 2.7 && bot.visibleNow(t)) {
    st.fuse = 1; st.fuseTarget = t;
    game.fxAll({ k: 'fuse', id: a.id, on: true, at: { x: p.x, y: p.y, z: p.z } });
    return { type: 'custom' };
  }
  return { type: 'fight', target: t, noRetreat: true, noGun: true, noMelee: true };
}

// ============================================================ explosions

// Host: damage and throw actors, break blocks (o.breakBlocks !== false), drop
// some of them (o.dropChance), o.onBlock(x, y, z, id) before each break,
// o.protect(x, y, z, id) to keep a block.
export function explode(game, x, y, z, power = 3, o = {}) {
  if (game.role === 'client') return;
  game.fxAll({ k: 'boom', x, y, z });
  game.veh?.onBlast(x, y, z, power, o.by ?? null);   // blasts damage vehicles (game/vehicles.js)
  const R = power * 2.2;
  for (const t of [...game.actors.values()]) {
    if (!t.alive || t.spectator || t === o.self) continue;
    const c = t.body.pos;
    const dx = c.x - x, dy = c.y + t.body.h * 0.5 - y, dz = c.z - z, d = Math.hypot(dx, dy, dz);
    if (d > R) continue;
    const f = 1 - d / R;
    let dmg = (f * f * 0.5 + f * 0.5) * power * 7;
    if (!t.mob) dmg = afterArmor(dmg, t.armorPoints?.() ?? 0);
    if (dmg > 0.5) game.damage(t, dmg, 'explosion', o.by ?? null);
    const hd = Math.hypot(dx, dz) || 1;
    game.knock(t, dx / hd, dz / hd, f * 1.5, f * 0.3);
  }
  if (o.breakBlocks === false) return;
  const w = game.world, list = [];
  const rr = power * 0.95, Rr = Math.ceil(rr + 1);
  const X0 = Math.floor(x), Y0 = Math.floor(y), Z0 = Math.floor(z);
  for (let dy = -Rr; dy <= Rr; dy++) for (let dz = -Rr; dz <= Rr; dz++) for (let dx = -Rr; dx <= Rr; dx++) {
    if (Math.hypot(dx, dy * 1.15, dz) + Math.random() * 0.9 > rr + 0.5) continue;
    const X = X0 + dx, Y = Y0 + dy, Z = Z0 + dz;
    const id = w.get(X, Y, Z);
    if (!id) continue;
    const b = BLOCKS[id];
    if (b.liquid || b.blast >= 2 || !Number.isFinite(b.hardness) || b.hardness > 20) continue;
    if (o.protect?.(X, Y, Z, id)) continue;
    o.onBlock?.(X, Y, Z, id);
    w.set(X, Y, Z, B.AIR);
    list.push(X, Y, Z);
    if (Math.random() < (o.dropChance ?? 0.3)) {
      const drop = game.mode.dropOf?.(game, id) ?? dropOf(id);
      if (drop) game.spawnDrop(drop, 1, X + 0.5, Y + 0.4, Z + 0.5, { scatter: true });
    }
  }
  if (list.length) game.fxAll({ k: 'blast', list });
}

// ============================================================ arrows

// Host: loose an arrow from actor a, either at o.target (ballistic aim with
// lead) or along o.yaw/o.pitch (defaults to where a looks).
export function shootArrow(game, a, o = {}) {
  if (game.role === 'client') return null;
  const M = game.mobFx;
  if (!M) return null;
  const e = { x: a.body.pos.x, y: a.body.pos.y + (a.mob ? a.body.h * 0.82 : (a.body.sneaking ? 1.45 : 1.55)), z: a.body.pos.z };
  const speed = o.speed ?? 1.6, g = 0.05;
  let vx, vy, vz;
  if (o.target) {
    const t = o.target, q = t.body.pos;
    let hd = Math.hypot(q.x - e.x, q.z - e.z) || 0.01;
    const flight = hd / speed;
    const tx = q.x + t.body.vel.x * flight * 0.8, tz = q.z + t.body.vel.z * flight * 0.8;
    const dx = tx - e.x, dz = tz - e.z, dy = q.y + t.body.h * 0.6 - e.y;
    hd = Math.hypot(dx, dz) || 0.01;
    const v2 = speed * speed;
    const disc = v2 * v2 - g * (g * hd * hd + 2 * dy * v2);
    const ang = disc >= 0 ? Math.atan((v2 - Math.sqrt(disc)) / (g * hd)) : Math.PI / 4;
    vx = (dx / hd) * Math.cos(ang) * speed; vz = (dz / hd) * Math.cos(ang) * speed; vy = Math.sin(ang) * speed;
  } else {
    const yaw = o.yaw ?? a.yaw, pitch = o.pitch ?? a.pitch;
    vx = -Math.sin(yaw) * Math.cos(pitch) * speed; vy = -Math.sin(pitch) * speed; vz = -Math.cos(yaw) * Math.cos(pitch) * speed;
  }
  const sp = (o.spread ?? 0.01) * speed;
  vx += (Math.random() - 0.5) * 2 * sp; vy += (Math.random() - 0.5) * 2 * sp; vz += (Math.random() - 0.5) * 2 * sp;
  const n = Math.hypot(vx, vy, vz) || 1;
  const id = (M.seq = (M.seq ?? 0) + 1);
  const ar = { id, x: e.x + (vx / n) * 0.5, y: e.y + (vy / n) * 0.5, z: e.z + (vz / n) * 0.5, vx, vy, vz, by: a, dmg: o.dmg ?? 4, age: 0, stuck: 0, player: !a.mob, pickup: o.pickup !== false };
  M.live.set(id, ar);
  game.fxAll({ k: 'arrow', id, x: ar.x, y: ar.y, z: ar.z, vx, vy, vz });
  game.fxAll({ k: 'sound', name: 'bow', at: { x: e.x, y: e.y, z: e.z }, r: 22 });
  return ar;
}

function arrowHitsActor(game, ar, x, y, z) {
  for (const t of game.actors.values()) {
    if (t === ar.by || !t.alive || t.spectator) continue;
    if (ar.by?.mob ? t.mob : (!t.mob && !game.rules.pvp)) continue;
    const b = t.body, P = b.pos, m = b.hw + 0.15;
    if (x > P.x - m && x < P.x + m && z > P.z - m && z < P.z + m && y > P.y - 0.1 && y < P.y + b.h + 0.1) return t;
  }
  return null;
}

// Host: light a TNT block at (x, y, z): it flashes for 3 s, then blows up.
export function primeTnt(game, x, y, z, o = {}) {
  const M = game.mobFx;
  if (!M || game.role === 'client') return;
  game.world.set(x, y, z, B.AIR);
  game.broadcastBlock(x, y, z);
  const id = (M.seq = (M.seq ?? 0) + 1);
  M.tnt.set(id, { id, x: x + 0.5, y, z: z + 0.5, fuse: o.fuse ?? 60, o });
  game.fxAll({ k: 'tnt', id, x: x + 0.5, y, z: z + 0.5, fuse: o.fuse ?? 60 });
  game.fxAll({ k: 'sound', name: 'fuse', at: { x, y, z } });
}

// Host, every tick: arrows fly, hit, stick; lit TNT counts down.
export function tickMobs(game) {
  const M = game.mobFx;
  if (!M) return;
  const w = game.world;
  for (const t of M.tnt.values()) {
    if (--t.fuse > 0) continue;
    M.tnt.delete(t.id);
    game.fxAll({ k: 'arrowGone', id: t.id });
    explode(game, t.x, t.y + 0.5, t.z, t.o.power ?? 4, { ...(game.mobRules?.boom ?? {}), ...t.o });
  }
  for (const ar of M.live.values()) {
    if (ar.stuck > 0) { if (--ar.stuck === 0) { M.live.delete(ar.id); game.fxAll({ k: 'arrowGone', id: ar.id }); } continue; }
    ar.age++;
    const sp = Math.hypot(ar.vx, ar.vy, ar.vz);
    const n = Math.max(1, Math.ceil(sp / 0.3));
    let hit = null;
    for (let i = 1; i <= n && !hit; i++) {
      const x = ar.x + ar.vx * i / n, y = ar.y + ar.vy * i / n, z = ar.z + ar.vz * i / n;
      const t = arrowHitsActor(game, ar, x, y, z);
      if (t) { hit = { t, x, y, z }; break; }
      const bl = BLOCKS[w.get(Math.floor(x), Math.floor(y), Math.floor(z))];
      if (bl.solid && !bl.liquid && (bl.render !== 'shape' || y - Math.floor(y) < (bl.collideTop ?? 1))) {
        hit = { block: true, x: ar.x + ar.vx * (i - 1) / n, y: ar.y + ar.vy * (i - 1) / n, z: ar.z + ar.vz * (i - 1) / n };
      }
    }
    if (hit?.t) {
      const t = hit.t, hs = Math.hypot(ar.vx, ar.vz) || 1;
      M.live.delete(ar.id);
      game.fxAll({ k: 'arrowGone', id: ar.id });
      const dmg = ar.dmg * Math.min(1.2, 0.5 + sp / 3);
      game.damage(t, dmg, 'arrow', ar.by ?? null);
      game.knock(t, ar.vx / hs, ar.vz / hs, 0.35);
      game.fxAll({ k: 'hit', x: hit.x, y: hit.y, z: hit.z, crit: false, dmg, by: ar.by?.id, target: t.id });
      if (ar.by === game.me) game.hud.hit(false);
      continue;
    }
    if (hit?.block) {
      ar.x = hit.x; ar.y = hit.y; ar.z = hit.z;
      ar.vx = ar.vy = ar.vz = 0;
      game.fxAll({ k: 'arrowStop', id: ar.id, x: ar.x, y: ar.y, z: ar.z });
      if (ar.player && ar.pickup) { M.live.delete(ar.id); game.fxAll({ k: 'arrowGone', id: ar.id }); game.spawnDrop('arrow', 1, ar.x, ar.y, ar.z, { delay: 10, vy: 0 }); }
      else ar.stuck = 60;
      continue;
    }
    ar.x += ar.vx; ar.y += ar.vy; ar.z += ar.vz;
    const drag = BLOCKS[w.get(Math.floor(ar.x), Math.floor(ar.y), Math.floor(ar.z))].liquid ? 0.6 : 0.99;
    ar.vx *= drag; ar.vy = ar.vy * drag - 0.05; ar.vz *= drag;
    if (ar.age > 240 || ar.y < -5) { M.live.delete(ar.id); game.fxAll({ k: 'arrowGone', id: ar.id }); }
  }
}

// ============================================================ visuals (every machine)

// Call from the mode's generate() (runs on host and clients).
export function installMobFx(game) {
  if (game.mobFx) return game.mobFx;
  const M = game.mobFx = { live: new Map(), vis: new Map(), fuses: new Map(), tnt: new Map(), proj: null, seq: 0 };
  game.frameHooks.push((dt) => mobFrame(game, dt));
  return M;
}

export function disposeMobFx(game) {
  const M = game.mobFx;
  if (!M) return;
  if (M.proj) { M.proj.clear(); game.scene.remove(M.proj.group); }
  M.vis.clear(); M.live.clear(); M.fuses.clear(); M.tnt.clear();
  game.mobFx = null;
}

function tintView(view, f) {
  view.group.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (!o.userData.mobOwn) {
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      o.userData.mobOwn = true;
    }
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.emissive) m.emissive.setRGB(f, f, f);
  });
}

function mobFrame(game, dt) {
  const M = game.mobFx;
  if (!M) return;
  if (!M.proj && game.particles) M.proj = new ProjectileRenderer(game.scene, game.particles);
  const k = Math.min(0.1, dt) * 20, drag = Math.pow(0.99, k);
  for (const v of M.vis.values()) {
    v.age = (v.age ?? 0) + dt;
    if (v.kind === 'tnt') { v.fuse -= k; continue; }
    if (v.age > 20) { M.vis.delete(v.id); continue; }
    if (v.stuck) continue;
    v.x += v.vx * k; v.y += v.vy * k; v.z += v.vz * k;
    v.vx *= drag; v.vz *= drag; v.vy = v.vy * drag - 0.05 * k;
  }
  M.proj?.sync(M.vis, game.t, dt);
  const now = performance.now();
  for (const [id, t0] of M.fuses) {
    const a = game.actors.get(id), view = game.views.get(id);
    if (!a || !a.alive || !view?.group) { M.fuses.delete(id); continue; }
    const f = Math.min(1, (now - t0) / 1600);
    const s = 1 + f * 0.28 + Math.sin(now * 0.03) * 0.03 * f;
    view.group.scale.set(s, 1 + f * 0.1, s);
    tintView(view, Math.sin(now * (0.01 + f * 0.035)) > 0.15 ? 0.3 + f * 0.7 : 0);
  }
}

// fx events from the mobs (route unknown fx kinds here from mode.onFx).
// Returns true when handled.
export function mobFx(game, fx) {
  const M = game.mobFx;
  if (!M) return false;
  switch (fx.k) {
    case 'arrow': M.vis.set(fx.id, { id: fx.id, kind: 'arrow', x: fx.x, y: fx.y, z: fx.z, vx: fx.vx, vy: fx.vy, vz: fx.vz, stuck: false, age: 0 }); return true;
    case 'arrowStop': {
      const v = M.vis.get(fx.id);
      if (v) { v.x = fx.x; v.y = fx.y; v.z = fx.z; v.stuck = true; v.age = 0; }
      if (game.near(fx, 14)) play('impact');
      return true;
    }
    case 'arrowGone': M.vis.delete(fx.id); return true;
    case 'tnt': M.vis.set(fx.id, { id: fx.id, kind: 'tnt', x: fx.x, y: fx.y, z: fx.z, vx: 0, vy: 0, vz: 0, fuse: fx.fuse, stuck: true, age: 0 }); return true;
    case 'fuse': {
      if (fx.on) { M.fuses.set(fx.id, performance.now()); if (!fx.at || game.near(fx.at, 18)) play('fuse'); }
      else { M.fuses.delete(fx.id); const v = game.views.get(fx.id); if (v?.group) { v.group.scale.set(1, 1, 1); tintView(v, 0); } }
      return true;
    }
    case 'blast':
      if (game.role === 'client') for (let i = 0; i < fx.list.length; i += 3) game.world.set(fx.list[i], fx.list[i + 1], fx.list[i + 2], B.AIR);
      return true;
    case 'stomp':
      game.particles?.burst(fx.x, fx.y + 0.2, fx.z, [150, 120, 80], 40, { spread: 2.2, speed: 4, gravity: 10, size: 0.18 });
      if (game.near(fx, 30)) play('boom', { vol: 0.6 });
      return true;
    case 'burn':
      game.particles?.burst(fx.x, fx.y, fx.z, [255, 140 + Math.random() * 60, 40], 6, { spread: 0.35, speed: 1.4, gravity: -3, size: 0.12, glow: true });
      return true;
    default: return false;
  }
}
