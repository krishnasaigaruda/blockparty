// SURVIVAL WORLD: an open, saved world that plays like classic survival with
// our own art. Punch trees, craft a table and tools, mine down to coal, iron
// and diamonds, smelt in a furnace, cook food, light torches, sleep in a
// bedroll. Hunger, health regen and fall damage are on. Farm animals roam
// the grass (and run when hit); when night falls, or anywhere dark
// underground, monsters spawn away from players: zombies, archers that shoot
// arrows, wall-climbing spiders, boomers that hiss and blow holes in the
// ground, and mummies in the desert. Monsters burn in sunlight. Online it is
// co-op: everyone shares the world, the host's copy is saved.
import { B } from '../engine/world/blocks.js';
import { esc } from '../game/hud.js';
import { disposeMobFx, findSpawnSpot, installMobFx, mobFx, mobGoal, mobHostile, nearLight, primeTnt, skyExposed, sunDamage, tickMobs } from '../game/mobs.js';
import { BIOME, BIOME_NAMES, generateTerrain } from './survival/terrain.js';
import { createChunkTerrain } from './survival/chunkgen.js';
import { createChunkTerrainV1 } from './survival/chunkgen1.js';
import { SB } from './survival/items.js';
import { END_MIN_X, NETHER_MAX_X } from './survival/dimgen.js';
import { blockChanged, fluidAction, fluidFx, installFluids, tickFluids, useBucket } from './survival/fluids.js';
import { disposeThrowables, installThrowables, shieldBlocks, throwAction, throwClientMessage, throwFx, tickThrowables, useThrowable } from './survival/throwables.js';
import { atmosphereFor, checkGate, dimAction, dimBoss, dimDamage, dimDeath, dimFx, dimHudRows, dimInteract, dimInteractHint, dimTick, dimUse, disposeDimensions, inOverworld, installDimensions, portalBroken, restoreDims, saveDims } from './survival/dimensions.js';
import { packData, unpackData } from '../game/migrate.js';   // host migration
import { creatureAction, creatureClientMessage, creatureDeath, creatureEnemy, creatureFx, creatureGoal, creatureHit, installCreatures, keepMob, restoreCreatures, tickCreatures } from './survival/creatures.js';
import {
  bedSpawn, bi, clockText, disposeSurvival, installSurvival, ovenKind, phaseName, recipeList, restorePlayer, skyIcon, snapshotPlayer, spill,
  survivalAction, survivalBreak, survivalClientMessage, survivalDrop, survivalFx, survivalHit, survivalInteract, survivalHint, fillBottle, claimBlocks, onClaimPlaced, onClaimBroken, privateChestPlaced, privateChestBlocks, traderPlaced, survivalPlace, tickClock, tickSurvival, useBow,
} from './survival/common.js';

const TPS = 20;
const DAY_TICKS = 8 * 60 * TPS;     // 8 minutes of daylight
const NIGHT_TICKS = 4 * 60 * TPS;   // 4 minutes of night
const WORLD = [256, 96, 256];       // old saved worlds keep this fixed size
const ORIGIN = 16384;               // endless worlds start here (x and z; shown as 0 0)
let active = null;                  // the running game (for the recipes getter)

const HOSTILE_MIX = {
  surface: [['zombie', 36], ['skeleton', 26], ['spider', 18], ['boomer', 20], ['hexer', 8], ['ghost', 8]],
  forest: [['zombie', 30], ['skeleton', 22], ['spider', 20], ['boomer', 16], ['hexer', 16], ['ghost', 10]],
  desert: [['mummy', 46], ['skeleton', 18], ['spider', 14], ['boomer', 22]],
  snow: [['skeleton', 40], ['zombie', 30], ['spider', 10], ['boomer', 20], ['hexer', 6]],
  cave: [['zombie', 26], ['skeleton', 26], ['spider', 18], ['boomer', 14], ['crawler', 20]],
};
const ANIMALS = {
  [BIOME.PLAINS]: ['cow', 'sheep', 'hog', 'chicken', 'cow', 'sheep', 'hog', 'chicken', 'horse', 'bunny', 'bunny'],
  [BIOME.FOREST]: ['hog', 'chicken', 'sheep', 'cow', 'wolf', 'bear', 'fox', 'bunny'],
  [BIOME.SNOW]: ['sheep', 'cow', 'polarbear', 'wolf', 'fox', 'penguin', 'penguin', 'bunny'],
  [BIOME.BEACH]: ['turtle'],
  [BIOME.MOUNTAIN]: ['sheep', 'goat', 'goat'],
  [BIOME.DESERT]: ['chicken'],
  [BIOME.JUNGLE]: ['chicken', 'hog', 'fox', 'panda'],
  [BIOME.SWAMP]: ['hog', 'chicken', 'cow', 'frog', 'frog'],
  [BIOME.SAVANNA]: ['horse', 'cow', 'sheep', 'chicken', 'cow', 'sheep'],
  [BIOME.CHERRY]: ['sheep', 'cow', 'hog', 'fox'],
  [BIOME.BADLANDS]: ['chicken', 'goat'],
  [BIOME.MUSHROOM]: ['cow', 'cow'],
  [BIOME.TAIGA]: ['wolf', 'fox', 'sheep', 'bear', 'cow'],
  [BIOME.ICE_SPIKES]: ['polarbear', 'fox', 'penguin'],
};
// Herd sizes [min, max] (default 2..4).
const HERD = { bear: [1, 1], polarbear: [1, 2], fox: [1, 2], wolf: [2, 4], horse: [1, 1], goat: [2, 4], bunny: [2, 3], frog: [2, 4], penguin: [3, 5], turtle: [1, 3], panda: [1, 2] };
const HORSES = ['horse', 'horse_dark', 'horse_pale'];
// Wildlife (passive animals and neutral animals) vs monsters.
const isAnimal = (d) => !!(d?.passive || d?.animal);
const pick = (mix) => { let n = Math.random() * mix.reduce((s, m) => s + m[1], 0); for (const [k, w] of mix) if ((n -= w) <= 0) return k; return mix[0][0]; };
const players = (g) => [...g.actors.values()].filter((a) => a.human && !a.spectator);
const farFromAll = (g, x, y, z, r) => { for (const a of g.actors.values()) if (a.human && Math.hypot(a.body.pos.x - x, a.body.pos.y - y, a.body.pos.z - z) < r) return false; return true; };

