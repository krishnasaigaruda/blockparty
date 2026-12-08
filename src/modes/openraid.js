// RAID (mode id 'openraid'): a huge open world, 12000 x 12000 blocks inside
// a border, built on the endless chunked world Survival World uses (columns
// stream in around players; nothing is allocated up front). Every biome,
// mountains, oceans, ponds, and rivers carved on top of the survival terrain.
// There is no lobby and no countdown: you drop straight in at a random safe
// spot and can join at any time. Death is not the end; you respawn somewhere
// random after a few seconds with a basic kit.
//
// Chests are rare (only the odd one in ruins and villages). Loot comes from
// supply drops: every minute or so a crate falls out of the sky near a
// player, under a parachute with a light beam over it, and everyone near is
// told where. Drops hold guns, armour, food and healing. Guns and PvP are on.
// Bots wander, race for drops, loot them, use what they find and fight.
import * as THREE from 'three';
import { ICON } from '../ui/icons.js';
import { B, BLOCKS } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';
import { GUNS } from '../engine/game/guns.js';
import { esc } from '../game/hud.js';
import { TPS } from '../game/runtime.js';
import { createChunkTerrain } from './survival/chunkgen.js';
import RAID from './raid.js';
import { recipeList } from './survival/common.js';
import { botVehicleGoal } from '../game/vehicles.js';
// Big games share the host's work with helpers: relays and bots (game/helpers.js).
import { installHelpers } from '../game/helpers.js';
// The Ember Depths and the Far Isles, like Survival World (portals, strongholds, the dragon).
import { atmosphereFor, dimAction, dimBoss, dimDamage, dimDeath, dimFx, dimInteract, dimInteractHint, dimTick, dimUse, disposeDimensions, inOverworld, installDimensions, portalBroken } from './survival/dimensions.js';

const ORIGIN = 16384;           // world centre (ChunkedWorld coordinates stay positive)
const HALF = 6000;              // border: ORIGIN +- HALF on both axes (12000 x 12000)
const SEA = 30;
const SY = 96;
const RESPAWN_T = 5 * TPS;
const SAFE_T = 5 * TPS;         // spawn protection (ends early if you attack)
const DROP_FALL = 8 * TPS;      // a crate takes this long to come down
const DROP_LIFE = 6 * 60 * TPS; // unopened crates vanish after this
const MAX_DROPS = 6;
const BOT_LEASH = 420;          // bots further than this from every player move back near one
const GUN_SCALE = 0.75;

const rnd = Math.random;
const pickR = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const between = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const smooth = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const fmt = (ticks) => { const s = Math.max(0, Math.ceil(ticks / TPS)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const DIRS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const dir8 = (dx, dz) => DIRS[((Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) % 8) + 8) % 8];
const inside = (x, z, m = 0) => Math.abs(x - ORIGIN) < HALF - m && Math.abs(z - ORIGIN) < HALF - m;

const players = (g) => [...g.actors.values()].filter((a) => a.kind !== 'mob');
const humans = (g) => players(g).filter((a) => a.human && !a.spectator);
const has = (id) => !!getItem(id);

// ------------------------------------------------------------ terrain

// Survival World's endless terrain, exactly (biomes, mountains, ravines,
// rivers), plus the world border.
function makeTerrain(world, seed) {
  const t = createChunkTerrain(world, seed, { sea: SEA, biomeScale: 0.33 });   // biomes ~3x wider than Survival's
  const baseFill = t.fill;
  t.fill = (data, cx, cz) => {
    baseFill(data, cx, cz);
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const x = cx * 16 + lx, z = cz * 16 + lz;
      // The border: an invisible wall from the bedrock to the sky.
      const bx = Math.abs(x - ORIGIN), bz = Math.abs(z - ORIGIN);
      if ((bx === HALF && bz <= HALF) || (bz === HALF && bx <= HALF)) {
        for (let y = 1; y < SY; y++) { const i = (y << 8) | (lz << 4) | lx; if (!BLOCKS[data[i]]?.solid) data[i] = B.BARRIER; }
        continue;
      }
    }
  };
  // Same land as Survival World (no extra carving); rivers are Survival's own.
  t.river = () => false;
  return t;
}

// A dry, grassy spot near (x, z), inside the border.
function safeSpot(g, x, z) {
  const t = g.map.terrain;
  for (let i = 0; i < 8; i++) {
    const cx = Math.max(ORIGIN - HALF + 80, Math.min(ORIGIN + HALF - 80, Math.floor(x))), cz = Math.max(ORIGIN - HALF + 80, Math.min(ORIGIN + HALF - 80, Math.floor(z)));
    const s = t.findSpawn(cx, cz);
    const sx = Math.floor(s.x), sz = Math.floor(s.z);
    if (inside(s.x, s.z, 40) && !t.river(sx, sz)) {
      const y = g.world.surface(sx, sz);
      const below = BLOCKS[g.world.get(sx, y - 1, sz)];
      if (y > SEA && !below?.liquid && g.world.get(sx, y, sz) === B.AIR && g.world.get(sx, y + 1, sz) === B.AIR) return { x: sx + 0.5, y: y + 0.1, z: sz + 0.5, yaw: rnd() * Math.PI * 2 };
    }
    x += (rnd() - 0.5) * 300; z += (rnd() - 0.5) * 300;
  }
  const sp = g.map.spawns[0];
  return { x: sp.x, y: sp.y + 0.1, z: sp.z, yaw: rnd() * Math.PI * 2 };
}

