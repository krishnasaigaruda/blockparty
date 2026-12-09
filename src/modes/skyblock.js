// SKY BLOCK: a tiny L-shaped island in the sky with one tree, a starter chest
// and a Cobble Generator block that keeps making cobble on top of itself. Mine
// it, build out, plant saplings, and trade at the Island Shop (the chest on the
// gold pedestal: right-click it) for island coins: sell what you farm, buy new
// blocks, animals and generator upgrades. Your island level rises with every
// block you build. The island, inventories and coins are saved (persist).
import { B, BLOCKS } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';
import { TPS } from '../engine/game/rules.js';
import { mulberry32 } from '../engine/world/textures.js';
import {
  RECIPES, installCrafting, setBlock, liftOut, key, unkey, SOIL, plantSapling, saplingTick, findSaplings,
  saveInventories, restoreInventory, saveChests, restoreChests, spillChest, weighted, invState, invKey,
} from './recipes.js';

const C = 64;                      // island middle (x, z)
const TOP = 48;                    // island surface
const SX = 128, SY = 96;
const VOID_Y = TOP - 36;
const SHOP = { x: 59, y: TOP + 2, z: 63 };    // the Island Shop chest (on a pedestal)
const SHOP_KEY = key(SHOP.x, SHOP.y, SHOP.z);
const STARTER = { x: 63, y: TOP + 1, z: 69 };
const SANDBOX = { x: 87, y: TOP, z: 53 };     // chest on the sand isle
const GEN0 = { x: 65, y: TOP, z: 65 };        // the first Cobble Generator
const SAPLING_T = 45 * TPS;
const b = (id) => `block:${id}`;

// ------------------------------------------------------------ economy tables

const TIER_ORES = [
  [[B.COBBLE, 100]],
  [[B.COBBLE, 88], [B.COAL_ORE, 9], [B.IRON_ORE, 3]],
  [[B.COBBLE, 78], [B.COAL_ORE, 11], [B.IRON_ORE, 8], [B.GOLD_ORE, 3]],
  [[B.COBBLE, 68], [B.COAL_ORE, 11], [B.IRON_ORE, 11], [B.GOLD_ORE, 6], [B.DIAMOND_ORE, 2.5], [B.STONE, 1.5]],
  [[B.COBBLE, 58], [B.COAL_ORE, 11], [B.IRON_ORE, 13], [B.GOLD_ORE, 8], [B.DIAMOND_ORE, 5], [B.EMERALD_ORE, 3], [B.QUARTZ, 2]],
];
export const UPGRADES = [
  { id: 'tier', name: 'Generator Ores', icon: b(B.DIAMOND_ORE), max: 5, cost: [0, 150, 500, 1500, 4000], need: [0, 1, 2, 4, 6],
    text: (l) => `Tier ${l}: ${['cobble only', 'coal and iron', 'more iron, some gold', 'gold and diamonds', 'diamonds, emeralds and quartz'][l - 1]}` },
  { id: 'speed', name: 'Generator Speed', icon: b(B.COBBLE_GEN), max: 4, cost: [0, 120, 400, 1200], need: [0, 0, 1, 3], delay: [36, 26, 18, 10],
    text: (l) => `Cobble comes back in ${[1.8, 1.3, 0.9, 0.5][l - 1]}s` },
  { id: 'border', name: 'Island Border', icon: b(B.TURF), max: 4, cost: [0, 300, 900, 2500], need: [0, 1, 3, 5], radius: [30, 40, 52, 62],
    text: (l) => `Build up to ${[30, 40, 52, 62][l - 1]} blocks from the middle` },
  { id: 'growth', name: 'Green Thumb', icon: b(B.SAPLING), max: 4, cost: [0, 100, 350, 900], need: [0, 0, 1, 2], mul: [1, 1.5, 2, 3],
    text: (l) => `Saplings grow ${[1, 1.5, 2, 3][l - 1]}x as fast` },
];
const UP = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export const BUY = [
  { id: 'sapling', item: b(B.SAPLING), n: 1, price: 12 },
  { id: 'loam', item: b(B.LOAM), n: 8, price: 16 },
  { id: 'turf', item: b(B.TURF), n: 4, price: 20 },
  { id: 'sand', item: b(B.SAND), n: 8, price: 24 },
  { id: 'moss', item: b(B.MOSS), n: 4, price: 20 },
  { id: 'water', item: b(B.WATER), n: 1, price: 30 },
  { id: 'ice', item: b(B.ICE), n: 4, price: 16 },
  { id: 'glass', item: b(B.GLASS), n: 8, price: 30 },
  { id: 'lantern', item: b(B.LANTERN), n: 2, price: 40 },
  { id: 'melon', item: b(B.MELON), n: 1, price: 40 },
  { id: 'pumpkin', item: b(B.PUMPKIN), n: 1, price: 30 },
  { id: 'bread', item: 'bread', n: 4, price: 16 },
  { id: 'apple', item: 'apple', n: 4, price: 16 },
  { id: 'iron', item: 'iron_ingot', n: 4, price: 90, rarity: 'rare' },
  { id: 'pad', item: b(B.JUMP_PAD), n: 1, price: 120, rarity: 'rare' },
  { id: 'obsidian', item: b(B.OBSIDIAN), n: 2, price: 150, rarity: 'rare' },
  { id: 'diamond', item: 'diamond', n: 1, price: 350, rarity: 'epic' },
  { id: 'gen', item: b(B.COBBLE_GEN), n: 1, price: 600, rarity: 'epic', desc: 'Another Cobble Generator: place it anywhere on your island.' },
  { id: 'cow', mob: 'cow', name: 'Cow', icon: 'raw_meat', price: 100, desc: 'A cow comes to live on your island. Drops meat.' },
  { id: 'sheep', mob: 'sheep', name: 'Sheep', icon: b(B.FLUFF + 5), price: 90, desc: 'A sheep comes to live on your island. Drops wool and meat.' },
  { id: 'hog', mob: 'hog', name: 'Hog', icon: 'steak', price: 80, desc: 'A hog comes to live on your island. Drops meat.' },
  { id: 'chicken', mob: 'chicken', name: 'Chicken', icon: 'bread', price: 50, desc: 'A chicken comes to live on your island.' },
];
const BUYS = Object.fromEntries(BUY.map((e) => [e.id, e]));

