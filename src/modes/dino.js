// DINO SURVIVAL: a jungle island with a smoking volcano. Days are for
// gathering, crafting and building a base around the camp; plant-eaters
// (trikes, stegos) graze and fight back when hit, compy packs nip at you,
// pteros swoop from the sky. Every night a wave of dinosaurs hunts the
// players down: raptor packs, compy swarms, pteros, angry trikes, and on
// boss nights a T-Rex (boss bar) that stomps the ground and smashes through
// wooden walls. Waves get bigger each night. Survive 10 nights to win.
// The team shares lives; you respawn at camp (or your bedroll). Co-op online,
// bots help out in Play with Bots.
import { B, BLOCKS } from '../engine/world/blocks.js';
import { esc } from '../game/hud.js';
import { disposeMobFx, findSpawnSpot, installMobFx, mobFx, mobGoal, mobHostile, primeTnt, sunDamage, tickMobs } from '../game/mobs.js';
import { BIOME, generateTerrain } from './survival/terrain.js';
import { SB } from './survival/items.js';
import { DINO_RECIPES } from './survival/crafting.js';
import { packData, unpackData } from '../game/migrate.js';   // host migration
import {
  bedSpawn, bi, clockText, disposeSurvival, installSurvival, isNightAt, ovenKind, recipeList, skyIcon,
  survivalAction, survivalBreak, survivalClientMessage, survivalDrop, survivalFx, survivalHit, survivalInteract, survivalHint, fillBottle, claimBlocks, onClaimPlaced, onClaimBroken, survivalPlace, tickClock, tickSurvival, useBow,
} from './survival/common.js';

const TPS = 20;
const DAY_TICKS = Math.round(3.5 * 60 * TPS);
const NIGHT_TICKS = Math.round(2.2 * 60 * TPS);
const NIGHTS = 10;
const WORLD = [224, 80, 224];
let active = null;

// Night n's hunters (before scaling for the number of players).
function waveFor(n) {
  return {
    raptor: 2 + Math.round(n * 1.2),
    compy: 3 + n,
    ptero: Math.floor(n / 2),
    trike: n >= 4 ? Math.floor((n - 1) / 3) : 0,
    trex: n === NIGHTS ? 2 : n >= 3 && n % 2 === 1 ? 1 : 0,
  };
}

const humans = (g) => [...g.actors.values()].filter((a) => a.human);
const team = (g) => [...g.actors.values()].filter((a) => !a.mob);
// Humans count fully, helper bots a bit less.
const teamSize = (g) => { let n = 0; for (const a of g.actors.values()) if (!a.mob && !a.spectator) n += a.human ? 1 : 0.6; return n; };
const farFromAll = (g, x, y, z, r) => { for (const a of g.actors.values()) if (!a.mob && a.alive && Math.hypot(a.body.pos.x - x, a.body.pos.y - y, a.body.pos.z - z) < r) return false; return true; };

// ------------------------------------------------------------ camp (generate, every machine)

function buildCamp(w, terrain, cx, cz) {
  const y0 = terrain.height(cx, cz);
  for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
    const x = cx + dx, z = cz + dz, d = Math.hypot(dx, dz);
    if (d > 6.4) continue;
    for (let y = y0 + 1; y <= y0 + 14; y++) { const id = w.get(x, y, z); if (id && id !== B.WATER) w.put(x, y, z, B.AIR); }
    for (let y = y0 - 3; y < y0; y++) if (!BLOCKS[w.get(x, y, z)].solid) w.put(x, y, z, B.LOAM);
    w.put(x, y0, z, d < 2.5 ? B.PATH : d < 5 ? (Math.abs(dx) === Math.abs(dz) ? B.PATH : B.TURF) : B.TURF);
  }
  const y = y0 + 1;
  w.put(cx, y, cz, SB.CAMPFIRE);
  w.put(cx + 2, y, cz + 3, B.CHEST_SMALL);
  w.put(cx - 2, y, cz + 3, B.CRAFTING);
  w.put(cx - 3, y, cz - 2, B.CRATE_SMALL);
  w.put(cx + 3, y, cz - 2, B.BARREL);
  for (const [dx, dz] of [[5, 5], [-5, 5], [5, -5], [-5, -5]]) { w.put(cx + dx, y, cz + dz, B.FENCE); w.put(cx + dx, y + 1, cz + dz, SB.TORCH); }
  return { x: cx + 0.5, y, z: cz + 0.5, chest: `${cx + 2},${y},${cz + 3}` };
}