function loot(r = Math.random) {
  const slots = new Array(27).fill(null);
  const put = (id, lo, hi) => { const n = lo + Math.floor(r() * (hi - lo + 1)); if (n > 0) slots[Math.floor(r() * 27)] = { id, count: n }; };
  put('bread', 1, 4); put('apple', 0, 3); put('coal', 2, 8); put('raw_iron', 0, 5); put('iron_ingot', 0, 3);
  put('stick', 2, 6); put(bi(SB.TORCH), 0, 6); put(bi(B.SAPLING), 0, 3); put('flint', 0, 3); put('silk', 0, 4);
  if (r() < 0.35) put('gold_ingot', 1, 3);
  if (r() < 0.2) put('diamond', 1, 2);
  if (r() < 0.25) put('iron_sword', 1, 1);
  if (r() < 0.2) { put('bow', 1, 1); put('arrow', 4, 12); }
  if (r() < 0.12) put('golden_apple', 1, 1);
  if (r() < 0.3) put('leather_chestplate', 1, 1);
  if (r() < 0.25) put(bi(B.FLUFF + 5), 1, 3);
  return slots;
}

// Chests in generated structures: a theme per kind of place.
const THEMED = {
  village: [['bread', 1, 4], ['apple', 1, 4], ['emerald', 1, 3], [bi(B.SAPLING), 0, 3], ['carrot', 0, 4], [bi(B.HAY), 0, 2], ['stick', 0, 4]],
  smith: [['iron_ingot', 2, 6], ['coal', 3, 10], ['emerald', 1, 3], ['iron_pickaxe', 0, 1], ['iron_sword', 0, 1], ['iron_helmet', 0, 1], ['iron_boots', 0, 1], ['flint', 0, 3]],
  library: [[bi(B.BOOKSHELF), 0, 2], ['emerald', 1, 3], ['glass_bottle', 0, 3], [bi(B.LANTERN_HANG), 0, 1], ['night_potion', 0, 1]],
  butcher: [['saddle', 0, 1], ['raw_meat', 2, 6], ['steak', 1, 4], ['roast_bird', 0, 3], ['emerald', 1, 2], ['hide', 0, 3]],
  healer: [['heal_potion', 0, 1], ['regen_potion', 0, 1], ['glass_bottle', 1, 3], ['emerald', 1, 3], ['golden_apple', 0, 1]],
  castle: [['gold_ingot', 2, 7], ['diamond', 1, 3], ['emerald', 2, 6], ['iron_chestplate', 0, 1], ['iron_leggings', 0, 1], ['diamond_sword', 0, 1], ['golden_apple', 1, 2], ['bow', 0, 1], ['arrow', 4, 16]],
  camp: [['saddle', 0, 1], ['bread', 1, 3], ['roast_bird', 1, 3], [bi(SB.TORCH), 2, 8], ['coal', 1, 5], ['berries', 2, 6], ['arrow', 0, 8], ['stick', 2, 6], ['emerald', 0, 1]],
  mine: [['coal', 4, 12], ['raw_iron', 2, 7], ['raw_gold', 0, 4], ['raw_copper', 0, 6], [bi(SB.TORCH), 4, 12], ['iron_pickaxe', 0, 1], ['diamond', 0, 2], ['bread', 0, 3], [bi(B.LADDER), 0, 6]],
  temple: [['gold_ingot', 2, 6], ['emerald', 1, 4], ['diamond', 0, 2], ['bone', 2, 6], ['golden_apple', 0, 1], ['silk', 0, 4], ['iron_ingot', 0, 4]],
  tower: [['saddle', 0, 1], ['arrow', 6, 18], ['bow', 0, 1], ['bread', 1, 3], ['iron_sword', 0, 1], ['leather_chestplate', 0, 1], ['emerald', 0, 2]],
  // Survival dimensions: Ember Depths fortresses, strongholds, Far Isles towers.
  fortress: [['gold_ingot', 1, 5], ['iron_ingot', 1, 5], ['ember_rod', 0, 2], [bi(B.OBSIDIAN), 0, 3], ['diamond', 0, 1], ['iron_sword', 0, 1], ['golden_apple', 0, 1], ['saddle', 0, 1], ['spark_striker', 0, 1]],
  stronghold: [['ender_pearl', 1, 3], ['iron_ingot', 1, 5], ['bread', 1, 3], ['gold_ingot', 0, 3], ['diamond', 0, 1], ['iron_pickaxe', 0, 1], ['iron_chestplate', 0, 1], ['seeker_eye', 0, 1]],
  stronghold_library: [[bi(B.BOOKSHELF), 0, 2], ['ender_pearl', 0, 2], ['emerald', 1, 3], ['night_potion', 0, 1], ['seeker_eye', 0, 1], ['glass_bottle', 0, 2]],
  citadel: [['diamond', 1, 3], ['gold_ingot', 2, 6], ['iron_ingot', 2, 6], ['emerald', 1, 4], ['shell_shard', 1, 3], ['sky_rocket', 2, 8], ['diamond_sword', 0, 1], ['diamond_chestplate', 0, 1]],
  citadel_vault: [['glider_wings', 1, 1], ['sky_rocket', 6, 16], ['diamond', 1, 4], ['golden_apple', 0, 2]],
  spire: [['diamond', 2, 5], ['emerald', 2, 5], ['shell_shard', 1, 4], ['sky_rocket', 4, 12], ['golden_apple', 0, 2], ['ender_pearl', 0, 3], ['drift_fruit', 1, 4],
    ['diamond_helmet', 0, 1], ['diamond_leggings', 0, 1], ['diamond_boots', 0, 1], ['diamond_pickaxe', 0, 1], ['strength_potion', 0, 1], ['heal_potion', 0, 1]],
  isle_ruin: [['iron_ingot', 1, 5], ['gold_ingot', 1, 4], ['emerald', 0, 3], ['shell_shard', 0, 2], ['drift_fruit', 1, 3], ['ender_pearl', 0, 2], ['diamond', 0, 1], [bi(B.CRYSTAL_BLOCK), 0, 3]],
  skyship: [['sky_rocket', 4, 10], ['diamond', 1, 3], ['golden_apple', 0, 2], ['emerald', 1, 4], ['shell_shard', 1, 3], ['diamond_sword', 0, 1], ['drift_fruit', 0, 3]],
  arch: [['gold_ingot', 2, 8], ['golden_apple', 0, 1], [bi(B.OBSIDIAN), 1, 4], ['flint', 1, 4], ['emerald', 0, 2]],
  witch: [['glass_bottle', 1, 4], ['heal_potion', 0, 1], ['speed_potion', 0, 1], ['night_potion', 0, 1], ['silk', 1, 4], ['blast_powder', 0, 3], ['berries', 1, 5]],
};
// Far Isles generation version. Worlds saved before endGen 2 had the first
// outer-island layout: the Far Isles chunks they had already changed (any
// saved edit there) keep it, so those edits sit on the same ground; the
// list is worked out once and then saved as endOld. New worlds: none.
function endLegacyCols(save) {
  if (!save) return [];
  if (save.endGen >= 2) return Array.isArray(save.endOld) ? save.endOld : [];
  const cols = new Set();
  for (const [i] of save.edits ?? []) {
    const x = i % 32768, z = Math.floor(i / 32768) % 32768;
    if (x >= END_MIN_X) cols.add((z >> 4) * 2048 + (x >> 4));
  }
  return [...cols];
}
// Ember Depths generation version. Since netherGen 2 fortresses get Ember
// Cages (wisp spawners). Worlds saved before that keep the fortresses of the
// Ember Depths chunks they had already changed as they were (worked out once
// from their edits, then saved as netherOld), so no cage appears in the
// middle of a player's build; every other chunk gets the cages. New worlds: none.
function netherLegacyCols(save) {
  if (!save) return [];
  if (save.netherGen >= 2) return Array.isArray(save.netherOld) ? save.netherOld : [];
  const cols = new Set();
  for (const [i] of save.edits ?? []) {
    const x = i % 32768, z = Math.floor(i / 32768) % 32768;
    if (x < NETHER_MAX_X) cols.add((z >> 4) * 2048 + (x >> 4));
  }
  return [...cols];
}
function themedLoot(theme) {
  const slots = new Array(27).fill(null);
  for (const [id, lo, hi] of THEMED[theme]) {
    const n = lo + Math.floor(Math.random() * (hi - lo + 1));
    if (n > 0) { let i = Math.floor(Math.random() * 27); while (slots[i]) i = (i + 1) % 27; slots[i] = { id, count: n }; }
  }
  return slots;
}

