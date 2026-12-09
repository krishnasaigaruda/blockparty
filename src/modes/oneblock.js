// ONE BLOCK: you start on a single magic block floating in the void. Mine it
// and it comes straight back as something new, drawn from the current phase
// (Plains, Underground, Ocean, Jungle, The Deep, Sky). Every phase has its own
// blocks, loot chests and creatures; finish all six and the cycle starts over
// on a new lap. Build your island out from the block with what it gives you.
// The world, your inventory, chests and progress are saved (persist).
import { B, BLOCKS } from '../engine/world/blocks.js';
import { TPS } from '../engine/game/rules.js';
import {
  RECIPES, installCrafting, setBlock, liftOut, key, SOIL, plantSapling, saplingTick, findSaplings,
  saveInventories, restoreInventory, saveChests, restoreChests, spillChest, weighted, rollLoot, invState, invKey,
} from './recipes.js';

const SIZE = 96;
const M = { x: 48, y: 48, z: 48 };          // the magic block
const MKEY = key(M.x, M.y, M.z);
const VOID_Y = 6;
const SAPLING_T = 40 * TPS;                 // a sapling grows in ~40 s
const MAX_MOBS = 6;
const b = (id) => `block:${id}`;

// ------------------------------------------------------------ phases

export const PHASES = [
  {
    id: 'plains', name: 'Plains', len: 70, color: '#7ed957', rgb: [126, 217, 87], tip: 'Chop logs into planks · a <b>Crafting Table</b> unlocks tools',
    blocks: [[B.TURF, 30], [B.LOAM, 16], [B.OAK_LOG, 18], [B.LOG, 6], [B.OAK_LEAF, 6], [B.HAY, 3], [B.MELON, 2], [B.PUMPKIN, 2], [B.SAND, 3], [B.MOSS, 2]],
    mobs: [['cow', 1], ['sheep', 1], ['chicken', 1], ['hog', 1]], mobChance: 0.035, chestChance: 0.03,
    loot: [[b(B.SAPLING), 1, 2, 8], ['apple', 1, 3, 6], ['bread', 1, 3, 6], ['wood_pickaxe', 1, 1, 3], ['stick', 2, 6, 4], [b(B.PLANKS), 4, 12, 5],
      ['melon_slice', 2, 5, 4], [b(B.LOAM), 4, 8, 4], [b(B.TURF), 2, 4, 3], [b(B.CRAFTING), 1, 1, 2], [b(B.FLOWER_RED), 1, 2, 2], [b(B.FLOWER_YELLOW), 1, 2, 2]],
  },
  {
    id: 'underground', name: 'Underground', len: 120, color: '#ffa94a', rgb: [255, 169, 74], tip: 'Stone and ores need a <b>pickaxe</b> · make one at a Crafting Table (<b>E</b>)',
    blocks: [[B.STONE, 34], [B.COAL_ORE, 12], [B.IRON_ORE, 8], [B.GOLD_ORE, 2], [B.GRAVEL, 8], [B.LOAM, 6], [B.SLATE, 6], [B.DARK_STONE, 4], [B.DIAMOND_ORE, 0.6], [B.COBBLE, 4]],
    mobs: [['zombie', 2], ['spider', 1], ['skeleton', 1]], mobChance: 0.03, chestChance: 0.03,
    loot: [['coal', 2, 6, 6], ['iron_ingot', 1, 3, 4], ['stone_pickaxe', 1, 1, 3], ['stone_sword', 1, 1, 2], [b(B.COBBLE), 8, 16, 5], [b(B.FURNACE), 1, 1, 2],
      ['bread', 1, 3, 4], [b(B.LANTERN_HANG), 1, 2, 2], ['stick', 2, 4, 3], [b(B.RAIL), 2, 6, 2], ['steak', 1, 2, 2]],
  },
  {
    id: 'ocean', name: 'Ocean', len: 130, color: '#3fb8ff', rgb: [63, 184, 255], tip: 'Smelt <b>sand into glass</b> at a Furnace · cook meat there too',
    blocks: [[B.SAND, 26], [B.SANDSTONE, 14], [B.GRAVEL, 8], [B.ICE, 5], [B.PRISM, 4], [B.MOSS, 6], [B.STONE, 8], [B.CLAY + 4, 4], [B.QUARTZ, 2], [B.LAMP, 1]],
    mobs: [['bigslime', 2], ['chicken', 1]], mobChance: 0.03, chestChance: 0.035,
    loot: [[b(B.SAND), 8, 16, 5], [b(B.GLASS), 4, 8, 4], [b(B.PRISM), 2, 4, 3], ['raw_meat', 2, 4, 4], [b(B.ICE), 2, 4, 3], ['emerald', 1, 1, 2],
      [b(B.SAPLING), 1, 1, 2], [b(B.WATER), 1, 2, 2], [b(B.CLAY + 4), 4, 8, 3], ['iron_ingot', 1, 2, 3]],
  },
  {
    id: 'jungle', name: 'Jungle', len: 150, color: '#3fd65a', rgb: [63, 214, 90], tip: 'Saplings planted on <b>moss or mud</b> grow into jungle trees',
    blocks: [[B.JUNGLE_LOG, 24], [B.JUNGLE_LEAF, 10], [B.MOSS, 12], [B.MUD, 12], [B.TURF, 8], [B.MELON, 6], [B.PUMPKIN, 4], [B.BRICKS_MOSSY, 4], [B.GREEN_PLANKS, 3], [B.BOOKSHELF, 2]],
    mobs: [['compy', 2], ['hog', 1], ['chicken', 1]], mobChance: 0.04, chestChance: 0.035,
    loot: [[b(B.SAPLING), 1, 3, 6], ['melon_slice', 3, 8, 4], [b(B.MELON), 1, 1, 2], [b(B.JUNGLE_LOG), 4, 8, 4], ['apple', 1, 3, 4], ['golden_apple', 1, 1, 1],
      ['bone', 1, 3, 3], [b(B.MOSS), 2, 6, 3], ['iron_axe', 1, 1, 1], [b(B.HEDGE), 2, 6, 2], ['gold', 1, 3, 2]],
  },
  {
    id: 'deep', name: 'The Deep', len: 180, color: '#b08aff', rgb: [176, 138, 255], tip: 'Gold, diamonds and emeralds need an <b>iron pickaxe</b> · monsters climb out, keep a sword',
    blocks: [[B.DARK_STONE, 18], [B.STONE, 12], [B.SLATE, 10], [B.IRON_ORE, 10], [B.GOLD_ORE, 8], [B.DIAMOND_ORE, 4], [B.EMERALD_ORE, 3], [B.COAL_ORE, 8], [B.MOON, 6], [B.BRICKS_MOSSY, 3]],
    mobs: [['zombie', 2], ['skeleton', 2], ['mummy', 1], ['boomer', 1], ['spider', 1]], mobChance: 0.045, chestChance: 0.03,
    loot: [['iron_ingot', 2, 5, 5], ['gold', 2, 4, 4], ['diamond', 1, 2, 3], ['iron_pickaxe', 1, 1, 2], ['iron_sword', 1, 1, 2], ['iron_helmet', 1, 1, 1],
      ['iron_chestplate', 1, 1, 1], ['iron_leggings', 1, 1, 1], ['iron_boots', 1, 1, 1], ['emerald', 1, 2, 2], [b(B.OBSIDIAN), 1, 2, 2], ['golden_apple', 1, 1, 2]],
  },
  {
    id: 'sky', name: 'Sky', len: 200, color: '#ffe14a', rgb: [255, 225, 74], tip: 'The last phase · finish it and the block starts a new lap',
    blocks: [[B.QUARTZ, 16], [B.WHITE_BRICKS, 10], [B.LAVENDER_BRICKS, 10], [B.SNOW, 10], [B.ICE, 4], [B.PRISM, 6], [B.GLASS, 4], [B.MOON, 8], [B.LAMP, 4], [B.GOLD_BLOCK, 1.5], [B.DIAMOND_BLOCK, 0.5], [B.CLAY + 5, 6], [B.FLUFF + 5, 8]],
    mobs: [['ptero', 2], ['chicken', 1]], mobChance: 0.03, chestChance: 0.04,
    loot: [['diamond', 1, 3, 4], [b(B.GOLD_BLOCK), 1, 1, 2], ['diamond_pickaxe', 1, 1, 1], [b(B.QUARTZ), 4, 8, 4], [b(B.LAMP), 2, 4, 3], [b(B.JUMP_PAD), 1, 2, 2],
      ['golden_apple', 1, 2, 3], ['emerald', 2, 4, 3], ['diamond_sword', 1, 1, 1], [b(B.FLUFF + 6), 4, 8, 2], [b(B.FLUFF + 4), 4, 8, 2]],
  },
];
const TOTAL = PHASES.reduce((n, p) => n + p.len, 0);