// Anywhere in the world, or (often) within reach of someone already playing.
function randomSpawn(g, a, nearChance = 0.6) {
  const others = players(g).filter((o) => o !== a && o.alive && !o.spectator && (o.human || !a.human));
  const hs = others.filter((o) => o.human);
  const pool = a.kind === 'bot' && hs.length ? hs : others;
  if (pool.length && (a.kind === 'bot' || chance(nearChance))) {
    const o = pickR(pool), ang = rnd() * Math.PI * 2, d = a.kind === 'bot' ? 70 + rnd() * 180 : 120 + rnd() * 220;
    return safeSpot(g, o.body.pos.x + Math.cos(ang) * d, o.body.pos.z + Math.sin(ang) * d);
  }
  return safeSpot(g, ORIGIN + (rnd() * 2 - 1) * (HALF - 300), ORIGIN + (rnd() * 2 - 1) * (HALF - 300));
}

// ------------------------------------------------------------ loot

const PIECES = ['helmet', 'chestplate', 'leggings', 'boots'];
const GUN_POOL = GUNS.filter((x) => !x.special && has(x.id));
const RARITY_W = { common: 46, rare: 30, epic: 16, legendary: 7, mythic: 2 };

function rollGun(slot = null) {
  const list = GUN_POOL.filter((x) => !slot || x.slot === slot);
  let n = rnd() * list.reduce((s, x) => s + (RARITY_W[x.rarity] ?? 5), 0);
  for (const x of list) if ((n -= RARITY_W[x.rarity] ?? 5) <= 0) return x.id;
  return list[0]?.id;
}

function dropLoot() {
  const out = [];
  const add = (id, n = 1) => { if (id && has(id)) out.push({ id, count: n }); };
  add(rollGun('primary') ?? rollGun());
  if (chance(0.45)) add(rollGun('secondary'));
  add('ammo', between(1, 3));   // spare ammo for those guns
  const mat = () => { const k = rnd(); return k < 0.15 ? 'diamond' : k < 0.6 ? 'iron' : 'chain'; };
  const pcs = [...PIECES].sort(() => rnd() - 0.5).slice(0, between(1, 3));
  for (const p of pcs) add(`${mat()}_${p}`);
  add(pickR(['steak', 'bread', 'apple', 'steak']), between(3, 6));
  if (chance(0.6)) add('golden_apple', between(1, 2));
  if (chance(0.4)) add(pickR(['heal_potion', 'regen_potion']));
  if (chance(0.25)) add(pickR(['iron_sword', 'iron_axe', 'diamond_sword']));
  if (chance(0.15)) add(pickR(['speed_potion', 'jump_potion']));
  if (chance(0.05)) add('totem_second_wind');   // rare: cheats one death
  if (chance(0.06)) add(pickR(['veh_car', 'veh_offroader', 'veh_motorbike', 'veh_supercar', 'veh_pickup', 'veh_heli']));   // rare: a vehicle key (game/vehicles.js)
  return out;
}

function chestLoot() {
  const out = [];
  const add = (id, n = 1) => { if (has(id)) out.push({ id, count: n }); };
  add(pickR(['bread', 'apple', 'steak']), between(2, 4));
  if (chance(0.6)) add(pickR(['stone_sword', 'iron_sword', 'stone_axe']));
  if (chance(0.5)) add(`${chance(0.7) ? 'leather' : 'chain'}_${pickR(PIECES)}`);
  if (chance(0.25)) add(rollGun('secondary'));
  if (chance(0.35)) add('ammo', between(1, 2));
  if (chance(0.15)) add('golden_apple');
  return out;
}

function scatter(items) {
  const slots = new Array(27).fill(null);
  for (const it of items) { let i = Math.floor(rnd() * 27), n = 0; while (slots[i] && n++ < 30) i = (i + 7) % 27; if (!slots[i]) slots[i] = it; }
  return slots;
}

const defenseOf = (s) => getItem(s?.id)?.defense ?? 0;
function autoArmor(g, a) {
  const inv = a.inv;
  if (!inv) return;
  let changed = false;
  for (let i = 0; i < 36; i++) {
    const it = getItem(inv.slots[i]?.id);
    if (!it || it.kind !== 'armor' || it.defense <= defenseOf(inv.armor[it.slot])) continue;
    const old = inv.armor[it.slot];
    inv.armor[it.slot] = { id: it.id, count: 1 };
    inv.slots[i] = old;
    changed = true;
  }
  if (changed) { inv.touch(); g.sendInv(a); }
}
function power(a) {
  const inv = a.inv;
  if (!inv) return a.hp;
  let melee = 1, gun = 0;
  for (const s of inv.slots) {
    const it = getItem(s?.id);
    if (!it) continue;
    if (it.kind === 'sword') melee = Math.max(melee, it.damage);
    else if (it.kind === 'axe') melee = Math.max(melee, 3 + it.tier);
    else if (it.kind === 'gun') gun = Math.max(gun, Math.min(10, it.damage * (it.pellets ?? 1) * 4 / Math.max(2, it.cooldown) * GUN_SCALE * 2));
  }
  let armor = 0;
  for (const s of inv.armor) armor += defenseOf(s);
  return Math.max(melee, gun) * 1.6 + armor * 0.7 + a.hp * 0.45;
}

// ------------------------------------------------------------ helpers (game/helpers.js)