// ------------------------------------------------------------ spawning (host)

function biomeAt(g, x, z) { return g.map.terrain.biome(x, z); }

// Monsters, gently: checked once a second per player, but each player has
// their own spawn timer and a small cap of monsters near them.
//  - Day 1 (before the first night): no monsters at all.
//  - Night: 3 monsters near each player on the first nights, up to 5 later,
//    a new one every 9-16 s (a bit quicker as the days go by).
//  - Day: only in real caves while you are underground (2 near you).
//  - Never closer than 24 blocks, never in the light (torches, lanterns,
//    campfires), never inside a village or right by a bedroll.
function spawnHostiles(g) {
  const night = g.isNight(), day = g.data.day ?? 1;
  if (day <= 1 && !night) return;
  const humans = players(g).filter((a) => a.alive && (!g.world.chunked || inOverworld(a)));
  const monsters = [];
  for (const a of g.actors.values()) if (a.mob && a.alive && !isAnimal(a.def)) monsters.push(a);
  if (monsters.length >= 6 + humans.length * 5) return;   // whole-world cap
  const villages = g.map.terrain?.villages ?? [];
  const beds = humans.map((h) => h.data.spawn?.bed).filter(Boolean);
  const safe = (x, y, z) => !villages.some((v) => Math.abs(v.x - x) < 44 && Math.abs(v.z - z) < 44)
    && !beds.some((b) => Math.abs(b[0] - x) < 16 && Math.abs(b[2] - z) < 16 && Math.abs(b[1] - y) < 8);
  for (const h of humans) {
    const p = h.body.pos;
    if (g.tickN < (h.data.mobT ?? 0)) continue;
    const under = p.y < g.map.terrain.height(p.x, p.z) - 5;
    // Daytime: monsters only in real caves (and only when you're underground).
    if (!night && !under) continue;
    let near = 0;
    for (const m of monsters) if (Math.abs(m.body.pos.x - p.x) < 48 && Math.abs(m.body.pos.z - p.z) < 48) near++;
    const cap = night ? Math.min(5, 3 + Math.floor((day - 1) / 3)) : 2;
    if (near >= cap) continue;
    const cave = night ? Math.random() < (under ? 0.85 : 0.3) : true;
    const bio = biomeAt(g, p.x, p.z);
    const kind = pick(cave ? HOSTILE_MIX.cave : bio === BIOME.DESERT || bio === BIOME.BADLANDS ? HOSTILE_MIX.desert : bio === BIOME.SNOW || bio === BIOME.ICE_SPIKES || bio === BIOME.TAIGA ? HOSTILE_MIX.snow : bio === BIOME.FOREST || bio === BIOME.JUNGLE || bio === BIOME.SWAMP ? HOSTILE_MIX.forest : HOSTILE_MIX.surface);
    const spot = findSpawnSpot(g, kind, p.x, p.y, p.z, 26, 48, {
      cave, tries: 5,
      test: (x, y, z) => farFromAll(g, x, y, z, 24) && safe(x, y, z) && !nearLight(g.world, x, y, z) && (cave ? !skyExposed(g.world, x, y, z) && y < g.map.terrain.height(x, z) - 4 : skyExposed(g.world, x, y, z)),
    });
    if (!spot) { h.data.mobT = g.tickN + 60; continue; }
    // Next try for this player: 9-16 s, shortening a little each day (min 6 s).
    const wait = Math.max(6, 9 - Math.min(3, (day - 2) * 0.5)) + Math.random() * 7;
    h.data.mobT = g.tickN + Math.round(wait * 20);
    const pack = (kind === 'zombie' || kind === 'skeleton') && day >= 4 && Math.random() < 0.25 ? 2 : 1;
    for (let i = 0; i < pack; i++) {
      const m = g.spawnMob(kind, spot.x + (i ? (Math.random() - 0.5) * 2 : 0), spot.y, spot.z + (i ? (Math.random() - 0.5) * 2 : 0));
      m.data.range = 18;
      monsters.push(m);
    }
  }
}