function campLoot() {
  const s = new Array(27).fill(null);
  s[0] = { id: 'bread', count: 6 }; s[1] = { id: 'apple', count: 4 }; s[2] = { id: bi(SB.TORCH), count: 6 };
  s[3] = { id: 'stick', count: 6 }; s[4] = { id: 'wood_axe', count: 1 }; s[9] = { id: bi(B.PLANKS), count: 12 };
  s[10] = { id: 'arrow', count: 8 }; s[11] = { id: 'flint', count: 2 }; s[12] = { id: bi(SB.BEDROLL), count: 1 };
  return s;
}

function ruinLoot(r = Math.random) {
  const slots = new Array(27).fill(null);
  const put = (id, lo, hi) => { const n = lo + Math.floor(r() * (hi - lo + 1)); if (n > 0) slots[Math.floor(r() * 27)] = { id, count: n }; };
  put('bone', 2, 6); put('arrow', 4, 12); put('raw_iron', 1, 4); put('coal', 2, 6); put('flint', 1, 3); put('bread', 1, 3);
  if (r() < 0.5) put('bow', 1, 1);
  if (r() < 0.35) put('iron_sword', 1, 1);
  if (r() < 0.3) put('diamond', 1, 2);
  if (r() < 0.25) put('golden_apple', 1, 1);
  if (r() < 0.3) put('iron_chestplate', 1, 1);
  if (r() < 0.4) put('emerald', 1, 3);
  return slots;
}

// ------------------------------------------------------------ spawning (host)

const DRY = new Set([BIOME.JUNGLE, BIOME.BEACH]);
function landSpot(g, kind, cx, cy, cz, rmin, rmax, minFar = 26) {
  return findSpawnSpot(g, kind, cx, cy, cz, rmin, rmax, {
    tries: 8, loose: true,
    test: (x, y, z) => DRY.has(g.map.terrain.biome(x, z)) && farFromAll(g, x, y, z, minFar) && g.world.get(x, y, z) !== B.WATER,
  });
}

function spawnWild(g) {
  const count = {};
  for (const a of g.actors.values()) if (a.mob && a.alive && !a.data.wave) count[a.mob] = (count[a.mob] ?? 0) + 1;
  const ps = team(g).filter((a) => a.alive && !a.spectator);
  if (!ps.length) return;
  const p = ps[Math.floor(Math.random() * ps.length)].body.pos;
  const night = g.isNight();
  const add = (kind, n, rmin, rmax) => {
    const s = landSpot(g, kind, p.x, p.y, p.z, rmin, rmax, 30);
    if (!s) return;
    for (let i = 0; i < n; i++) g.spawnMob(kind, s.x + (Math.random() - 0.5) * 3, s.y + 0.2, s.z + (Math.random() - 0.5) * 3);
  };
  // Fewer, smaller groups (the island used to fill up with crowds of dinos).
  if ((count.trike ?? 0) + (count.stego ?? 0) < 4 && !night && Math.random() < 0.5) add(Math.random() < 0.5 ? 'trike' : 'stego', 1 + Math.floor(Math.random() * 2), 40, 75);
  if ((count.compy ?? 0) < 5 && Math.random() < 0.5) add('compy', 2 + Math.floor(Math.random() * 2), 34, 60);
  if ((count.raptor ?? 0) < 1 + Math.min(3, g.data.night) && Math.random() < 0.35) add('raptor', 1, 40, 70);
  if ((count.ptero ?? 0) < 2 && Math.random() < 0.3) add('ptero', 1, 30, 60);
}