// Island coins per item sold.
export const SELL = [
  [b(B.COBBLE), 0.25], [b(B.STONE), 0.5], ['coal', 2], ['iron_ingot', 6], ['gold', 10], ['diamond', 40], ['emerald', 60],
  [b(B.QUARTZ), 3], [b(B.OAK_LOG), 1], [b(B.LOG), 1], [b(B.JUNGLE_LOG), 1], [b(B.LOG_DARK), 1], [b(B.SAND), 0.5], [b(B.GLASS), 1],
  ['melon_slice', 0.5], [b(B.MELON), 4], [b(B.PUMPKIN), 3], ['apple', 2], ['raw_meat', 1.5], ['steak', 3], [b(B.FLUFF + 5), 2], ['bone', 1],
];
const SELLS = new Map(SELL);

// Island level points per block (solid blocks are 1 unless listed).
const VALUE = new Map([
  [B.OAK_LEAF, 0], [B.LEAF, 0], [B.LEAF_AUTUMN, 0], [B.JUNGLE_LEAF, 0], [B.STONE, 2], [B.GLASS, 2], [B.PANE, 1],
  [B.STONE_TILES, 3], [B.POLISHED, 3], [B.BRICKS, 3], [B.QUARTZ, 4], [B.LAMP, 6], [B.LANTERN, 5], [B.LANTERN_HANG, 5],
  [B.TABLE, 4], [B.CHAIR, 4], [B.BARREL, 4], [B.BOOKSHELF, 5], [B.CRAFTING, 3], [B.FURNACE, 4], [B.CHEST_SMALL, 4],
  [B.GOLD_BLOCK, 40], [B.DIAMOND_BLOCK, 100], [B.OBSIDIAN, 15], [B.COBBLE_GEN, 25], [B.JUMP_PAD, 10], [B.IRON_BARS, 2],
  [B.YELLOW_TRIM, 0], [B.CHEST, 0],
]);
const pointsOf = (id) => {
  if (!id) return 0;
  const v = VALUE.get(id) ?? VALUE.get(BLOCKS[id]?.variantOf);
  if (v !== undefined) return v;
  const bl = BLOCKS[id];
  return bl?.solid || bl?.render === 'cross' ? 1 : 0;
};
const needFor = (lvl) => 50 * lvl * (lvl + 1);      // points to reach island level lvl

function scanPoints(w, radius) {
  let pts = 0;
  const r = Math.min(radius + 4, SX / 2 - 1);
  for (let y = 4; y < SY; y++) for (let z = C - r; z <= C + r; z++) {
    const row = (y * w.sz + z) * w.sx;
    for (let x = C - r; x <= C + r; x++) { const id = w.data[row + x]; if (id) pts += pointsOf(id); }
  }
  return Math.floor(pts);
}