function animalSpot(g, kind, cx, cy, cz, rmin, rmax) {
  return findSpawnSpot(g, kind, cx, cy, cz, rmin, rmax, {
    tries: 6,
    test: (x, y, z) => { const top = g.world.get(x, y - 1, z); return (top === B.TURF || top === B.SNOW || top === B.PODZOL || top === B.MYCELIUM || top === B.MUD || (kind === 'goat' && top === B.RED_SAND) || (kind === 'goat' && (top === B.STONE || top === B.GRAVEL)) || ((kind === 'chicken' || kind === 'turtle') && top === B.SAND)) && skyExposed(g.world, x, y, z); },
  });
}

function spawnHerd(g, cx, cy, cz, rmin, rmax, only = null) {
  const bio = biomeAt(g, cx, cz);
  const kinds = only ?? ANIMALS[bio] ?? ANIMALS[BIOME.PLAINS];
  let kind = kinds[Math.floor(Math.random() * kinds.length)];
  if (kind === 'horse') kind = HORSES[Math.floor(Math.random() * 3)];
  const spot = animalSpot(g, kind, cx, cy, cz, rmin, rmax);
  if (!spot) return 0;
  const [h0, h1] = HERD[kind.startsWith('horse') ? 'horse' : kind] ?? [2, 4];
  const n = h0 + Math.floor(Math.random() * (h1 - h0 + 1));
  for (let i = 0; i < n; i++) {
    const m = g.spawnMob(kind, spot.x + (Math.random() - 0.5) * 3, spot.y + 0.2, spot.z + (Math.random() - 0.5) * 3);
    m.yaw = Math.random() * Math.PI * 2;
  }
  return n;
}