function startWave(g, n) {
  const d = g.data;
  const k = 0.6 + 0.3 * Math.max(1, teamSize(g));
  const w = waveFor(n);
  const q = [];
  for (const kind of ['compy', 'raptor', 'ptero', 'trike']) for (let i = 0; i < Math.round(w[kind] * k); i++) q.push(kind);
  for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
  // The rex comes once the first hunters are in.
  for (let i = 0; i < w.trex; i++) q.splice(Math.min(q.length, 6 + i * 6), 0, 'trex');
  d.queue = q;
  d.waveTotal = q.length;
  d.waveLeft = q.length;
  const sub = w.trex ? (w.trex > 1 ? 'Two T-Rex are hunting tonight!' : 'A T-Rex is hunting tonight!') : `${q.length} hunters are coming for you`;
  g.title(null, `NIGHT ${n}`, sub, 4, w.trex ? '#ff6b5a' : '#ffcf4a');
  g.fxAll({ k: 'sound', name: 'roar' });
}

function releaseWave(g) {
  const d = g.data;
  if (!d.queue?.length) return;
  let alive = 0;
  for (const a of g.actors.values()) if (a.mob && a.alive && a.data.wave) alive++;
  if (alive >= 26) return;
  const targets = team(g).filter((a) => a.alive && !a.spectator);
  if (!targets.length) return;
  // Try the next few kinds in line; a kind with no room right now waits.
  let kind = null, s = null, t = null;
  for (let tries = 0; tries < 3 && !s; tries++) {
    kind = d.queue[0];
    t = targets[Math.floor(Math.random() * targets.length)].body.pos;
    s = kind === 'ptero' ? landSpot(g, 'compy', t.x, t.y, t.z, 30, 46) : landSpot(g, kind, t.x, t.y, t.z, 30, 50);
    // Nobody on solid land nearby (swimming, on the volcano): come at the camp.
    if (!s) { const c = g.map.camp; s = landSpot(g, kind === 'ptero' ? 'compy' : kind, c.x, c.y, c.z, 22, 46, 18); }
    if (!s && d.queue.length > 1) d.queue.push(d.queue.shift());
  }
  if (!s) return;
  const n = kind === 'raptor' ? Math.min(3, d.queue.filter((x) => x === 'raptor').length) : kind === 'compy' ? Math.min(4, d.queue.filter((x) => x === 'compy').length) : 1;
  for (let i = 0; i < n; i++) {
    const idx = d.queue.indexOf(kind);
    d.queue.splice(idx, 1);
    const m = g.spawnMob(kind, s.x + (Math.random() - 0.5) * 2.5, s.y + (kind === 'ptero' ? 8 : 0.2), s.z + (Math.random() - 0.5) * 2.5, { skill: d.night >= 6 ? 'hard' : 'normal' });
    m.data.wave = true;
    const hpK = kind === 'trex' ? 1 + 0.18 * (d.night - 3) + 0.35 * (Math.max(1, teamSize(g)) - 1) : 1 + 0.05 * d.night;
    m.maxHp = Math.round(m.maxHp * hpK);
    m.hp = m.maxHp;
    if (kind === 'trex') {
      g.fxAll({ k: 'music', name: 'boss' });
      g.title(null, 'T-REX!', 'The ground shakes...', 3, '#ff6b5a');
      g.fxAll({ k: 'sound', name: 'roar' });
    }
  }
}