// ------------------------------------------------------------ the island

function buildIsland(w) {
  const r = mulberry32(5150);         // fixed: a saved world needs the same base every time
  const L = [];
  for (let x = 62; x <= 67; x++) for (let z = 62; z <= 64; z++) L.push([x, z]);
  for (let x = 62; x <= 64; x++) for (let z = 65; z <= 70; z++) L.push([x, z]);
  for (const [x, z] of L) {
    w.put(x, TOP, z, B.TURF);
    w.put(x, TOP - 1, z, B.LOAM);
    w.put(x, TOP - 2, z, B.LOAM);
    if (r() < 0.55) w.put(x, TOP - 3, z, r() < 0.5 ? B.STONE : B.LOAM);
    if (r() < 0.2) w.put(x, TOP - 4, z, B.STONE);
  }
  // Inner corner: the Cobble Generator on a stone ledge.
  w.put(GEN0.x, TOP - 1, GEN0.z, B.STONE);
  w.put(GEN0.x, TOP - 2, GEN0.z, B.STONE);
  w.put(GEN0.x, GEN0.y, GEN0.z, B.COBBLE_GEN);
  w.put(GEN0.x, GEN0.y + 1, GEN0.z, B.COBBLE);
  // The tree.
  const tx = 66, tz = 63;
  for (let i = 1; i <= 5; i++) w.put(tx, TOP + i, tz, B.OAK_LOG);
  for (let dy = 3; dy <= 6; dy++) {
    const rr = dy >= 5 ? 1 : 2;
    for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      if (Math.abs(dx) === rr && Math.abs(dz) === rr && (dy >= 5 || r() < 0.5)) continue;
      if (!w.get(tx + dx, TOP + dy, tz + dz)) w.put(tx + dx, TOP + dy, tz + dz, B.OAK_LEAF);
    }
  }
  w.put(tx, TOP + 6, tz, B.OAK_LEAF);
  // Starter chest + a few flowers.
  w.put(STARTER.x, STARTER.y, STARTER.z, B.CHEST_SMALL);
  w.put(62, TOP + 1, 67, B.FLOWER_YELLOW);
  w.put(64, TOP + 1, 62, B.TALL_GRASS);
  w.put(67, TOP + 1, 64, B.FLOWER_RED);
  // Trading post: tiles, a gold pedestal with the shop chest, lantern posts.
  for (let x = 58; x <= 61; x++) for (let z = 62; z <= 64; z++) {
    w.put(x, TOP, z, x === 58 || z !== 63 ? B.YELLOW_TRIM : B.STONE_TILES);
    w.put(x, TOP - 1, z, B.PLANKS_DARK);
  }
  w.put(59, TOP - 2, 63, B.LOG_DARK); w.put(60, TOP - 2, 63, B.LOG_DARK); w.put(59, TOP - 3, 63, B.LOG_DARK);
  w.put(SHOP.x, SHOP.y - 1, SHOP.z, B.GOLD_BLOCK);
  w.put(SHOP.x, SHOP.y, SHOP.z, B.CHEST_SMALL);
  for (const z of [62, 64]) { w.put(58, TOP + 1, z, B.FENCE); w.put(58, TOP + 2, z, B.LANTERN); }
  // The sand isle out east: a cactus and a second chest.
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const d = Math.hypot(dx, dz);
    if (d > 2.3) continue;
    w.put(88 + dx, TOP - 1, 52 + dz, B.SAND);
    w.put(88 + dx, TOP - 2, 52 + dz, B.SANDSTONE);
    if (d < 1.5) w.put(88 + dx, TOP - 3, 52 + dz, B.SANDSTONE);
  }
  w.put(89, TOP, 51, B.CACTUS); w.put(89, TOP + 1, 51, B.CACTUS);
  w.put(SANDBOX.x, SANDBOX.y, SANDBOX.z, B.CHEST_SMALL);
  w.put(88, TOP, 53, B.DEAD_BUSH);
}

const STARTER_LOOT = () => {
  const s = new Array(27).fill(null);
  s[11] = { id: b(B.SAPLING), count: 2 };
  s[12] = { id: 'bread', count: 5 };
  s[13] = { id: 'apple', count: 2 };
  s[14] = { id: b(B.LOAM), count: 4 };
  s[15] = { id: 'melon_slice', count: 3 };
  return s;
};
const SAND_LOOT = () => {
  const s = new Array(27).fill(null);
  s[10] = { id: b(B.SAND), count: 8 };
  s[12] = { id: b(B.MELON), count: 1 };
  s[13] = { id: b(B.PUMPKIN), count: 1 };
  s[14] = { id: b(B.ICE), count: 2 };
  s[16] = { id: b(B.SAPLING), count: 1 };
  return s;
};