// What a helper's bots need to know about the game: the supply drops.
function helperShare(g) {
  return { drops: (g.data?.drops ?? []).filter((d) => !d.done).map((d) => ({ id: d.id, x: d.x, y: d.y, z: d.z, key: d.key, landed: d.landed, done: false })) };
}

// A helper's bot reached a chest and wants to loot it: the host takes a few
// wanted items for it, like a bot here would (modes/raid.js botChest).
function helperLoot(g, a, key) {
  const [x, y, z] = key.split(',').map(Number);
  if (![x, y, z].every(Number.isFinite)) return;
  if (Math.hypot(x + 0.5 - a.body.pos.x, z + 0.5 - a.body.pos.z) > 3.5 || Math.abs(y - a.body.pos.y) > 3) return;
  if (!BLOCKS[g.world.get(x, y, z)]?.chest) return;
  const slots = g.chestSlots(key);
  const want = (st) => {
    const it = getItem(st.id);
    if (!it) return -1;
    if (it.kind === 'block') return a.inv.count(st.id) >= 32 ? -1 : 1;
    if (it.kind === 'food') return a.inv.count(st.id) >= 8 ? -1 : 3;
    if (it.kind === 'armor') return a.inv.armor[it.slot] ? 1 : 5;
    return ['sword', 'gun', 'bow', 'axe'].includes(it.kind) ? 4 : 2;
  };
  let took = 0;
  for (let n = 2 + Math.floor(rnd() * 3); n > 0; n--) {
    let pick = -1, bestW = 0;
    for (let i = 0; i < slots.length; i++) { const st = slots[i]; if (!st) continue; const w = want(st) + rnd(); if (w > bestW) { bestW = w; pick = i; } }
    if (pick < 0) break;
    const st = slots[pick];
    const left = a.inv.add(st.id, st.count ?? 1);
    slots[pick] = left > 0 ? { ...st, count: left } : null;
    took++;
  }
  if (!took) return;
  g.chests.set(key, slots);
  autoArmor(g, a);
  g.fxAll({ k: 'sound', name: 'pop', at: { x, y, z }, r: 12 });
}

// ------------------------------------------------------------ drop visuals (every machine)

function fxState(g) {
  if (g.orFx) return g.orFx;
  const st = g.orFx = { drops: new Map(), t: 0 };
  g.frameHooks.push((dt) => frameFx(g, dt));
  return st;
}

function disposeMesh(g, m) { if (!m) return; g.fx?.remove(m); m.traverse?.((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }

function crateMesh() {
  const grp = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x8a5a2b }));
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.22, 1.04), new THREE.MeshLambertMaterial({ color: 0xffc23a }));
  box.position.y = 0.5; band.position.y = 0.5;
  grp.add(box, band);
  const chute = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xff5a4a, side: THREE.DoubleSide }));
  chute.position.y = 4.2;
  grp.add(chute);
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.4, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.set(sx * 0.9, 2.6, sz * 0.9);
    line.rotation.set(sz * 0.32, 0, -sx * 0.32);
    grp.add(line);
  }
  return grp;
}