// Where in the cycle a mined-block count is.
function phaseAt(count) {
  const lap = Math.floor(count / TOTAL);
  let left = count - lap * TOTAL;
  for (let i = 0; i < PHASES.length; i++) {
    if (left < PHASES[i].len) return { i, p: PHASES[i], done: left, lap: lap + 1 };
    left -= PHASES[i].len;
  }
  return { i: 0, p: PHASES[0], done: 0, lap: lap + 2 };
}

const humans = (g) => [...g.actors.values()].filter((a) => a.human);
const mobsAlive = (g) => [...g.actors.values()].filter((a) => a.mob && a.alive).length;

// ------------------------------------------------------------ the magic block

function nextBlock(g) {
  const d = g.data;
  const before = phaseAt(d.count);
  d.count++;
  d.mined++;
  const now = phaseAt(d.count);
  const pos = [M.x, M.y, M.z];
  if (now.i !== before.i || now.lap !== before.lap) {
    // New phase: a reward chest stands in for the block.
    g.chests.set(MKEY, rollLoot(now.p.loot, 9));
    setBlock(g, ...pos, B.CHEST);
    g.title(null, `${now.p.name.toUpperCase()}`, `${now.lap > 1 ? `Lap ${now.lap} · ` : ''}Phase ${now.i + 1} of ${PHASES.length} · a reward chest appeared`, 3.5, now.p.color);
    g.fxAll({ k: 'burst', x: M.x + 0.5, y: M.y + 1.2, z: M.z + 0.5, rgb: now.p.rgb, n: 60, o: { spread: 1.6, speed: 6 } });
    g.sound('levelup');
    g.systemChat(`The magic block reached <b style="color:${now.p.color}">${now.p.name}</b>`);
    if (now.p.tip) g.action(null, now.p.tip, 6);
  } else if (Math.random() < now.p.chestChance) {
    g.chests.set(MKEY, rollLoot(now.p.loot, 4 + Math.floor(Math.random() * 3)));
    setBlock(g, ...pos, B.CHEST);
    g.fxAll({ k: 'burst', x: M.x + 0.5, y: M.y + 1, z: M.z + 0.5, rgb: [255, 210, 63], n: 24, o: { spread: 0.7, speed: 3 } });
    g.fxAll({ k: 'sound', name: 'ding', at: { x: M.x, y: M.y, z: M.z }, r: 30 });
  } else {
    setBlock(g, ...pos, weighted(now.p.blocks));
    g.fxAll({ k: 'burst', x: M.x + 0.5, y: M.y + 0.6, z: M.z + 0.5, rgb: now.p.rgb, n: 8, o: { spread: 0.6, speed: 2 } });
  }
  liftOut(g, ...pos);
  // Creatures from the later phases.
  if (now.p.mobs && Math.random() < now.p.mobChance && mobsAlive(g) < MAX_MOBS) {
    const kind = weighted(now.p.mobs);
    const top = topFree(g);
    g.spawnMob(kind, M.x + 0.5, top, M.z + 0.5);
    if (['zombie', 'skeleton', 'mummy', 'boomer', 'compy', 'ptero', 'bigslime'].includes(kind)) g.action(null, `A <b>${kind === 'compy' ? 'Compy' : kind === 'ptero' ? 'Pterodactyl' : kind === 'bigslime' ? 'Big Slime' : kind[0].toUpperCase() + kind.slice(1)}</b> climbed out of the block!`, 2.5);
  }
}