// ------------------------------------------------------------ helpers

const humans = (g) => [...g.actors.values()].filter((a) => a.human);
const lvlOf = (g, id) => (g.role === 'client' ? g.hudData?.sb?.up?.[id] : g.data?.up?.[id]) ?? 1;
const coinsTxt = (n) => `${Math.floor(n).toLocaleString()}`;
const borderOf = (lvl) => UP.border.radius[Math.max(0, Math.min(3, lvl - 1))];
const nameOf = (id) => getItem(id)?.name ?? id;

// What clients know (from hud data); the host reads its own state.
function sbState(g) {
  if (g.role === 'client') return g.hudData?.sb ?? { coins: 0, level: 0, up: {} };
  const d = g.data;
  return d ? { coins: d.coins, level: d.level, up: d.up } : { coins: 0, level: 0, up: {} };
}

function addCoins(g, n, by) {
  g.data.coins += n;
  if (by) g.fxAll({ k: 'sound', name: 'coin', at: { x: by.pos.x, y: by.pos.y, z: by.pos.z }, r: 10 });
}

// The floating "ISLAND SHOP" sign (every machine; just a sprite).
const signs = new WeakMap();
async function addSign(g) {
  if (typeof document === 'undefined' || !g.scene) return;
  try {
    const { makeLabel } = await import('../engine/render/models.js');
    if (g.disposed) return;
    const lab = makeLabel([{ text: 'ISLAND SHOP', color: '#ffd23f', size: 40 }, { text: 'right-click the chest', color: '#ffffff', size: 22, weight: 600 }], { scale: 1.1 });
    lab.sprite.position.set(SHOP.x + 0.5, SHOP.y + 2.1, SHOP.z + 0.5);
    g.scene.add(lab.sprite);
    signs.set(g, lab.sprite);
  } catch (e) { console.warn('[skyblock] sign', e); }
}

// ------------------------------------------------------------ the mode