function beamMesh() {
  return new THREE.Mesh(new THREE.BoxGeometry(0.8, 90, 0.8), new THREE.MeshBasicMaterial({ color: 0x5affd8, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
}

function showDrop(g, fx) {
  if (!g.fx) return;
  const st = fxState(g);
  hideDrop(g, fx.id);
  const v = { x: fx.x, y: fx.y, z: fx.z, end: performance.now() + (fx.left ?? 0) * 1000 / TPS, dur: Math.max(1, fx.left ?? 0) * 1000 / TPS, crate: null, beam: beamMesh() };
  v.beam.position.set(fx.x + 0.5, fx.y + 45, fx.z + 0.5);
  g.fx.add(v.beam);
  if ((fx.left ?? 0) > 0) { v.crate = crateMesh(); v.crate.position.set(fx.x + 0.5, fx.y + 70, fx.z + 0.5); g.fx.add(v.crate); }
  st.drops.set(fx.id, v);
}

function hideDrop(g, id) {
  const st = g.orFx;
  const v = st?.drops.get(id);
  if (!v) return;
  disposeMesh(g, v.crate); disposeMesh(g, v.beam);
  st.drops.delete(id);
}

function frameFx(g, dt) {
  const st = g.orFx;
  if (!st || g.disposed) return;
  st.t += dt;
  const now = performance.now();
  for (const v of st.drops.values()) {
    v.beam.material.opacity = 0.32 + Math.sin(st.t * 4) * 0.12;
    if (!v.crate) continue;
    const k = Math.max(0, Math.min(1, 1 - (v.end - now) / v.dur));
    v.crate.position.y = v.y + 70 * (1 - k);
    v.crate.rotation.y += dt * 0.6;
    if (k >= 1) { disposeMesh(g, v.crate); v.crate = null; }
  }
}

// ------------------------------------------------------------ the mode

export default {
  id: 'openraid',
  stations: true,   // furnaces, crafting tables and looms work here (survival/common.js)
  name: 'Raid',
  world: { size: [256, SY, 256], infinite: true, sky: 'day', fog: [60, 148] },
  players: 140,         // slots incl. bots (about 100 bots in the world)
  // Real players. One host alone starts to lag at ~25-30: it uploads a ~10 KB
  // snapshot ten times a second to every player (measured ~110 KB/s per
  // player with ~105 actors) and thinks for every bot. Past 20 players the
  // helpers switch on (game/helpers.js): in tests a relayed player cost the
  // host ~4 KB/s instead of ~110, a helper ~125 KB/s, and handing 2/3 of the
  // awake bots to helpers cut the host's tick from ~15 ms to ~9 ms. At 40
  // players that is 6 helpers relaying the other 33: about 6 x 150 + 33 x 5
  // = ~1.1 MB/s of host upload, well under the ~3 MB/s a lone host already
  // sends at 27 players. We stop at 40 and not higher because each helper
  // then uploads ~0.9 MB/s to its group of 6 (a normal home connection's
  // comfortable limit), only 6 helpers are picked, and the host still sends
  // every player its own HUD and takes everyone's moves, which the tests
  // (6 browsers) could not push to 40+.
  maxHumans: 40,
  bots: 100,
  minPlayers: 1,
  lobbyTime: 1,
  refillBots: true,
  music: 'explore',
  rules: { build: true, breakAll: true, breakPlaced: true, pvp: true, fall: true, hunger: true, regen: true, respawn: RESPAWN_T, dropOnDeath: true, armorSlots: true, hpBar: false, lateJoin: true, voidY: -20, killBadge: true, showNames: true },

  generate(world, rand, { seed, game }) {
    const terrain = makeTerrain(world, seed);
    // Each column from its dimension's generator: the Overworld (this map,
    // with strongholds), the Ember Depths and the Far Isles.
    installDimensions(game, world, terrain, seed);
    // A first landing spot somewhere in the world (the same on every machine).
    const sx = Math.floor(ORIGIN + (rand() * 2 - 1) * 3000), sz = Math.floor(ORIGIN + (rand() * 2 - 1) * 3000);
    let spawn = terrain.findSpawn(sx, sz);
    for (let i = 0; i < 6 && terrain.river(Math.floor(spawn.x), Math.floor(spawn.z)); i++) spawn = terrain.findSpawn(sx + (i + 1) * 97, sz - (i + 1) * 61);
    terrain.spawn = spawn;
    const scx = Math.floor(spawn.x) >> 4, scz = Math.floor(spawn.z) >> 4;
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) world.column(scx + dx, scz + dz);
    if (game && typeof document !== 'undefined') { fxState(game); installHelpers(game, { share: helperShare, loot: helperLoot }); }
    return { name: 'The Open Lands', spawns: [spawn], lobby: spawn, voidY: -20, buildLimit: SY - 2, terrain, loot: terrain.loot, chestInfo: {} };
  },

  setup(g) {
    g.data = { drops: [], nextDrop: 25 * TPS, dropN: 0, rr: 0, churn: 40 * TPS };
    const d = g.data;
    g.setTime?.(0.32);
    const sp = g.map.spawns[0];
    for (const a of players(g)) {
      a.maxHp = 20; a.hp = 20; a.food = 20; a.alive = true; a.spectator = false; a.team = -1;
      this.kit(g, a);
      let p;
      if (a === g.me) p = { x: sp.x, y: sp.y + 0.1, z: sp.z, yaw: rnd() * 6.28 };
      else if (a.kind === 'bot' && (d.nearBots = (d.nearBots ?? 0) + 1) > 15) {
        // Most bots start somewhere out in the world, asleep until a player comes near
        // (their ground is found when they wake, so nothing is generated for them now).
        p = { x: ORIGIN + (rnd() * 2 - 1) * (HALF - 300), y: 200, z: ORIGIN + (rnd() * 2 - 1) * (HALF - 300), yaw: rnd() * 6.28 };
        a.data.unplaced = true;
      } else p = randomSpawn(g, a);
      g.teleport(a, p.x, p.y, p.z, p.yaw);
      a.data.orSafe = g.tickN + SAFE_T;
      g.syncMe?.(a);
    }
    g.veh?.enableScatter();   // cars, trucks, helicopters and planes parked around the world (game/vehicles.js)
    g.title(null, 'RAID', 'A huge open world · find supply drops, grab guns, survive', 4, '#5affd8');
    g.action(null, 'Supply crates fall from the sky near players. Follow the green beams', 6);
  },

  // Extra markers on the M map: supply drops.
  mapMarkers(g) { return (g.data?.drops ?? []).filter((d) => !d.done).map((d) => ({ x: d.x, z: d.z, color: '#5affb0', label: 'Drop' })); },

  // Bots far from every real player sleep (runtime skips their brain and physics).
  botAsleep(g, a) {
    if ((g.tickN + (a.brain?.slot ?? 0)) % 20 === 0 || a.data.asleep === undefined) {
      const p = a.body.pos;
      const near = humans(g).some((h) => Math.hypot(h.body.pos.x - p.x, h.body.pos.z - p.z) < 150);
      if (near && a.data.unplaced) {
        // Waking for the first time: put it on the ground where it is.
        const s = safeSpot(g, p.x, p.z);
        g.teleport(a, s.x, s.y, s.z, a.yaw);
        a.data.unplaced = false;
      }
      a.data.asleep = !near;
    }
    return a.data.asleep;
  },

  kit(g, a) {
    g.clearInventory(a);
    g.give(a, 'stone_sword', 1);
    g.give(a, 'bread', 4);
    g.sendInv?.(a);
  },

  tick(g) {
    const d = g.data;
    if (!d) return;
    const w = g.world;
    // Keep the land around every player generated (each machine's renderer
    // streams its own view); bots get a small patch around themselves.
    const hs = humans(g);
    w.stream(hs.map((a) => a.body.pos), w.viewRadius + 1, g.role === 'host' ? 3 : 2, 'players');
    const bots = players(g).filter((a) => a.kind === 'bot' && a.alive);
    const awake = bots.filter((a) => !a.data.asleep);
    if (awake.length) w.stream(awake.map((a) => a.body.pos), 3, 1.5, 'bots');
    // Bots come and go like real players: now and then one leaves and a new one joins somewhere.
    if (--d.churn <= 0) {
      d.churn = (25 + rnd() * 35) * TPS;
      const sleepers = bots.filter((b) => b.data.asleep);
      if (sleepers.length) { const b = pickR(sleepers); g.removeActor(b); g.systemChat(`<b>${b.name}</b> left the game`); }
      const nb = g.spawnBot();
      nb.team = -1; nb.maxHp = 20; nb.hp = 20; nb.food = 20; this.kit(g, nb);
      g.teleport(nb, ORIGIN + (rnd() * 2 - 1) * (HALF - 300), 200, ORIGIN + (rnd() * 2 - 1) * (HALF - 300), rnd() * 6.28);
      nb.data.unplaced = true;
      g.systemChat(`<b>${nb.name}</b> joined the game`);
    }
    // The border.
    if (g.tickN % 10 === 0) for (const a of players(g)) {
      if (!a.alive || !inOverworld(a) || inside(a.body.pos.x, a.body.pos.z, 2)) continue;   // the border is only in the Overworld
      const x = Math.max(ORIGIN - HALF + 4, Math.min(ORIGIN + HALF - 4, a.body.pos.x)), z = Math.max(ORIGIN - HALF + 4, Math.min(ORIGIN + HALF - 4, a.body.pos.z));
      g.teleport(a, x, w.surface(Math.floor(x), Math.floor(z)) + 0.1, z);
      if (a.human) g.action(a, '<b>The edge of the world</b> · turn back', 2);
    }
    dimTick(g);
    this.dropTick(g);
    // Bots that wandered far from every player come back near one.
    if (g.tickN % (3 * TPS) === 0 && hs.length && awake.length < 18) for (const b of bots) {
      // One at a time: finding a spot can generate a few columns.
      const near = hs.some((h) => Math.hypot(h.body.pos.x - b.body.pos.x, h.body.pos.z - b.body.pos.z) < BOT_LEASH);
      if (near || (b.lastHurtAt && g.tickN - b.lastHurtAt < 10 * TPS)) continue;
      const p = randomSpawn(g, b);
      g.teleport(b, p.x, p.y, p.z, p.yaw);
      b.data.or = null; b.data.unplaced = false; b.data.asleep = false;
      break;
    }
  },

  // ---------------------------------------------------------------- supply drops (host)

  dropTick(g) {
    const d = g.data;
    if (--d.nextDrop <= 0 && d.drops.filter((x) => !x.done).length < MAX_DROPS) {
      d.nextDrop = (55 + Math.floor(rnd() * 35)) * TPS;
      this.spawnDrop(g);
    }
    for (const dr of d.drops) {
      if (!dr.landed && g.tickN >= dr.landAt) this.landDrop(g, dr);
      if (dr.landed && !dr.done) {
        if (g.tickN % 12 === 0) g.fxAll({ k: 'burst', x: dr.x + 0.5, y: dr.y + 1.2, z: dr.z + 0.5, rgb: [90, 255, 216], n: 4, o: { spread: 0.4, speed: 2 } });
        const slots = g.chests.get(dr.key);
        if (slots && slots.every((s) => !s)) { dr.done = true; dr.goneAt = g.tickN + 20 * TPS; g.fxAll({ k: 'or_gone', id: dr.id }); }
      }
      if (!dr.done && g.tickN - dr.born > DROP_LIFE) { dr.done = true; dr.goneAt = g.tickN; g.fxAll({ k: 'or_gone', id: dr.id }); }
      if (dr.done && dr.goneAt != null && g.tickN >= dr.goneAt) {
        if (dr.landed && g.world.get(dr.x, dr.y, dr.z) === B.CHEST) { g.world.set(dr.x, dr.y, dr.z, B.AIR); g.broadcastBlock(dr.x, dr.y, dr.z); }
        g.chests.delete(dr.key);
        delete g.map.chestInfo[dr.key];
        dr.goneAt = null; dr.removed = true;
      }
    }
    d.drops = d.drops.filter((x) => !x.removed);
  },

  spawnDrop(g, near = null) {
    const d = g.data;
    let pool = humans(g).filter((a) => a.alive);
    if (!pool.length) pool = players(g).filter((a) => a.alive);
    if (!pool.length && !near) return null;
    const target = near ?? pool[d.rr++ % pool.length];
    const w = g.world;
    for (let i = 0; i < 30; i++) {
      const ang = rnd() * Math.PI * 2, r = 25 + rnd() * 55;
      const x = Math.floor(target.body.pos.x + Math.cos(ang) * r), z = Math.floor(target.body.pos.z + Math.sin(ang) * r);
      if (!inside(x, z, 10)) continue;
      const y = w.surface(x, z);
      const below = BLOCKS[w.get(x, y - 1, z)];
      if (y <= SEA || below?.liquid || below?.render === 'cutout' || below?.render === 'shape' || w.get(x, y, z) !== B.AIR || w.get(x, y + 1, z) !== B.AIR) continue;
      const dr = { id: ++d.dropN, x, y, z, key: `${x},${y},${z}`, born: g.tickN, landAt: g.tickN + DROP_FALL, landed: false, done: false };
      d.drops.push(dr);
      g.fxAll({ k: 'or_drop', id: dr.id, x, y, z, left: DROP_FALL });
      g.systemChat(`A supply drop is falling near <b>${esc(target.name)}</b>`);
      for (const a of humans(g)) {
        const dx = x - a.body.pos.x, dz = z - a.body.pos.z, dist = Math.hypot(dx, dz);
        if (dist < 400) g.action(a, `<b style="color:#5affd8">SUPPLY DROP</b> falling ${Math.round(dist)}m to the ${dir8(dx, dz)} · follow the green beam`, 5);
      }
      g.sound('levelup');
      return dr;
    }
    return null;
  },

  landDrop(g, dr) {
    const w = g.world;
    // Something might have moved in; settle on whatever is there now.
    let y = dr.y;
    while (y < SY - 2 && w.get(dr.x, y, dr.z) !== B.AIR) y++;
    if (y !== dr.y) { dr.y = y; dr.key = `${dr.x},${y},${dr.z}`; }
    w.set(dr.x, dr.y, dr.z, B.CHEST);
    g.broadcastBlock(dr.x, dr.y, dr.z);
    g.map.chestInfo[dr.key] = 'drop';
    g.chests.delete(dr.key);
    dr.landed = true;
    g.fxAll({ k: 'boom', x: dr.x + 0.5, y: dr.y + 0.5, z: dr.z + 0.5 });
    g.fxAll({ k: 'or_drop', id: dr.id, x: dr.x, y: dr.y, z: dr.z, left: 0 });
  },

  fillChest(g, key) {
    if (g.map.chestInfo?.[key] === 'drop') return scatter(dropLoot());
    return g.map.loot?.has(key) ? scatter(chestLoot()) : new Array(27).fill(null);
  },

  onFx(g, fx) {
    if (dimFx(g, fx)) return true;
    if (fx.k === 'blocks') { if (g.role === 'client') for (let i = 0; i < fx.list.length; i += 4) g.world.set(fx.list[i], fx.list[i + 1], fx.list[i + 2], fx.list[i + 3], true); return true; }
    if (fx.k === 'or_drop') { showDrop(g, fx); return true; }
    if (fx.k === 'or_gone') { hideDrop(g, fx.id); return true; }
    return false;
  },

  // ---------------------------------------------------------------- players

  // Helpers (game/helpers.js): their messages, and a player leaving.
  onHostMessage(g, a, m, link) { return g.hx?.hostMsg(link, a, m) ?? false; },
  onClientMessage(g, m) { return g.hx?.clientMsg(m) ?? false; },
  onLeave(g, a) { g.hx?.leave(a); },

  isEnemy(g, a, b) { return a !== b && b.alive && !b.spectator && a.kind !== 'mob' && b.kind !== 'mob'; },

  onHit(g, a, t, dmg, o = {}) {
    if ((t.data.orSafe ?? 0) > g.tickN) return false;
    a.data.orSafe = 0;
    const k = a.kind === 'bot' && t.kind === 'bot' ? 0.8 : 1;
    // Melee never takes more than a fifth of a full health bar per hit (crits
    // included): at least 5 sword hits to bring someone down.
    if (o.melee) return Math.min(dmg * k, (t.maxHp ?? 20) / 5);
    return (o.gun ? dmg * GUN_SCALE : dmg) * k;
  },

  // ---------------------------------------------------------------- dimensions
  atmosphereAt(g) { return atmosphereFor(g); },
  onUse(g, a, it) { return dimUse(g, a, it) || undefined; },
  onInteract(g, me, t) { return dimInteract(g, me, t); },
  interactHint(g, me, t) { return dimInteractHint(g, me, t) ?? undefined; },
  onAction(g, a, m) { return dimAction(g, a, m); },
  onDamage(g, t, dmg, cause, by) { return dimDamage(g, t, dmg, cause, by); },
  onBreak(g, a, x, y, z, id) { if (id === B.OBSIDIAN || id === B.RIFT_PORTAL) portalBroken(g, x, y, z); },

  onDeath(g, t, by) {
    if (t.mob) { dimDeath(g, t); return {}; }
    if (by && by !== t) {
      by.score = (by.score ?? 0) + 10;
      if (by.human) g.action(by, `<b style="color:#5affd8">${esc(t.name)}</b> eliminated`, 2.5);
    }
    if (t.human) g.title(t, 'YOU DIED', `${by && by !== t ? `By ${esc(by.name)} · ` : ''}respawning somewhere new`, 3, '#ff6b5a');
    t.data.or = null;
    t.data.diedAt = { x: t.body.pos.x, z: t.body.pos.z };
    return { respawn: RESPAWN_T };
  },

  // Back somewhere 60-180 blocks from where you died (not across the world).
  spawnPoint(g, a) {
    const dd = a.data.diedAt;
    if (dd) { a.data.diedAt = null; const ang = rnd() * Math.PI * 2, r = 60 + rnd() * 120; return safeSpot(g, dd.x + Math.cos(ang) * r, dd.z + Math.sin(ang) * r); }
    return randomSpawn(g, a, 0.5);
  },
  joinSpawn(g, a) { return randomSpawn(g, a, 0.6); },

  onRespawn(g, a) {
    this.kit(g, a);
    a.data.orSafe = g.tickN + SAFE_T;
  },

  onJoin(g, a) {
    a.maxHp = 20; a.hp = 20; a.food = 20; a.team = -1; a.alive = true; a.spectator = false;
    this.kit(g, a);
    a.data.orSafe = g.tickN + SAFE_T;
    if (a.kind === 'bot') { const p = randomSpawn(g, a); g.teleport(a, p.x, p.y, p.z, p.yaw); }
    // Show the drops that are already out there.
    for (const dr of g.data?.drops ?? []) if (!dr.done) g.fxAll({ k: 'or_drop', id: dr.id, x: dr.x, y: dr.y, z: dr.z, left: Math.max(0, dr.landAt - g.tickN) });
    if (a.human) g.tell(a, 'Welcome to <b>Raid</b>: supply drops fall near players. Guns and PvP are on');
  },

  dispose(g) {
    try { disposeDimensions(g); } catch (e) { /* not installed */ }
    const st = g.orFx;
    if (!st) return;
    for (const id of [...st.drops.keys()]) hideDrop(g, id);
    g.orFx = null;
  },

  // ---------------------------------------------------------------- HUD

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const p = a.body.pos;
    const nearby = players(g).filter((o) => o !== a && o.alive && !o.spectator && Math.hypot(o.body.pos.x - p.x, o.body.pos.z - p.z) < 150).length;
    const active = d.drops.filter((x) => !x.done);
    let closest = null, cd = Infinity;
    for (const dr of active) { const dd = Math.hypot(dr.x - p.x, dr.z - p.z); if (dd < cd) { cd = dd; closest = dr; } }
    const objective = `<div class="obj-pill">${ICON.timer} Next drop <b>${fmt(d.nextDrop)}</b> · Nearby <b>${nearby}</b>${closest ? ` · Drop <b>${Math.round(cd)}m ${dir8(closest.x - p.x, closest.z - p.z)}</b>` : ''}</div>`;
    // Radar: 200 blocks around you, north up; drops and the border.
    const R = 200, sc = 70 / R;
    const dots = active.map((dr) => {
      const dx = (dr.x - p.x) * sc, dz = (dr.z - p.z) * sc, l = Math.hypot(dx, dz), k = l > 66 ? 66 / l : 1;
      return `<rect x="${(75 + dx * k - 4).toFixed(1)}" y="${(75 + dz * k - 4).toFixed(1)}" width="8" height="8" fill="${dr.landed ? '#5affd8' : '#ffd23f'}" stroke="#0c0826" stroke-width="1.5" transform="rotate(45 ${(75 + dx * k).toFixed(1)} ${(75 + dz * k).toFixed(1)})"/>`;
    }).join('');
    let edge = '';
    for (const [ex, ez, horiz] of [[ORIGIN - HALF, null, false], [ORIGIN + HALF, null, false], [null, ORIGIN - HALF, true], [null, ORIGIN + HALF, true]]) {
      if (horiz) { const y = 75 + (ez - p.z) * sc; if (y > 0 && y < 150) edge += `<line x1="0" x2="150" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ff6b8a" stroke-width="2.5"/>`; }
      else { const x = 75 + (ex - p.x) * sc; if (x > 0 && x < 150) edge += `<line y1="0" y2="150" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" stroke="#ff6b8a" stroke-width="2.5"/>`; }
    }
    const me = `<g transform="translate(75 75) rotate(${(-a.yaw * 180 / Math.PI).toFixed(0)})"><path d="M0 -7 L5 5 L0 2 L-5 5 Z" fill="#fff" stroke="#0c0826" stroke-width="1.6"/></g>`;
    const radar = `<div style="position:relative;width:150px;height:150px;margin:2px auto 6px;border:3px solid #0c0826;border-radius:50%;overflow:hidden;background:radial-gradient(#3d6b3a,#24442a);box-shadow:0 3px 0 #0c0826"><svg viewBox="0 0 150 150" style="position:absolute;inset:0;width:100%;height:100%"><circle cx="75" cy="75" r="35" fill="none" stroke="rgba(255,255,255,.25)"/>${edge}${dots}${me}</svg></div>`;
    const border = Math.round(HALF - Math.max(Math.abs(p.x - ORIGIN), Math.abs(p.z - ORIGIN)));
    return {
      boss: dimBoss(g, a),
      objective,
      board: {
        title: 'RAID',
        rows: [
          radar,
          `Nearby players <b>${nearby}</b>`,
          `Supply drops <b>${active.length}</b>`,
          `Kills <b>${a.kills ?? 0}</b> · Deaths <b>${a.deaths ?? 0}</b>`,
          `XZ <b>${Math.floor(p.x) - ORIGIN} ${Math.floor(p.z) - ORIGIN}</b>`,
          `Border <b>${border}m</b>`,
        ],
      },
    };
  },

  // ---------------------------------------------------------------- bots

  // Mining and crafting like Survival World (tools needed for stone and ores).
  get recipes() { return recipeList(window.bp?.game); },

  botThink(g, a, bot) {
    const d = g.data;
    if (!d) return { type: 'hold' };
    const m = a.data.or ??= { looted: new Set(), chest: null, chestSince: 0, open: 0, home: null, homeT: 0, eatT: 0, aggro: 0.75 + rnd() * 0.6 };
    const p = a.body.pos;
    if ((g.tickN + bot.slot) % 20 === 0) autoArmor(g, a);
    const enemy = bot.nearestEnemy(40);
    const ed = enemy ? Math.hypot(enemy.body.pos.x - p.x, enemy.body.pos.z - p.z) : Infinity;
    if (ed < 12 && g.veh?.seatOf(a) && g.veh.seatOf(enemy)?.v !== g.veh.seatOf(a).v) g.veh.exit(a);   // trouble close by: out of the car to fight or run
    const hpf = a.hp / a.maxHp;
    const hurtBy = a.lastHurtBy && g.tickN - a.lastHurtAt < 60 && a.lastHurtBy.alive ? a.lastHurtBy : null;
    if (a.eating >= 0 && (!enemy || ed > 7)) return { type: 'hold' };
    // Hurt: get away, then patch up.
    if (hpf < 0.4) {
      if (enemy && ed < 16) {
        if (ed < 2.6 && enemy.hp < a.hp) return { type: 'fight', target: enemy, noRetreat: true };
        return { type: 'flee', from: enemy };
      }
      if (RAID.botEat(a, bot, true)) return { type: 'hold' };
    }
    if ((a.food < 13 || (hpf < 0.7 && a.food < 18)) && (!enemy || ed > 16) && g.tickN > m.eatT) {
      m.eatT = g.tickN + 30;
      if (RAID.botEat(a, bot, false)) return { type: 'hold' };
    }
    // Fight when it makes sense.
    if (enemy && (enemy.data.orSafe ?? 0) <= g.tickN) {
      const mine = power(a) * m.aggro, theirs = power(enemy);
      const armed = a.inv.findIndex((s, it) => it && (it.kind === 'sword' || it.kind === 'axe' || it.kind === 'gun')) >= 0;
      if (hurtBy === enemy || ed < 3.5 || (armed && mine >= theirs * 0.95 && hpf > 0.5)) return { type: 'fight', target: enemy };
      if (ed < 12 && bot.visibleNow(enemy) && theirs > mine * 1.2) return { type: 'flee', from: enemy };
    }
    // Loot on the ground close by.
    if (!enemy && g.drops.size) {
      let best = null, bd = 14;
      for (const dr of g.drops.values()) { const dd = Math.hypot(dr.x - p.x, dr.z - p.z) + Math.abs(dr.y - p.y) * 2; if (dd < bd) { bd = dd; best = dr; } }
      if (best) return { type: 'goto', x: best.x, y: Math.floor(best.y), z: best.z, near: 0.6, sprint: true };
    }
    // Supply drops: race to falling ones, loot landed ones.
    let target = null, td = 230;
    for (const dr of d.drops) {
      if (dr.done || m.looted.has(dr.key)) continue;
      const dd = Math.hypot(dr.x - p.x, dr.z - p.z);
      if (dd < td) { td = dd; target = dr; }
    }
    if (target && m.chest?.key !== target.key) { m.chest = null; }
    // Far drop and a free car close by: drive there (game/vehicles.js).
    { const vg = botVehicleGoal(g, a, target && !enemy ? target : null); if (vg) return vg; }
    if (target) {
      if (!target.landed) return { type: 'goto', x: target.x + 0.5, y: target.y, z: target.z + 0.5, near: 3, sprint: true };
      if (m.chest?.key !== target.key) { m.chest = { x: target.x, y: target.y, z: target.z, key: target.key }; m.chestSince = g.tickN; }
    }
    // No drop to chase: look around for a chest close by (ruins, villages) every few seconds.
    if (!target && !m.chest && !enemy && (g.tickN + bot.slot) % (4 * TPS) === 0) {
      const w = g.world, bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
      let best = null, bd = Infinity;
      for (let dz = -18; dz <= 18; dz++) for (let dx = -18; dx <= 18; dx++) {
        if (!w.hasColumn?.((bx + dx) >> 4, (bz + dz) >> 4)) continue;
        for (let dy = -6; dy <= 6; dy++) {
          const id = w.get(bx + dx, by + dy, bz + dz);
          if (!BLOCKS[id]?.chest || id === B.ENDER_CHEST) continue;
          const key = `${bx + dx},${by + dy},${bz + dz}`;
          if (m.looted.has(key)) continue;
          const dd = Math.hypot(dx, dz) + Math.abs(dy) * 2;
          if (dd < bd) { bd = dd; best = { x: bx + dx, y: by + dy, z: bz + dz, key }; }
        }
      }
      if (best) { m.chest = best; m.chestSince = g.tickN; }
    }
    if (m.chest && g.tickN - m.chestSince > 45 * TPS) { m.looted.add(m.chest.key); m.chest = null; }
    if (m.chest) {
      const r = RAID.botChest(g, a, bot, m, m.chest);
      if (r) return r;
    }
    // Well armed: go looking for a fight.
    if (power(a) > 26 && (g.tickN + bot.slot) % 40 < 20) {
      const t = bot.nearestEnemy(120);
      if (t && (t.data.orSafe ?? 0) <= g.tickN) return { type: 'fight', target: t };
    }
    // Roam: pick a far point now and then.
    if (!m.home || g.tickN > m.homeT || Math.hypot(m.home.x - p.x, m.home.z - p.z) < 6) {
      const ang = rnd() * Math.PI * 2, r = 30 + rnd() * 70;
      let x = p.x + Math.cos(ang) * r, z = p.z + Math.sin(ang) * r;
      x = Math.max(ORIGIN - HALF + 20, Math.min(ORIGIN + HALF - 20, x)); z = Math.max(ORIGIN - HALF + 20, Math.min(ORIGIN + HALF - 20, z));
      m.home = { x, y: g.map.terrain.height(x, z) + 1, z };
      m.homeT = g.tickN + (30 + rnd() * 40) * TPS;
    }
    return { type: 'wander', center: m.home, radius: 10 };
  },
};