function spawnAnimals(g) {
  let total = 0, bats = 0;
  for (const a of g.actors.values()) if (a.mob && isAnimal(a.def) && !a.def.villager) { total++; if (a.mob === 'bat') bats++; }
  if (total >= 36) return;
  for (const h of players(g)) {
    if (!h.alive || (g.world.chunked && !inOverworld(h))) continue;
    const p = h.body.pos;
    let near = 0;
    for (const a of g.actors.values()) if (a.mob && isAnimal(a.def) && !a.def.villager && Math.hypot(a.body.pos.x - p.x, a.body.pos.z - p.z) < 80) near++;
    // Animals are an occasional find, not a crowd: only top up a sparse area.
    if (near < 4 && !g.isNight() && Math.random() < 0.3) spawnHerd(g, p.x, p.y, p.z, 36, 64);
    // Foxes come out at night in the woods and the snow.
    const bio = biomeAt(g, p.x, p.z);
    if (g.isNight() && near < 5 && (bio === BIOME.FOREST || bio === BIOME.SNOW || bio === BIOME.TAIGA) && Math.random() < 0.12) spawnHerd(g, p.x, p.y, p.z, 24, 48, ['fox']);
    // Axolotls in swamp water and lakes: a few, in water at least 2 deep.
    if (!g.isNight() && Math.random() < 0.15) {
      let ax = 0;
      for (const a of g.actors.values()) if (a.mob === 'axolotl' && Math.abs(a.body.pos.x - p.x) < 64 && Math.abs(a.body.pos.z - p.z) < 64) ax++;
      if (ax < 4) {
        const t = Math.random() * Math.PI * 2, r = 16 + Math.random() * 24;
        const x = Math.floor(p.x + Math.cos(t) * r), z = Math.floor(p.z + Math.sin(t) * r);
        let y = Math.min(g.world.sy - 2, Math.floor(p.y) + 12);
        while (y > 2 && g.world.get(x, y, z) === B.AIR) y--;
        if (g.world.get(x, y, z) === B.WATER && g.world.get(x, y - 1, z) === B.WATER && (y > 30 || biomeAt(g, x, z) === BIOME.SWAMP)) g.spawnMob('axolotl', x + 0.5, y - 1, z + 0.5);
      }
    }
    // Bats flutter in caves around players underground.
    if (bats < 3 && p.y < g.map.terrain.height(p.x, p.z) - 8 && Math.random() < 0.5) {
      const spot = findSpawnSpot(g, 'bat', p.x, p.y, p.z, 10, 26, { cave: true, tries: 4, test: (x, y, z) => !skyExposed(g.world, x, y, z) });
      if (spot) { g.spawnMob('bat', spot.x, spot.y + 1, spot.z); bats++; }
    }
  }
}

function despawn(g) {
  const day = !g.isNight();
  let animals = 0;
  for (const a of g.actors.values()) if (a.mob && isAnimal(a.def)) animals++;
  for (const a of [...g.actors.values()]) {
    if (!a.mob || !a.alive || keepMob(a) || a.data.dimKeep) continue;
    let near = Infinity;
    for (const h of g.actors.values()) if (h.human) near = Math.min(near, Math.hypot(h.body.pos.x - a.body.pos.x, h.body.pos.y - a.body.pos.y, h.body.pos.z - a.body.pos.z));
    const hostile = !isAnimal(a.def);
    let gone = false;
    if (hostile && near > 100) gone = true;
    else if (hostile && day && near > 14 && a.body.pos.y > g.map.terrain.height(a.body.pos.x, a.body.pos.z) - 4 && Math.random() < 0.08) gone = true;   // surface monsters fade by day
    else if (!hostile && near > 150 && animals > 45 && Math.random() < 0.1) { gone = true; animals--; }
    if (gone) g.removeActor(a);
  }
}

// ------------------------------------------------------------ first steps tips

function tip(g, a) {
  const inv = a.inv, has = (id) => inv.count(id) > 0;
  const any = (pred) => inv.slots.some((s) => s && pred(s.id));
  if (g.data.day > 3 || has('stone_pickaxe') || has('iron_pickaxe') || has('diamond_pickaxe')) return g.isNight() && !has(bi(SB.TORCH)) && g.data.tod > 0.78 && g.data.tod < 0.82 ? 'Night is here: monsters spawn in the dark. Light it up or build walls.' : '';
  if (has('wood_pickaxe')) return 'Mine stone (hold left-click) for a <b>Stone Pickaxe</b>; coal ore + sticks make <b>Torches</b>';
  if (has(bi(B.CRAFTING))) return 'Place the table (right-click) and use it to craft a <b>Wooden Pickaxe</b>';
  if (any((id) => id === bi(B.PLANKS) || [B.OAK_LOG, B.LOG, B.JUNGLE_LOG, B.LOG_DARK].some((l) => id === bi(l)))) return 'Press <b>E</b>: turn logs into planks, then make a <b>Crafting Table</b>';
  return 'Hold left-click on a tree to collect <b>logs</b>';
}

// ------------------------------------------------------------ mode

// What exploding mobs do here: break blocks, spill chests and furnaces.
function mobRulesFor(g) {
  return { boomPower: 3, boom: { breakBlocks: true, dropChance: 0.3, onBlock: (x, y, z, id) => { if (id === B.CHEST_SMALL || id === B.FURNACE || id === SB.CAMPFIRE) spill(g, `${x},${y},${z}`, x, y, z); blockChanged(g, x, y, z); } } };
}