// First free 2-high spot above the magic block.
function topFree(g) {
  const w = g.world;
  for (let y = M.y + 1; y < w.sy - 2; y++) {
    if (!BLOCKS[w.get(M.x, y, M.z)].solid && !BLOCKS[w.get(M.x, y + 1, M.z)].solid) return y;
  }
  return M.y + 1;
}

// ------------------------------------------------------------ magic sparkle (every machine)

function sparkleHook(g) {
  let n = 0;
  return () => {
    if (++n % 24 || !g.particles || !g.world) return;
    const ph = g.role === 'client' ? g.hudData?.ob : phaseAt(g.data?.count ?? 0).p;
    const rgb = ph?.rgb ?? [255, 225, 74];
    g.particles.burst(M.x + 0.5, M.y + 1.05, M.z + 0.5, rgb, 3, { spread: 0.55, speed: 0.6, size: 0.06 });
  };
}

// ------------------------------------------------------------ the mode

export default {
  id: 'oneblock',
  name: 'One Block',
  world: { size: [SIZE, 96, SIZE], sky: 'day', fog: [70, 200] },
  // Real players per island: 4 (one shared island, everyone at the block).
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
    w.put(M.x, M.y, M.z, B.ONE_BLOCK);
    const g = ctx.game;
    if (g) {
      installCrafting(g);
      g.tickHooks?.push(sparkleHook(g));
      if (g.role !== 'client') restoreChests(g, ctx.save?.chests);
    }
    const spawn = { x: M.x + 0.5, y: M.y + 1, z: M.z + 0.5, yaw: 0 };
    return { spawns: [spawn], lobby: spawn, voidY: VOID_Y, buildLimit: 92 };
  },

  setup(g) {
    const s = g.saveData?.v ? g.saveData : null;
    g.data = {
      count: s?.count ?? 0, mined: s?.mined ?? 0, saplings: (s?.saplings ?? []).map((x) => ({ ...x })),
      invs: s?.invs ?? {},
    };
    // Saplings the list doesn't know (a save from before they were tracked).
    if (s && !s.saplings) findSaplings(g, g.data.saplings, 0, 0, 0, SIZE - 1, 95, SIZE - 1, SAPLING_T);
    for (const a of humans(g)) this.onJoin(g, a, true);
    const ph = phaseAt(g.data.count);
    if (s) g.title(null, 'WELCOME BACK', `${ph.p.name} · ${g.data.mined} blocks mined`, 3, ph.p.color);
    else g.title(null, 'ONE BLOCK', 'Mine the block under your feet · it always comes back', 4, '#ffd23f');
    g.action(null, 'Hold <b>left-click</b> to mine · <b>E</b> to craft · build out from the block', 6);
  },

  onJoin(g, a, fromSetup = false) {
    if (!a.human) return;
    restoreInventory(g, a, g.data?.invs);
    const sp = this.spawnPoint(g, a);
    g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
    if (!fromSetup) g.title(a, 'ONE BLOCK', 'Everyone shares the magic block here', 3, '#ffd23f');
  },

  onLeave(g, a) {
    if (a.human && a.inv && g.data) g.data.invs = { ...g.data.invs, [invKey(g, a)]: invState(a) };
  },

  spawnPoint(g) {
    const y = topFree(g);
    return { x: M.x + 0.5, y, z: M.z + 0.5, yaw: Math.random() * 6 };
  },
  joinSpawn(g, a) { return this.spawnPoint(g, a); },

  tick(g) {
    const d = g.data;
    if (!d) return;
    if (g.tickN % TPS === 0) saplingTick(g, d.saplings);
    // The magic block can never stay empty (e.g. a client broke it while lagging).
    if (g.tickN % 10 === 0 && g.world.get(M.x, M.y, M.z) === B.AIR) nextBlock(g);
  },

  canBreak(g, a, x, y, z, id) {
    if (id === B.BEDROCK || id === B.BARRIER) return false;
    return Number.isFinite(BLOCKS[id]?.hardness);
  },

  // Sand or gravel as the magic block used to fall into the void, taking you with it.
  noFall(g, x, y, z) { return x === M.x && y === M.y && z === M.z; },

  onBreak(g, a, x, y, z, id) {
    if (g.role === 'client') return;
    if (id === B.CHEST || id === B.CHEST_SMALL) spillChest(g, a, x, y, z);
    if (x === M.x && y === M.y && z === M.z) nextBlock(g);
  },

  onPlace(g, a, x, y, z, id) {
    if (g.role === 'client') return;
    if (id === B.SAPLING) {
      if (SOIL.has(g.world.get(x, y - 1, z))) plantSapling(g, g.data.saplings, x, y, z, SAPLING_T + Math.floor(Math.random() * 20 * TPS));
      else {
        setBlock(g, x, y, z, B.AIR);
        g.give(a, b(B.SAPLING), 1);
        g.action(a, 'Saplings need <b>grass, loam, moss or mud</b> under them', 2.5);
      }
    }
  },

  // Crafting tables and furnaces open the crafting menu (their recipes
  // unlock while you stand next to one).
  interactHint(g, a, t) { return t.id === B.CRAFTING ? 'craft' : t.id === B.FURNACE ? 'use furnace' : undefined; },

  onInteract(g, a, t) {
    if ((t.id === B.CRAFTING || t.id === B.FURNACE) && a === g.me && !a.input.sneak) { g.openInventory(); return true; }
    if (t.id === B.CHEST_SMALL && !a.input.sneak) { g.openChest(t.x, t.y, t.z); return true; }
    return false;
  },

  // The magic chest turns into a Chest item you can place; leaves sometimes
  // drop saplings and apples.
  dropOf(g, id) {
    if (id === B.ONE_BLOCK) return b(B.TURF);
    if (id === B.CHEST) return b(B.CHEST_SMALL);
    if (id === B.OAK_LEAF || id === B.LEAF || id === B.LEAF_AUTUMN || id === B.JUNGLE_LEAF) {
      const r = Math.random();
      return r < 0.14 ? b(B.SAPLING) : r < 0.2 ? 'apple' : r < 0.26 ? 'stick' : undefined;
    }
    return undefined;
  },

  fillChest() { return new Array(27).fill(null); },

  onDeath(g, t, by, cause) {
    if (t.mob) return {};
    if (t.human) g.title(t, cause === 'void' ? 'YOU FELL' : 'YOU DIED', `Your things are safe · back to the block`, 2, '#ff8a6a');
    return { respawn: 40 };
  },

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    void a;
    const ph = phaseAt(d.count);
    const nxt = PHASES[(ph.i + 1) % PHASES.length];
    const left = ph.p.len - ph.done;
    return {
      boss: { name: `${ph.p.name.toUpperCase()}${ph.lap > 1 ? ` · LAP ${ph.lap}` : ''} · ${ph.done} / ${ph.p.len}`, frac: ph.done / ph.p.len },
      ob: { rgb: ph.p.rgb },
      board: {
        title: 'ONE BLOCK',
        rows: [
          `Phase <b style="color:${ph.p.color}">${ph.i + 1}/${PHASES.length} ${ph.p.name}</b>`,
          `Next <b style="color:${nxt.color}">${nxt.name}</b> in <b>${left}</b>`,
          `Blocks mined <b>${d.mined}</b>`,
          ...(ph.lap > 1 ? [`Lap <b>${ph.lap}</b>`] : []),
          `Trees growing <b>${d.saplings.length}</b>`,
        ],
      },
    };
  },

  save(g) {
    const d = g.data;
    if (!d) return g.saveData?.v ? { ...g.saveData, edits: undefined } : {};
    d.invs = saveInventories(g, d.invs);
    return { v: 1, count: d.count, mined: d.mined, saplings: d.saplings.map((s) => ({ ...s })), invs: d.invs, chests: saveChests(g) };
  },
};