// The rex smashes through soft blocks (wood, dirt, leaves) when it gets stuck.
function rexSmash(g, a, bot) {
  if (bot.stuck < 2 || (g.tickN + bot.slot) % 10 !== 0) return;
  const p = a.body.pos, w = g.world, list = [];
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
  for (let s = 1; s <= 2; s++) for (let side = -1; side <= 1; side++) for (let h = 0; h < 4; h++) {
    const x = Math.floor(p.x + fx * (1.2 + s * 0.7) + fz * side), y = Math.floor(p.y + h + 0.1), z = Math.floor(p.z + fz * (1.2 + s * 0.7) - fx * side);
    const id = w.get(x, y, z), b = BLOCKS[id];
    if (!id || b.liquid || !Number.isFinite(b.hardness) || b.hardness > 2.6 || b.blast >= 2) continue;
    w.set(x, y, z, B.AIR);
    list.push(x, y, z);
  }
  if (list.length) {
    g.fxAll({ k: 'blast', list });
    g.fxAll({ k: 'block', x: list[0], y: list[1], z: list[2], id: B.PLANKS });
    g.fxAll({ k: 'sound', name: 'break', at: { x: p.x, y: p.y, z: p.z } });
  }
}

function lostCheck(g) {
  const d = g.data;
  const hs = humans(g);
  if (!hs.length || g.state !== 'playing') return;
  if (hs.every((a) => a.spectator)) {
    g.end({ winners: [], loseTitle: 'OVERRUN', text: `The dinosaurs took the island on night ${d.night}` });
  }
}

// ------------------------------------------------------------ mode