export default {
  id: 'survival',
  biomeNames: BIOME_NAMES,   // for the F3 screen
  stations: true,   // furnaces, crafting tables and looms work here (survival/common.js)
  name: 'Survival World',
  // New worlds are endless (chunks stream in around players); worlds saved
  // before that (no `inf` flag) load as the old 256 x 256 map.
  world: { size: WORLD, infinite: (save) => !save || !!save.inf, sky: 'day', fog: [60, 148] },
  // Real players per world when hosting online: 10. One host's browser runs
  // the whole world (chunk generation for every player's surroundings, mobs,
  // fluids, crops, furnaces) and sends each player new chunks as they roam,
  // so a survival world costs far more per player than an arena mode. Past
  // about 10 players spread out across the map, chunk sending and mob
  // ticking start to lag the host, so the 11th player is told "Game is full".
  players: 10,
  maxHumans: 10,
  bots: false,
  minPlayers: 1,
  lobbyTime: 5,
  music: 'explore',
  persist: true,
  rules: {
    build: true, breakAll: true, pvp: false, fall: true, hunger: true, regen: true, respawn: 100, dropOnDeath: true, keepInventory: false,
    armorSlots: true, voidY: -20, lateJoin: true, showNames: true, botParkour: false, infiniteBlocks: false,
  },

  get recipes() { return recipeList(active); },
  // The Ember Depths and the Far Isles have their own fixed sky (runtime.setTime).
  atmosphereAt(g) { return atmosphereFor(g); },

  generate(world, rand, { save, seed, game }) {
    const s = save?.seed ?? seed;
    let terrain;
    if (world.chunked) {
      // Endless worlds saved before the biome update keep their old generator.
      // Gen 3 (new worlds): deep oceans, rivers, lakes and deeper ponds.
      const gen = save ? (save.gen ?? 1) : 3;
      terrain = (gen === 1 ? createChunkTerrainV1 : createChunkTerrain)(world, s, { sea: 30, deep: gen >= 3 });
      // Each column comes from its dimension's generator (Overworld with
      // strongholds, Ember Depths, Far Isles): see survival/dimgen.js.
      // Far Isles: chunks an older world already changed keep the first
      // outer-island layout (see endLegacyCols); every other chunk gets the new one.
      installDimensions(game, world, terrain, s, { legacyEnd: endLegacyCols(save), legacyNether: netherLegacyCols(save) });
      terrain.spawn = terrain.findSpawn(ORIGIN, ORIGIN);
      // The land right around the spawn is ready before the first frame.
      const scx = Math.floor(terrain.spawn.x) >> 4, scz = Math.floor(terrain.spawn.z) >> 4;
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) world.column(scx + dx, scz + dz);
    } else {
      terrain = generateTerrain(world, s, { sea: 30, ruins: 6 });
      // Invisible walls at the edge of the world.
      for (let y = 1; y < world.sy; y++) for (let i = 0; i < world.sx; i++) {
        world.put(i, y, 0, B.BARRIER); world.put(i, y, world.sz - 1, B.BARRIER);
        world.put(0, y, i, B.BARRIER); world.put(world.sx - 1, y, i, B.BARRIER);
      }
    }
    active = game;
    installSurvival(game);
    installMobFx(game);
    installCreatures(game);
    // J: the Creative summon menu, only for players in /gamemode creative.
    game.keyHooks.set('KeyJ', (e) => {
      if (e.repeat || game.state === 'ended' || !game.me?.alive) return false;
      if (!game.me.data?.creative) { game.action?.(game.me, 'Summoning only works in creative mode (/gamemode creative)', 2); return true; }
      import('./creative.js').then((cm) => cm.openSummonMenu(game)).catch(() => {});
      return true;
    });
    installFluids(game);
    installThrowables(game);
    game.data.seed = s;
    game.data.gen = world.chunked ? (save ? (save.gen ?? 1) : 3) : 0;
    game.data.endOld = world.chunked ? endLegacyCols(save) : [];
    game.data.netherOld = world.chunked ? netherLegacyCols(save) : [];
    return { spawns: [terrain.spawn], lobby: terrain.spawn, voidY: -20, buildLimit: world.sy - 2, terrain, loot: world.chunked ? terrain.loot : new Set(terrain.loot) };
  },

  setup(g) {
    const d = g.data, s = g.saveData;
    if (s) {
      d.tod = s.tod ?? 0.3; d.day = s.day ?? 1; d.players = s.players ?? {};
      for (const [k, v] of s.chests ?? []) g.chests.set(k, v);
      for (const k of s.ovens ?? []) d.ovens.add(k);
      Object.assign(d.ovenSt, s.ovenSt ?? {});
      for (const [k, t] of s.saplings ?? []) d.saplings.set(k, g.tickN + Math.max(0, t));
      d.claims = s.claims ?? []; d.privChests = s.privChests ?? {}; d.traders = s.traders ?? {};
      d.vstock = s.vstock ?? {}; d.vdead = s.vdead ?? {}; d.tamed = s.tamed ?? [];
      restoreCreatures(g);
    }
    restoreDims(g, s?.dim);
    g.setTime(d.tod);
    g.mobRules = mobRulesFor(g);
    const sp = g.map.terrain.spawn;
    for (const a of g.actors.values()) {
      if (!a.human) continue;
      if (!restorePlayer(g, a, d.players[a.name])) g.teleport(a, sp.x + (Math.random() - 0.5) * 2, sp.y + 0.1, sp.z + (Math.random() - 0.5) * 2, Math.random() * 6.28);
    }
    // Herds around the spawn and across the land.
    for (let i = 0; i < 2; i++) spawnHerd(g, sp.x, sp.y, sp.z, 16, 44);
    if (!g.world.chunked) for (let i = 0; i < 10; i++) spawnHerd(g, 20 + Math.random() * (g.world.sx - 40), 50, 20 + Math.random() * (g.world.sz - 40), 0, 12);
    if (s) g.title(null, 'Welcome back', `Day ${d.day} · your world was saved`, 3, '#bff4a0');
    else g.title(null, 'Survival World', 'Punch a tree to begin · monsters come out at night', 4, '#bff4a0');
  },

  // Host migration: g.data copies as it is (Sets, Maps, absolute ticks all
  // line up because the new host takes over the old host's tick count). The
  // creeper rules hold a function, so they are made again. Creatures and the
  // dragon are ordinary actors in the backup, so nothing respawns here.
  saveState(g) { return { data: packData(g) }; },
  loadState(g, s) {
    unpackData(g, s?.data);
    g.mobRules = mobRulesFor(g);
    active = g;
  },

  tick(g) {
    // Endless world: keep the land around every player generated (a few ms
    // per tick, nearest first); each machine's renderer streams its own view.
    if (g.world.chunked) g.world.stream(players(g).map((a) => a.body.pos), g.world.viewRadius + 1, g.role === 'host' ? 3 : 2, 'players');
    const ev = tickClock(g, { dayTicks: DAY_TICKS, nightTicks: NIGHT_TICKS });
    if (ev.dusk) g.title(null, '', g.data.day <= 1 ? 'The sun is setting · monsters spawn in the dark · light torches or build a shelter' : 'Night falls', 3.5, '#9fb8ff');
    if (ev.dawn) g.action(null, `Day <b>${g.data.day}</b> · the monsters under the sky start to burn`, 3);
    tickSurvival(g);
    tickMobs(g);
    tickCreatures(g, ev);
    dimTick(g);
    // (fluids tick in the runtime for every mode)
    // (thrown things tick in the runtime for every mode)
    if (g.tickN % 20 === 0) spawnHostiles(g);
    if (g.tickN % 120 === 60) spawnAnimals(g);
    if (g.tickN % 40 === 10) despawn(g);
  },

  hud(g, a) {
    const d = g.data;
    if (!d || !g.map?.terrain) return null;
    const p = a.body.pos;
    const dimRows = g.world.chunked ? dimHudRows(g, a) : null;
    const bio = dimRows?.where ?? BIOME_NAMES[g.map.terrain.biome(p.x, p.z)];
    const t = dimRows ? '' : tip(g, a);
    const ph = phaseName(d.tod);
    const objective = `<div class="obj-pill">${skyIcon(d.tod)} Day <b>${d.day}</b> · <b>${clockText(d.tod)}</b>${ph === 'Day' ? '' : ` · <span style="color:${ph === 'Night' ? '#9fb8ff' : '#ffb070'}">${ph}</span>`}</div>${t ? `<div class="obj-pill" style="margin-top:6px;font-size:15px">${t}</div>` : ''}`;
    const others = players(g).filter((x) => x !== a).slice(0, 4);
    return {
      objective,
      boss: dimBoss(g, a),
      board: {
        title: 'SURVIVAL',
        rows: [
          `Day <b>${d.day}</b>`,
          `Time <b>${clockText(d.tod)}</b>`,
          dimRows ? `Where <b>${bio}</b>` : `Biome <b>${bio}</b>`,
          `Monsters slain <b>${a.data.mobKills ?? 0}</b>`,
          `Deaths <b>${a.deaths}</b>`,
          dimRows ? `XYZ <b>${dimRows.xyz}</b>` : g.world.chunked ? `XYZ <b>${Math.floor(p.x) - ORIGIN} ${Math.floor(p.y)} ${Math.floor(p.z) - ORIGIN}</b>` : `XYZ <b>${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}</b>`,
          ...others.map((o) => `<span>${esc(o.name.slice(0, 12))}</span><b>${Math.ceil(Math.max(0, o.hp))} hp</b>`),
        ],
      },
    };
  },

  spawnPoint(g, a) { return bedSpawn(g, a) ?? { ...g.map.terrain.spawn, yaw: a.yaw }; },
  joinSpawn(g, a) { const r = g.data.players[a.name]; return r && Number.isFinite(r.x) ? { x: r.x, y: r.y, z: r.z } : g.map.terrain.spawn; },

  onJoin(g, a) {
    if (!restorePlayer(g, a, g.data.players[a.name])) { const sp = g.map.terrain.spawn; g.teleport(a, sp.x, sp.y + 0.1, sp.z); }
    g.tell(a, 'Welcome to the survival world. Everyone here shares it · <b>E</b> to craft');
  },
  onLeave(g, a) { g.data.players[a.name] = snapshotPlayer(a); },
  onRespawn(g, a) { a.data.slowUntil = 0; a.speedMul = 1; },

  onDeath(g, victim, killer) {
    creatureDeath(g, victim);
    if (victim.mob) dimDeath(g, victim);
    if (victim.mob) { if (killer && !killer.mob) killer.data.mobKills = (killer.data.mobKills ?? 0) + 1; return {}; }
    return { respawn: 100 };
  },

  isEnemy(g, a, b) {
    const c = creatureEnemy(g, a, b);
    if (c !== undefined) return c;
    if (a.mob) return mobHostile(g, a, b);
    if (b.mob) return true;
    return !!g.rules.pvp;
  },

  botThink(g, a, bot) { return a.mob ? creatureGoal(g, a, bot) ?? mobGoal(g, a, bot) : { type: 'hold' }; },

  onHit(g, attacker, target, dmg) { if (shieldBlocks(g, attacker, target)) return false; return creatureHit(g, attacker, target) ? survivalHit(g, attacker, target, dmg) : false; },
  onDamage(g, t, dmg, cause, by) {
    if (cause === 'arrow' && by && shieldBlocks(g, by, t)) return 0;
    return cause === 'sun' ? sunDamage(g, t, dmg) : dimDamage(g, t, dmg, cause, by);
  },
  onUse(g, a, it) { return dimUse(g, a, it) || it.kind === 'bow' ? useBow(g, a) : useThrowable(g, a, it) || useBucket(g, a, it, (x, y, z) => claimBlocks(g, a, x, z)) || fillBottle(g, a, it); },
  interactHint(g, me, t) { return dimInteractHint(g, me, t) ?? survivalHint(g, me, t); },
  onInteract(g, me, t) { return dimInteract(g, me, t) || survivalInteract(g, me, t); },
  canBuild(g, a, x, y, z) { return !claimBlocks(g, a, x, z); },
  canBreak(g, a, x, y, z) { return !claimBlocks(g, a, x, z) && !privateChestBlocks(g, a, x, y, z) && !(g.data.traders?.[`${x},${y},${z}`] && g.data.traders[`${x},${y},${z}`] !== a.name && a.human); },
  onPlace(g, a, x, y, z, id) {
    if (id === SB.CLAIM) onClaimPlaced(g, a, x, y, z);
    if (id === B.SEEKER_FRAME_EYE) checkGate(g, x, y, z);
    if (id === SB.PRIVATE_CHEST) privateChestPlaced(g, a, x, y, z);
    if (id === SB.TRADER) traderPlaced(g, a, x, y, z);
    survivalPlace(g, a, x, y, z, id);
    // TNT waits for a Spark Striker (runtime lightTnt).
    if (g.role !== 'client') blockChanged(g, x, y, z);
  },
  onBreak(g, a, x, y, z, id) {
    if (id === SB.CLAIM) onClaimBroken(g, x, y, z);
    if (id === B.OBSIDIAN || id === B.RIFT_PORTAL) portalBroken(g, x, y, z);
    survivalBreak(g, a, x, y, z, id);
    if (id === B.SNOW) g.spawnDrop('snowball', 1 + Math.floor(Math.random() * 3), x + 0.5, y + 0.6, z + 0.5, { scatter: true });
    blockChanged(g, x, y, z);
  },
  dropOf(g, id) { return survivalDrop(g, id); },
  fillChest(g, key) {
    if (ovenKind(g, key)) return [null, null, null];
    const theme = g.map.terrain?.lootKind?.get(key);
    if (theme && THEMED[theme]) return themedLoot(theme);
    return g.map.loot?.has(key) ? loot() : new Array(27).fill(null);
  },
  onAction(g, a, m) {
    // Summon menu messages: only from players in creative mode; no peaceful switch here.
    if (m && (m.kind === 'summon' || m.kind === 'clearmobs')) { if (a.data?.creative) import('./creative.js').then((cm) => cm.summonAction(g, a, m)).catch(() => {}); return true; }
    if (m?.kind === 'peaceful') return true;
    return dimAction(g, a, m) || creatureAction(g, a, m) || fluidAction(g, a, m) || throwAction(g, a, m) || survivalAction(g, a, m);
  },
  onClientMessage(g, m) { return creatureClientMessage(g, m) || throwClientMessage(g, m) || survivalClientMessage(g, m); },
  onFx(g, fx) { return dimFx(g, fx) || mobFx(g, fx) || fluidFx(g, fx) || throwFx(g, fx) || creatureFx(g, fx) || survivalFx(g, fx); },

  save(g) {
    const d = g.data;
    for (const a of g.actors.values()) if (a.human) d.players[a.name] = snapshotPlayer(a, g);
    return {
      v: 1, seed: d.seed, inf: !!g.world.chunked, gen: d.gen || undefined, endGen: g.world.chunked ? 2 : undefined, endOld: d.endOld?.length ? d.endOld : undefined, netherGen: g.world.chunked ? 2 : undefined, netherOld: d.netherOld?.length ? d.netherOld : undefined, tod: d.tod, day: d.day, players: d.players,
      chests: [...g.chests.entries()].filter(([, v]) => v?.some(Boolean)),
      ovens: [...d.ovens], ovenSt: d.ovenSt,
      saplings: [...d.saplings.entries()].map(([k, t]) => [k, t - g.tickN]),
      claims: d.claims ?? [], privChests: d.privChests ?? {}, traders: d.traders ?? {},
      vstock: d.vstock ?? {}, vdead: d.vdead ?? {}, tamed: d.tamed ?? [],
      dim: g.world.chunked ? saveDims(g) : undefined,
    };
  },

  dispose(g) {
    disposeThrowables(g);
    disposeMobFx(g);
    disposeSurvival(g);
    disposeDimensions(g);
    if (active === g) active = null;
  },
};