export default {
  id: 'skyblock',
  name: 'Sky Block',
  world: { size: [SX, SY, SX], sky: 'day', fog: [80, 220] },
  // Real players per island: 4 (one small shared island and shop).
  players: 4,
  maxHumans: 4,
  bots: false,
  music: 'island',
  persist: true,
  directDrops: true,
  rules: { build: true, breakAll: true, breakPlaced: true, pvp: false, fall: true, hunger: true, respawn: 40, voidY: VOID_Y, armorSlots: true, regen: true, lateJoin: true, keepInventory: true, dropOnDeath: false },
  recipes: RECIPES,

  generate(w, rand, ctx = {}) {
    void rand;
    buildIsland(w);
    const basePts = scanPoints(w, 40);
    const g = ctx.game;
    if (g) {
      installCrafting(g);
      addSign(g);
      if (g.role !== 'client') restoreChests(g, ctx.save?.chests);
    }
    const spawn = { x: 63.5, y: TOP + 1, z: 63.5, yaw: Math.PI * 0.75 };
    return { spawns: [spawn], lobby: spawn, voidY: VOID_Y, basePts };
  },

  setup(g) {
    const s = g.saveData?.v ? g.saveData : null;
    g.data = {
      coins: s?.coins ?? 25, up: { tier: 1, speed: 1, border: 1, growth: 1, ...(s?.up ?? {}) },
      level: s?.level ?? 0, pts: 0, gens: (s?.gens ?? [key(GEN0.x, GEN0.y, GEN0.z)]).slice(), regen: new Map(),
      saplings: (s?.saplings ?? []).map((x) => ({ ...x })), invs: s?.invs ?? {}, mobs: s?.mobs ?? [],
    };
    if (!s) {
      g.chests.set(key(STARTER.x, STARTER.y, STARTER.z), STARTER_LOOT());
      g.chests.set(key(SANDBOX.x, SANDBOX.y, SANDBOX.z), SAND_LOOT());
    } else if (!s.saplings) findSaplings(g, g.data.saplings, C - 62, 4, C - 62, C + 62, SY - 1, C + 62, SAPLING_T);
    // Animals come back where they were.
    for (const m of g.data.mobs) if (m?.kind && Number.isFinite(m.x)) g.spawnMob(m.kind, m.x, m.y + 0.05, m.z);
    g.data.mobs = [];
    this.recount(g, true);
    for (const a of humans(g)) this.onJoin(g, a, true);
    if (s) g.title(null, 'WELCOME BACK', `Island level ${g.data.level} · ${coinsTxt(g.data.coins)} island coins`, 3, '#3fd6a0');
    else g.title(null, 'SKY BLOCK', 'Mine the cobble generator · sell at the Island Shop', 4, '#3fd6a0');
    g.action(null, 'The <b>Cobble Generator</b> makes cobble forever · <b>right-click</b> the gold chest to trade · <b>E</b> to craft', 7);
  },

  onJoin(g, a, fromSetup = false) {
    if (!a.human) return;
    restoreInventory(g, a, g.data?.invs);
    const sp = this.spawnPoint(g, a);
    g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
    if (!fromSetup) g.title(a, 'SKY BLOCK', 'You share this island with its owner', 3, '#3fd6a0');
  },

  onLeave(g, a) {
    if (a.human && a.inv && g.data) g.data.invs = { ...g.data.invs, [invKey(g, a)]: invState(a) };
  },

  spawnPoint(g) {
    const w = g.world;
    // Spawn on the island: the first clear spot above the spawn column.
    for (const [x, z] of [[63, 63], [62, 62], [64, 64], [63, 66], [65, 63]]) {
      for (let y = TOP + 1; y < SY - 2; y++) {
        const below = BLOCKS[w.get(x, y - 1, z)];
        if (below.solid && !below.liquid && !BLOCKS[w.get(x, y, z)].solid && !BLOCKS[w.get(x, y + 1, z)].solid) return { x: x + 0.5, y, z: z + 0.5, yaw: Math.PI * 0.75 };
      }
    }
    return { x: 63.5, y: TOP + 1, z: 63.5, yaw: Math.PI * 0.75 };
  },
  joinSpawn(g, a) { return this.spawnPoint(g, a); },

  tick(g) {
    const d = g.data;
    if (!d) return;
    // Cobble comes back on every generator.
    for (const [k, t] of d.regen) {
      if (t > 1) { d.regen.set(k, t - 1); continue; }
      d.regen.delete(k);
      const [x, y, z] = unkey(k);
      if (g.world.get(x, y - 1, z) !== B.COBBLE_GEN) continue;
      const cur = g.world.get(x, y, z);
      if (cur !== B.AIR && BLOCKS[cur].render !== 'cross') continue;
      setBlock(g, x, y, z, weighted(TIER_ORES[lvlOf(g, 'tier') - 1]));
      liftOut(g, x, y, z);
      g.fxAll({ k: 'burst', x: x + 0.5, y: y + 0.5, z: z + 0.5, rgb: [180, 180, 190], n: 5, o: { spread: 0.5, speed: 1.5 } });
    }
    if (g.tickN % TPS === 0) {
      saplingTick(g, d.saplings, UP.growth.mul[lvlOf(g, 'growth') - 1]);
      for (const k of d.gens) {
        const [x, y, z] = unkey(k);
        if (g.world.get(x, y, z) !== B.COBBLE_GEN) { d.gens = d.gens.filter((q) => q !== k); continue; }
        const above = key(x, y + 1, z);
        if (g.world.get(x, y + 1, z) === B.AIR && !d.regen.has(above)) d.regen.set(above, this.genDelay(g));
      }
    }
    if (g.tickN % (5 * TPS) === 0) this.recount(g);
  },

  genDelay(g) { return UP.speed.delay[lvlOf(g, 'speed') - 1]; },

  // Island level from every block on the island.
  recount(g, quiet = false) {
    const d = g.data;
    d.pts = Math.max(0, scanPoints(g.world, borderOf(lvlOf(g, 'border'))) - (g.map.basePts ?? 0));
    let lvl = 0;
    while (d.pts >= needFor(lvl + 1)) lvl++;
    if (lvl > d.level && !quiet) {
      const gained = [];
      for (let l = d.level + 1; l <= lvl; l++) gained.push(l);
      const prize = gained.reduce((n, l) => n + 40 * l, 0);
      d.coins += prize;
      g.title(null, `ISLAND LEVEL ${lvl}!`, `+${prize} island coins`, 3, '#3fd6a0');
      g.sound('levelup');
      g.systemChat(`Your island reached <b style="color:#3fd6a0">level ${lvl}</b> · +${prize} island coins`);
      for (const a of humans(g)) g.fxAll({ k: 'burst', x: a.pos.x, y: a.pos.y + 1.5, z: a.pos.z, rgb: [63, 214, 160], n: 40, o: { spread: 1, speed: 5 } });
    }
    d.level = Math.max(d.level, lvl);
  },

  canBuild(g, a, x, y, z) {
    const r = borderOf(lvlOf(g, 'border'));
    if (Math.hypot(x + 0.5 - C, z + 0.5 - C) > r) {
      if (a === g.me || !a.peer) g.playFx({ k: 'action', html: `That's past your <b>island border</b> (${r} blocks) · upgrade it at the shop`, sec: 2 });
      return false;
    }
    return y > VOID_Y + 4;
  },

  canBreak(g, a, x, y, z, id) {
    if (x === SHOP.x && z === SHOP.z && (y === SHOP.y || y === SHOP.y - 1)) return false;
    if (id === B.BEDROCK || id === B.BARRIER) return false;
    return Number.isFinite(BLOCKS[id]?.hardness);
  },

  onBreak(g, a, x, y, z, id) {
    if (g.role === 'client') return;
    const d = g.data;
    if (id === B.CHEST_SMALL || id === B.CHEST) spillChest(g, a, x, y, z);
    if (g.world.get(x, y - 1, z) === B.COBBLE_GEN) d.regen.set(key(x, y, z), this.genDelay(g));
    if (id === B.COBBLE_GEN) { const k = key(x, y, z); d.gens = d.gens.filter((q) => q !== k); d.regen.delete(key(x, y + 1, z)); }
  },

  onPlace(g, a, x, y, z, id) {
    if (g.role === 'client') return;
    const d = g.data;
    if (id === B.COBBLE_GEN) {
      const k = key(x, y, z);
      if (!d.gens.includes(k)) d.gens.push(k);
      if (g.world.get(x, y + 1, z) === B.AIR) d.regen.set(key(x, y + 1, z), this.genDelay(g));
      g.action(a, 'Generator placed · cobble will appear on top of it', 2.5);
    }
    if (id === B.SAPLING) {
      if (SOIL.has(g.world.get(x, y - 1, z))) plantSapling(g, d.saplings, x, y, z, SAPLING_T + Math.floor(Math.random() * 20 * TPS));
      else {
        setBlock(g, x, y, z, B.AIR);
        g.give(a, b(B.SAPLING), 1);
        g.action(a, 'Saplings need <b>grass, loam, moss or mud</b> under them', 2.5);
      }
    }
  },

  // Right-click: the shop chest opens the Island Shop, other chests open.
  // Crafting tables and furnaces open the crafting menu (their recipes
  // unlock while you stand next to one).
  interactHint(g, a, t) { return t.id === B.CRAFTING ? 'craft' : t.id === B.FURNACE ? 'use furnace' : undefined; },

  onInteract(g, a, t) {
    if ((t.id === B.CRAFTING || t.id === B.FURNACE) && a === g.me && !a.input.sneak) { g.openInventory(); return true; }
    if (t.x === SHOP.x && t.y === SHOP.y && t.z === SHOP.z) {
      a.data.shopUntil = performance.now() + 4000;
      const ui = g.ingame;
      if (ui?.openMenu) { ui.tab = 'shop'; if (ui.sub) ui.sub.shop = ui.sub.shop ?? 'buy'; ui.openMenu(); }
      else g.playFx({ k: 'action', html: 'Press <b>B</b> to trade', sec: 2 });
      g.sound('click');
      return true;
    }
    if (t.id === B.CHEST_SMALL && !a.input.sneak) { g.openChest(t.x, t.y, t.z); return true; }
    return false;
  },

  dropOf(g, id) {
    if (id === B.OAK_LEAF || id === B.LEAF || id === B.LEAF_AUTUMN || id === B.JUNGLE_LEAF) {
      const r = Math.random();
      return r < 0.12 ? b(B.SAPLING) : r < 0.18 ? 'apple' : r < 0.24 ? 'stick' : undefined;
    }
    if (id === B.CHEST) return b(B.CHEST_SMALL);
    return undefined;
  },

  fillChest() { return new Array(27).fill(null); },

  onDeath(g, t, by, cause) {
    if (t.mob) return {};
    if (t.human) g.title(t, cause === 'void' ? 'YOU FELL' : 'YOU DIED', `Your things are safe · back to the island`, 2, '#ff8a6a');
    return { respawn: 40 };
  },

  // ---------------------------------------------------------------- Island Shop (B menu contract)

  shop(g, a) {
    const me = a ?? g.me;
    if (!me) return null;
    const near = Math.hypot(me.pos.x - SHOP.x - 0.5, me.pos.z - SHOP.z - 0.5) < 7 && Math.abs(me.pos.y - SHOP.y) < 6;
    if (!near && !((me.data.shopUntil ?? 0) > performance.now())) return null;
    const st = sbState(g);
    const coins = st.coins ?? 0;
    const note = `Island coins <b>${coinsTxt(coins)}</b> · island level <b>${st.level ?? 0}</b>`;
    const buy = BUY.map((e) => ({
      id: e.id, name: e.mob ? e.name : `${nameOf(e.item)}${e.n > 1 ? ` x${e.n}` : ''}`, icon: e.icon ?? e.item, rarity: e.rarity ?? 'common', level: 0,
      owned: false, price: e.price, currency: 'island', desc: e.desc ?? `${e.n > 1 ? `${e.n} of them` : 'One'} for ${e.price} island coins. You have ${coinsTxt(coins)}.`,
    }));
    const inv = g.me.inv;
    const sell = SELL.filter(([id]) => inv.count(id) > 0).map(([id, price]) => {
      const have = inv.count(id);
      const earn = Math.floor(have * price);
      return { id, name: nameOf(id), icon: id, rarity: price >= 10 ? 'epic' : price >= 2 ? 'rare' : 'common', level: 0, owned: true, tag: `x${have}`,
        verb: earn > 0 ? `SELL ALL · +${earn}` : `NEED ${Math.ceil(1 / price)}`, desc: `${price < 1 ? `${Math.round(1 / price)} for 1 island coin` : `${price} island coins each`}. You have ${have}: sells for ${earn}.` };
    });
    const ups = UPGRADES.map((u) => {
      const lvl = st.up?.[u.id] ?? 1;
      const maxed = lvl >= u.max;
      const need = maxed ? 0 : u.need[lvl];
      return {
        id: u.id, name: `${u.name} ${maxed ? 'MAX' : `${lvl + 1}`}`, icon: u.icon, rarity: ['common', 'rare', 'epic', 'legendary', 'legendary'][lvl - 1] ?? 'common', level: 0,
        owned: maxed, selected: maxed, doneText: 'MAXED', price: maxed ? 0 : u.cost[lvl], currency: 'island',
        desc: `Now: ${u.text(lvl)}.${maxed ? '' : ` Next: ${u.text(lvl + 1)}.${need ? ` Needs island level ${need}.` : ''}`}`,
      };
    });
    return {
      title: 'Island Shop',
      tabs: [
        { id: 'buy', title: 'Buy', items: buy, note },
        { id: 'sell', title: 'Sell', items: sell, note: sell.length ? note : `${note} · nothing to sell yet: mine cobble, grow trees, farm` },
        { id: 'up', title: 'Upgrades', items: ups, note },
      ],
      select: (gg, aa, tab, id) => this.select(gg ?? g, aa ?? g.me, tab, id),
    };
  },

  select(g, a, tab, id) {
    const st = sbState(g);
    if (tab === 'sell') {
      const price = SELLS.get(id);
      const inv = g.me.inv;
      const have = inv.count(id);
      if (!price || !have) return { ok: false, msg: 'You have none of that' };
      const earn = Math.floor(have * price);
      if (earn < 1) return { ok: false, msg: `Sell at least ${Math.ceil(1 / price)} at a time` };
      const n = Math.min(have, Math.ceil(earn / price - 1e-9));
      inv.remove(id, n);
      g.hud?.setHotbar?.(inv);
      if (g.role === 'client') g.net.send({ t: 'act', kind: 'sb-sell', item: id, n });
      else addCoins(g, earn, g.me);
      return { ok: true, msg: `Sold ${n} ${nameOf(id)} for ${earn} island coins` };
    }
    if (tab === 'buy') {
      const e = BUYS[id];
      if (!e) return false;
      if ((st.coins ?? 0) < e.price) return { ok: false, msg: `Not enough island coins (${e.price} needed)` };
      if (g.role === 'client') { g.net.send({ t: 'act', kind: 'sb-buy', id }); return { ok: true, msg: `Bought ${e.mob ? `a ${e.name}` : nameOf(e.item)}` }; }
      return this.buy(g, g.me, id);
    }
    if (tab === 'up') {
      const u = UP[id];
      const lvl = st.up?.[id] ?? 1;
      if (!u || lvl >= u.max) return { ok: false, msg: 'Already maxed' };
      if ((st.level ?? 0) < u.need[lvl]) return { ok: false, msg: `Needs island level ${u.need[lvl]}` };
      if ((st.coins ?? 0) < u.cost[lvl]) return { ok: false, msg: `Not enough island coins (${u.cost[lvl]} needed)` };
      if (g.role === 'client') { g.net.send({ t: 'act', kind: 'sb-up', id }); return { ok: true, msg: `${u.name} upgraded` }; }
      return this.upgrade(g, g.me, id);
    }
    return false;
  },

  // Host side of the shop.
  buy(g, a, id) {
    const d = g.data, e = BUYS[id];
    if (!d || !e) return false;
    if (d.coins < e.price) { if (a !== g.me) g.action(a, 'Not enough island coins', 2); return { ok: false, msg: 'Not enough island coins' }; }
    d.coins -= e.price;
    if (e.mob) {
      const p = this.spawnPoint(g, a);
      g.spawnMob(e.mob, p.x + (Math.random() - 0.5), p.y + 0.1, p.z + (Math.random() - 0.5));
      g.fxAll({ k: 'burst', x: p.x, y: p.y + 1, z: p.z, rgb: [255, 255, 255], n: 20, o: { spread: 0.6, speed: 3 } });
    } else {
      const left = g.give(a, e.item, e.n);
      if (left) g.spawnDrop(e.item, left, a.pos.x, a.pos.y + 1, a.pos.z);
    }
    g.fxAll({ k: 'sound', name: 'coin', at: { x: a.pos.x, y: a.pos.y, z: a.pos.z }, r: 10 });
    const msg = `Bought ${e.mob ? `a ${e.name} (it's by the spawn)` : `${e.n > 1 ? `${e.n} ` : ''}${nameOf(e.item)}`}`;
    if (a !== g.me) g.action(a, msg, 2);
    return { ok: true, msg };
  },

  upgrade(g, a, id) {
    const d = g.data, u = UP[id];
    if (!d || !u) return false;
    const lvl = d.up[id] ?? 1;
    if (lvl >= u.max) return { ok: false, msg: 'Already maxed' };
    if (d.level < u.need[lvl]) return { ok: false, msg: `Needs island level ${u.need[lvl]}` };
    if (d.coins < u.cost[lvl]) return { ok: false, msg: 'Not enough island coins' };
    d.coins -= u.cost[lvl];
    d.up[id] = lvl + 1;
    g.title(null, `${u.name.toUpperCase()} ${lvl + 1}`, u.text(lvl + 1), 2.5, '#ffd23f');
    g.sound('levelup');
    return { ok: true, msg: `${u.name} is now level ${lvl + 1}` };
  },

  onAction(g, a, m) {
    const d = g.data;
    if (!d) return;
    if (m.kind === 'sb-sell') {
      const price = SELLS.get(m.item);
      const n = Math.max(0, Math.min(36 * 64, m.n | 0));
      if (price && n) addCoins(g, Math.floor(n * price), a);
    } else if (m.kind === 'sb-buy') this.buy(g, a, m.id);
    else if (m.kind === 'sb-up') { const r = this.upgrade(g, a, m.id); if (r && r.ok === false) g.action(a, r.msg, 2); }
  },

  // ---------------------------------------------------------------- HUD

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    void a;
    const need0 = needFor(d.level), need1 = needFor(d.level + 1);
    return {
      boss: { name: `ISLAND LEVEL ${d.level} · ${d.pts} / ${need1} POINTS`, frac: (d.pts - need0) / Math.max(1, need1 - need0) },
      sb: { coins: d.coins, level: d.level, up: { ...d.up } },
      board: {
        title: 'SKY BLOCK',
        rows: [
          `Island level <b style="color:#3fd6a0">${d.level}</b>`,
          `Island coins <b style="color:#ffd23f">${coinsTxt(d.coins)}</b>`,
          `Generator <b>Tier ${d.up.tier}</b>`,
          `Border <b>${borderOf(d.up.border)}</b>`,
          `Trees growing <b>${d.saplings.length}</b>`,
        ],
      },
    };
  },

  save(g) {
    const d = g.data;
    if (!d) return g.saveData?.v ? { ...g.saveData, edits: undefined } : {};
    d.invs = saveInventories(g, d.invs);
    const mobs = [...g.actors.values()].filter((m) => m.mob && m.alive && m.def?.passive).slice(0, 24)
      .map((m) => ({ kind: m.mob, x: +m.pos.x.toFixed(2), y: +m.pos.y.toFixed(2), z: +m.pos.z.toFixed(2) }));
    return {
      v: 1, coins: d.coins, up: { ...d.up }, level: d.level, gens: d.gens.slice(), saplings: d.saplings.map((s) => ({ ...s })),
      invs: d.invs, chests: saveChests(g), mobs,
    };
  },

  dispose(g) {
    const s = signs.get(g);
    if (s) { g.scene?.remove(s); s.material?.map?.dispose(); s.material?.dispose(); }
  },
};