export default {
  id: 'dino',
  stations: true,   // furnaces, crafting tables and looms work here (survival/common.js)
  name: 'Dino Survival',
  world: { size: WORLD, sky: 'jungle', fog: [60, 150] },
  players: 8,
  minPlayers: 1,
  lobbyTime: 12,
  music: 'boss',
  rules: {
    build: true, breakAll: true, pvp: false, fall: true, hunger: true, regen: true, respawn: 160, dropOnDeath: false, keepInventory: true,
    armorSlots: true, voidY: -20, lateJoin: true, showNames: true, botParkour: false,
  },

  get recipes() { return recipeList(active, DINO_RECIPES); },

  generate(world, rand, { seed, game }) {
    const sx = world.sx, sz = world.sz;
    const terrain = generateTerrain(world, seed, { sea: 28, jungle: true, island: true, volcano: true, ruins: 5, avoid: { x: sx / 2, z: sz / 2, r: 36 }, spawnAt: { x: sx * 0.5, z: sz * 0.74 } });
    const camp = buildCamp(world, terrain, Math.floor(terrain.spawn.x), Math.floor(terrain.spawn.z));
    for (let y = 1; y < world.sy; y++) for (let i = 0; i < sx; i++) {
      world.put(i, y, 0, B.BARRIER); world.put(i, y, sz - 1, B.BARRIER);
      world.put(0, y, i, B.BARRIER); world.put(sx - 1, y, i, B.BARRIER);
    }
    active = game;
    installSurvival(game, { recipes: DINO_RECIPES });
    installMobFx(game);
    game.data.noSleep = true;
    const crater = { x: sx / 2, y: terrain.height(sx / 2, sz / 2) + 2, z: sz / 2 };
    return { spawns: [camp], lobby: camp, voidY: -20, buildLimit: world.sy - 2, terrain, camp, crater, loot: new Set(terrain.loot) };
  },

  // Host migration: g.data copies as it is; the creeper rules are set again.
  saveState(g) { return { data: packData(g) }; },
  loadState(g, s) {
    unpackData(g, s?.data);
    g.mobRules = { boomPower: 3, boom: { breakBlocks: true } };
    active = g;
  },

  setup(g) {
    const d = g.data;
    Object.assign(d, { night: 0, lives: 3 + 2 * Math.max(1, humans(g).length), maxLives: 0, queue: [], waveLeft: 0, waveTotal: 0, tod: 0.27, won: false });
    d.maxLives = d.lives;
    g.setTime(d.tod);
    g.mobRules = { boomPower: 3, boom: { breakBlocks: true } };
    const c = g.map.camp;
    let i = 0;
    for (const a of g.actors.values()) {
      if (a.mob) continue;
      const ang = (i++ / 6) * Math.PI * 2;
      g.teleport(a, c.x + Math.cos(ang) * 2.5, c.y + 0.1, c.z + Math.sin(ang) * 2.5, -ang - Math.PI / 2);
      this.kit(g, a);
    }
    for (let k = 0; k < 4; k++) spawnWild(g);
    g.title(null, 'DINO ISLAND', `Gather, build and survive ${NIGHTS} nights · the hunters come after dark`, 4.5, '#bff4a0');
  },

  kit(g, a) {
    if (a.kind === 'bot') g.setInventory(a, [{ id: 'stone_sword', count: 1 }, { id: 'bow', count: 1 }, { id: 'arrow', count: 32 }, { id: 'bread', count: 8 }], [null, { id: 'leather_chestplate', count: 1 }, null, null]);
    else g.setInventory(a, [{ id: 'wood_sword', count: 1 }, { id: 'bread', count: 3 }]);
  },

  tick(g) {
    const d = g.data;
    if (d.won) return;
    const ev = tickClock(g, { dayTicks: DAY_TICKS, nightTicks: NIGHT_TICKS });
    if (ev.dusk) { d.night++; startWave(g, d.night); }
    if (ev.dawn && d.night > 0) {
      // Morning: the hunters slink back into the jungle, the team recovers.
      for (const a of [...g.actors.values()]) if (a.mob && a.data.wave) a.data.retreat = g.tickN + 200 + Math.random() * 200;
      d.queue = [];
      g.fxAll({ k: 'music', name: 'game' });
      if (d.night >= NIGHTS) {
        d.won = true;
        g.end({ winners: humans(g), winTitle: 'ISLAND SURVIVED!', text: `You lasted all ${NIGHTS} nights on Dino Island` });
        return;
      }
      const before = d.lives;
      d.lives = Math.min(d.maxLives, d.lives + 1);
      for (const a of humans(g)) if (a.spectator && d.lives > 0) { d.lives--; g.setSpectator(a, false); g.respawn(a); }
      const bonus = d.lives > before ? ` · +1 team life (${d.lives} left)` : '';
      g.title(null, `DAY ${d.night + 1}`, `Night ${d.night} survived · ${NIGHTS - d.night} to go${bonus}`, 3.5, '#ffe9a0');
    }
    tickSurvival(g);
    tickMobs(g);
    if (g.isNight() && g.tickN % 30 === 0) releaseWave(g);
    if (g.tickN % 100 === 50) spawnWild(g);
    // Hunters leave at dawn; far-off wild dinos despawn.
    if (g.tickN % 20 === 0) for (const a of [...g.actors.values()]) {
      if (!a.mob || !a.alive) continue;
      if (a.data.retreat && g.tickN > a.data.retreat) { g.fxAll({ k: 'burst', x: a.body.pos.x, y: a.body.pos.y + 1, z: a.body.pos.z, rgb: [120, 160, 90], n: 14, o: { spread: 0.6, speed: 2 } }); g.removeActor(a); continue; }
      if (!a.data.wave && (a.data.near ?? 0) > 110) g.removeActor(a);
    }
    // Bots never starve; the volcano smokes.
    if (g.tickN % 200 === 0) for (const a of g.actors.values()) if (a.kind === 'bot') a.food = 20;
    if (g.tickN % 25 === 0) { const c = g.map.crater; g.fxAll({ k: 'ash', x: c.x + (Math.random() - 0.5) * 4, y: c.y, z: c.z + (Math.random() - 0.5) * 4 }); }
    if (g.tickN % 20 === 0) lostCheck(g);
    d.waveLeft = d.queue.length + [...g.actors.values()].filter((a) => a.mob && a.alive && a.data.wave && !a.data.retreat).length;
  },

  hud(g, a) {
    const d = g.data;
    if (!d || d.night == null) return null;
    const night = isNightAt(d.tod);
    let pill;
    if (night && d.night > 0) pill = `${skyIcon(d.tod)} NIGHT <b>${d.night}</b>/${NIGHTS} · hunters left <b>${d.waveLeft}</b>`;
    else {
      const left = d.tod < 0.78 ? (0.78 - d.tod) / (0.56 / DAY_TICKS) : 0;
      const s = Math.max(0, Math.ceil(left / TPS));
      pill = `${skyIcon(d.tod)} DAY <b>${d.night + 1}</b> · night in <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b>`;
    }
    const objective = `<div class="obj-pill">${pill} · lives <b style="color:${d.lives > 2 ? '#7cf77c' : '#ff6b5a'}">${Math.max(0, d.lives)}</b></div>`;
    let boss = null;
    for (const m of g.actors.values()) if (m.mob === 'trex' && m.alive && m.data.wave) { boss = { name: 'T-Rex', frac: m.hp / m.maxHp }; break; }
    const mates = team(g).filter((x) => x !== a).slice(0, 5);
    return {
      objective,
      boss,
      board: {
        title: 'DINO ISLAND',
        rows: [
          `Night <b>${d.night}/${NIGHTS}</b>`,
          `Time <b>${clockText(d.tod)}</b>`,
          `Team lives <b>${Math.max(0, d.lives)}</b>`,
          `Dinos slain <b>${a.data.mobKills ?? 0}</b>`,
          ...mates.map((o) => `<span style="${o.alive && !o.spectator ? '' : 'opacity:.45;text-decoration:line-through'}">${esc(o.name.slice(0, 12))}</span><b>${Math.ceil(Math.max(0, o.hp))} hp</b>`),
        ],
      },
    };
  },

  spawnPoint(g, a) {
    const b = bedSpawn(g, a);
    if (b) return b;
    const c = g.map.camp, ang = Math.random() * Math.PI * 2;
    return { x: c.x + Math.cos(ang) * 2.5, y: c.y + 0.1, z: c.z + Math.sin(ang) * 2.5, yaw: 0 };
  },
  joinSpawn(g) { return g.map.camp; },
  onJoin(g, a) { this.kit(g, a); g.tell(a, `Dino Island · night <b>${g.data.night}</b> of ${NIGHTS}. Help your team survive!`); },

  onDeath(g, victim, killer) {
    const d = g.data;
    if (victim.mob) {
      if (killer && !killer.mob) killer.data.mobKills = (killer.data.mobKills ?? 0) + 1;
      if (victim.mob === 'trex' && victim.data.wave) { g.title(null, 'T-REX DOWN!', killer ? `${esc(killer.name)} landed the final blow` : '', 3, '#ffd23f'); g.fxAll({ k: 'music', name: 'game' }); }
      return {};
    }
    if (!victim.human) return { respawn: 100 };
    d.lives--;
    if (d.lives < 0) { d.lives = 0; g.title(victim, 'OUT', 'No team lives left · you are back at dawn if the team earns one', 3.5, '#ff6b5a'); setTimeout(() => lostCheck(g), 50); return { respawn: false }; }
    g.action(null, `<b>${esc(victim.name)}</b> went down · team lives <b>${d.lives}</b> (dawn gives one back)`, 3);
    return { respawn: 160 };
  },

  isEnemy(g, a, b) {
    if (a.mob) return b.mob ? false : (a.data.wave ? true : mobHostile(g, a, b));
    if (b.mob) return true;
    return false;
  },

  botThink(g, a, bot) {
    if (a.mob) {
      const goal = mobGoal(g, a, bot, { waveRange: 260 });
      if (a.mob === 'trex' && a.data.wave) rexSmash(g, a, bot);
      if (a.data.retreat) { const ps = team(g); const t = ps.find((p) => p.alive); return t ? { type: 'flee', from: t } : goal; }
      return goal;
    }
    // Teammate bots: fight dinos close by, stick with the humans, guard camp.
    const t = bot.nearestEnemy(18);
    if (t) return { type: 'fight', target: t };
    let h = null, hd = Infinity;
    for (const o of g.actors.values()) if (o.human && o.alive && !o.spectator) { const dd = Math.hypot(o.body.pos.x - a.body.pos.x, o.body.pos.z - a.body.pos.z); if (dd < hd) { hd = dd; h = o; } }
    // Only regroup when the human is far away; otherwise do our own thing:
    // by day each bot explores its own patch around camp, at night it guards camp.
    if (h && hd > 34) return { type: 'follow', target: h, dist: 8 };
    const c = g.map.camp ?? a.body.pos;
    const night = g.isNight?.() ?? false;
    if (night) return { type: 'wander', center: c, radius: 7 };
    a.data.patch ??= { ang: Math.random() * Math.PI * 2, r: 10 + Math.random() * 16 };
    if (Math.random() < 0.002) a.data.patch.ang += (Math.random() - 0.5) * 2;
    const pc = { x: c.x + Math.cos(a.data.patch.ang) * a.data.patch.r, y: c.y, z: c.z + Math.sin(a.data.patch.ang) * a.data.patch.r };
    return { type: 'wander', center: pc, radius: 9 };
  },

  onHit(g, attacker, target, dmg) {
    const out = survivalHit(g, attacker, target, dmg);
    // Teammate bots help, but don't shred dinos: their hits count for less
    // (and less again with a T-Rex, so the boss fight is still yours).
    if (attacker.kind === 'bot' && target.mob && typeof out === 'number') return out * (target.mob === 'trex' ? 0.3 : 0.45);
    return out;
  },
  onDamage(g, t, dmg, cause, by) {
    if (cause === 'sun') return sunDamage(g, t, dmg);
    // Dinos hit hard but never take a player from full in one bite: big
    // ones are scaled down and capped, so you get a chance to run or heal.
    if (by?.mob && !t.mob) return Math.min(dmg * 0.6, by.mob === 'trex' ? 8 : 6.5);
    return dmg;
  },
  onUse(g, a, it) { return it.kind === 'bow' ? useBow(g, a) : fillBottle(g, a, it); },
  interactHint(g, me, t) { return survivalHint(g, me, t); },
  onInteract(g, me, t) { return survivalInteract(g, me, t); },
  onPlace(g, a, x, y, z, id) {
    survivalPlace(g, a, x, y, z, id);
    // TNT waits for a Spark Striker (runtime lightTnt).
  },
  onBreak(g, a, x, y, z, id) { survivalBreak(g, a, x, y, z, id); },
  dropOf(g, id) { return survivalDrop(g, id); },
  fillChest(g, key) {
    if (ovenKind(g, key)) return [null, null, null];
    if (key === g.map.camp?.chest) return campLoot();
    return g.map.loot?.has(key) ? ruinLoot() : new Array(27).fill(null);
  },
  onAction(g, a, m) { return survivalAction(g, a, m); },
  onClientMessage(g, m) { return survivalClientMessage(g, m); },
  onFx(g, fx) {
    if (fx.k === 'ash') {
      if (!g.near(fx, 160)) return true;
      g.particles?.burst(fx.x, fx.y, fx.z, [70, 66, 70], 4, { spread: 1.2, speed: 1.6, gravity: -2.5, size: 0.7, grow: 0.8, life: [2.5, 4] });
      if (Math.random() < 0.4) g.particles?.burst(fx.x, fx.y - 1, fx.z, [255, 120, 40], 3, { spread: 1, speed: 3, gravity: 4, size: 0.15, glow: true });
      return true;
    }
    return mobFx(g, fx) || survivalFx(g, fx);
  },

  dispose(g) {
    disposeMobFx(g);
    disposeSurvival(g);
    if (active === g) active = null;
  },
};
