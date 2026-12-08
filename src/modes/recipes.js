// Shared crafting + island life for the building modes (One Block, Sky Block).
//
//  RECIPES            the crafting list shown in the E inventory (mode.recipes)
//  installCrafting    makes recipes that need a station (Crafting Table, Furnace)
//                     work only next to one
//  saplings           saplings planted on soil grow into trees after a while
//  saved state        inventories (per player), chests and timers that a
//                     persist mode keeps between sessions
//
// Recipe: { out: [itemId, n], in: [[itemId, n], ...], station?: blockId, name? }
import { B, BLOCKS } from '../engine/world/blocks.js';

const b = (id) => `block:${id}`;
const T = B.CRAFTING, F = B.FURNACE;

// Tools in four tiers: what they're made of.
const TIERS = [['wood', b(B.PLANKS)], ['stone', b(B.COBBLE)], ['iron', 'iron_ingot'], ['diamond', 'diamond']];
const tools = [];
for (const [tier, mat] of TIERS) {
  tools.push(
    { out: [`${tier}_pickaxe`, 1], in: [[mat, 3], ['stick', 2]], station: T },
    { out: [`${tier}_axe`, 1], in: [[mat, 3], ['stick', 2]], station: T },
    { out: [`${tier}_shovel`, 1], in: [[mat, 1], ['stick', 2]], station: T },
    { out: [`${tier}_sword`, 1], in: [[mat, 2], ['stick', 1]], station: T },
  );
}
const armor = [];
for (const [tier, mat] of [['iron', 'iron_ingot'], ['diamond', 'diamond']]) {
  armor.push(
    { out: [`${tier}_helmet`, 1], in: [[mat, 5]], station: T },
    { out: [`${tier}_chestplate`, 1], in: [[mat, 8]], station: T },
    { out: [`${tier}_leggings`, 1], in: [[mat, 7]], station: T },
    { out: [`${tier}_boots`, 1], in: [[mat, 4]], station: T },
  );
}

export const RECIPES = [
  // Wood first: these work anywhere.
  { out: [b(B.PLANKS), 4], in: [[b(B.OAK_LOG), 1]] },
  { out: [b(B.PLANKS), 4], in: [[b(B.LOG), 1]], name: 'Oak Planks (from Birch Log)' },
  { out: [b(B.PLANKS), 4], in: [[b(B.JUNGLE_LOG), 1]], name: 'Oak Planks (from Jungle Log)' },
  { out: [b(B.PLANKS_DARK), 4], in: [[b(B.LOG_DARK), 1]] },
  { out: ['stick', 4], in: [[b(B.PLANKS), 2]] },
  { out: [b(B.CRAFTING), 1], in: [[b(B.PLANKS), 4]] },
  // At a Crafting Table.
  ...tools,
  { out: [b(B.FURNACE), 1], in: [[b(B.COBBLE), 8]], station: T },
  { out: [b(B.CHEST_SMALL), 1], in: [[b(B.PLANKS), 8]], station: T },
  { out: [b(B.SLAB_STONE), 6], in: [[b(B.COBBLE), 3]], station: T },
  { out: [b(B.SLAB_PLANK), 6], in: [[b(B.PLANKS), 3]], station: T },
  { out: [b(B.STAIRS_STONE), 4], in: [[b(B.COBBLE), 6]], station: T },
  { out: [b(B.STAIRS_PLANK), 4], in: [[b(B.PLANKS), 6]], station: T },
  { out: [b(B.FENCE), 3], in: [[b(B.PLANKS), 4], ['stick', 2]], station: T },
  { out: [b(B.TABLE), 1], in: [[b(B.PLANKS), 4], ['stick', 4]], station: T },
  { out: [b(B.CHAIR), 1], in: [[b(B.PLANKS), 3], ['stick', 2]], station: T },
  { out: [b(B.BARREL), 1], in: [[b(B.PLANKS), 6], [b(B.SLAB_PLANK), 2]], station: T },
  { out: [b(B.BOOKSHELF), 1], in: [[b(B.PLANKS), 6], ['stick', 3]], station: T },
  { out: [b(B.STONE_TILES), 4], in: [[b(B.STONE), 4]], station: T },
  { out: [b(B.POLISHED), 4], in: [[b(B.STONE), 4], [b(B.SLAB_STONE), 1]], station: T },
  { out: [b(B.BRICKS), 4], in: [[b(B.STONE), 4], [b(B.COBBLE), 2]], station: T },
  { out: [b(B.PANE), 16], in: [[b(B.GLASS), 6]], station: T },
  { out: [b(B.LAMP), 1], in: [[b(B.GLASS), 1], ['coal', 2]], station: T },
  { out: [b(B.LANTERN_HANG), 2], in: [['iron_ingot', 1], ['coal', 1]], station: T },
  { out: [b(B.IRON_BARS), 8], in: [['iron_ingot', 3]], station: T },
  { out: [b(B.CARPET), 3], in: [[b(B.FLUFF + 5), 2]], station: T },
  { out: [b(B.MELON), 1], in: [['melon_slice', 9]], station: T },
  { out: [b(B.HAY), 1], in: [['bread', 3]], name: 'Hay Bale (from Bread)', station: T },
  { out: [b(B.GOLD_BLOCK), 1], in: [['gold', 9]], station: T },
  { out: ['gold', 9], in: [[b(B.GOLD_BLOCK), 1]], name: 'Gold (from Gold Block)' },
  { out: [b(B.DIAMOND_BLOCK), 1], in: [['diamond', 9]], station: T },
  { out: ['diamond', 9], in: [[b(B.DIAMOND_BLOCK), 1]], name: 'Diamonds (from Diamond Block)' },
  { out: ['shears', 1], in: [['iron_ingot', 2]], station: T },
  { out: ['golden_apple', 1], in: [['apple', 1], ['gold', 8]], station: T },
  { out: [b(B.JUMP_PAD), 1], in: [['iron_ingot', 2], [b(B.MOSS), 2]], station: T },
  { out: [b(B.COBBLE_GEN), 1], in: [[b(B.COBBLE), 16], ['iron_ingot', 4], [b(B.GLASS), 2]], station: T },
  ...armor,
  // At a Furnace.
  { out: [b(B.STONE), 1], in: [[b(B.COBBLE), 1]], station: F },
  { out: [b(B.GLASS), 1], in: [[b(B.SAND), 1]], station: F },
  { out: ['steak', 1], in: [['raw_meat', 1]], station: F },
  { out: ['bread', 1], in: [[b(B.HAY), 1]], name: 'Bread (from Hay Bale)', station: F },
  { out: ['coal', 1], in: [[b(B.OAK_LOG), 1]], name: 'Charcoal (from Oak Log)', station: F },
  { out: [b(B.TERRACOTTA), 1], in: [[b(B.LOAM), 1], [b(B.SAND), 1]], name: 'Terracotta (from Loam + Sand)', station: F },
  { out: [b(B.SANDSTONE), 1], in: [[b(B.SAND), 4]], station: T },
];

// Recipes that need a station only work next to one (the inventory already
// shows "needs table"; this enforces it).
export function installCrafting(g) {
  if (!g || g.mcCraftWrapped) return;
  g.mcCraftWrapped = true;
  const craft = g.craft.bind(g);
  g.craft = (recipe, times = 1) => {
    if (recipe?.station && !g.nearBlock(recipe.station)) {
      g.sound('deny');
      g.playFx({ k: 'action', html: `Stand next to a <b>${BLOCKS[recipe.station].name}</b> to make this`, sec: 2.2 });
      return;
    }
    craft(recipe, times);
  };
}

// ------------------------------------------------------------ synced world edits

// A block change during the game (host): world + every client (+ saved edits).
export function setBlock(g, x, y, z, id) {
  if (!g.world.set(x, y, z, id)) return false;
  g.broadcastBlock(x, y, z);
  return true;
}

// Anyone standing inside (x, y, z) is lifted on top of it.
export function liftOut(g, x, y, z) {
  for (const a of g.actors.values()) {
    if (!a.alive) continue;
    const p = a.body.pos, hw = a.body.hw;
    if (p.x + hw > x && p.x - hw < x + 1 && p.z + hw > z && p.z - hw < z + 1 && p.y < y + 1 && p.y + a.body.h > y) g.teleport(a, p.x, y + 1.01, p.z);
  }
}

export const key = (x, y, z) => `${x},${y},${z}`;
export const unkey = (k) => k.split(',').map(Number);

// ------------------------------------------------------------ saplings and trees

export const SOIL = new Set([B.TURF, B.LOAM, B.MOSS, B.MUD, B.SNOW, B.PATH]);
const airish = (id) => id === B.AIR || BLOCKS[id]?.render === 'cross';

// Grows a tree whose trunk starts at (x, y, z) (the sapling's cell). The soil
// picks the kind. Returns false when there is no room (try again later).
export function growTree(g, x, y, z, rand = Math.random) {
  const w = g.world;
  const soil = w.get(x, y - 1, z);
  let log = B.OAK_LOG, leaf = B.OAK_LEAF, h = 4 + Math.floor(rand() * 2), rad = 2;
  if (soil === B.MOSS || soil === B.MUD) { log = B.JUNGLE_LOG; leaf = B.JUNGLE_LEAF; h = 6 + Math.floor(rand() * 3); }
  else if (soil === B.SNOW) { log = B.LOG_DARK; leaf = B.LEAF; h = 5 + Math.floor(rand() * 2); }
  else if (rand() < 0.3) { log = B.LOG; leaf = rand() < 0.3 ? B.LEAF_AUTUMN : B.LEAF; }
  if (y + h + 2 >= w.sy) return false;
  for (let i = 1; i < h; i++) if (!airish(w.get(x, y + i, z))) return false;
  for (let i = 0; i < h; i++) setBlock(g, x, y + i, z, log);
  for (let dy = h - 2; dy <= h + 1; dy++) {
    const rr = dy >= h ? rad - 1 : rad;
    for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      if (Math.abs(dx) === rr && Math.abs(dz) === rr && (dy >= h || rand() < 0.45)) continue;
      if (dx === 0 && dz === 0 && dy < h) continue;
      if (w.get(x + dx, y + dy, z + dz) === B.AIR) setBlock(g, x + dx, y + dy, z + dz, leaf);
    }
  }
  g.fxAll({ k: 'burst', x: x + 0.5, y: y + h - 1, z: z + 0.5, rgb: [120, 220, 90], n: 26, o: { spread: 1.4, speed: 2 } });
  g.fxAll({ k: 'sound', name: 'pop', at: { x: x + 0.5, y: y + 1, z: z + 0.5 }, r: 20 });
  return true;
}

// Sapling bookkeeping (host). list: [{ k: "x,y,z", t: ticks left }]
export function plantSapling(g, list, x, y, z, ticks) {
  const k = key(x, y, z);
  if (!list.some((s) => s.k === k)) list.push({ k, t: ticks });
}

// Call once per second (host). Grown or broken saplings leave the list.
export function saplingTick(g, list, speed = 1) {
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    const [x, y, z] = unkey(s.k);
    if (g.world.get(x, y, z) !== B.SAPLING) { list.splice(i, 1); continue; }
    s.t -= 20 * speed;
    if (s.t > 0) continue;
    if (!SOIL.has(g.world.get(x, y - 1, z))) { s.t = 200; continue; }
    if (growTree(g, x, y, z)) list.splice(i, 1);
    else s.t = 200;
  }
}

// Saplings in the world that the list doesn't know yet (old saves): find them.
export function findSaplings(g, list, x0, y0, z0, x1, y1, z1, ticks) {
  const w = g.world;
  for (let y = Math.max(0, y0); y <= Math.min(w.sy - 1, y1); y++)
    for (let z = Math.max(0, z0); z <= Math.min(w.sz - 1, z1); z++)
      for (let x = Math.max(0, x0); x <= Math.min(w.sx - 1, x1); x++)
        if (w.data[w.idx(x, y, z)] === B.SAPLING) plantSapling(g, list, x, y, z, ticks);
}

// ------------------------------------------------------------ saved state

const copySlot = (s) => (s ? { ...s } : null);
export function invState(a) {
  return { slots: a.inv.slots.map(copySlot), armor: a.inv.armor.map(copySlot), sel: a.inv.selected };
}
// Who an inventory belongs to in the save: the world owner is "host".
export const invKey = (g, a) => (a === g.me ? 'host' : `p:${String(a.name).toLowerCase()}`);

// Everyone's inventory: old entries are kept for players who aren't here now.
export function saveInventories(g, old = {}) {
  const out = { ...(old ?? {}) };
  for (const a of g.actors.values()) if (a.human && a.inv) out[invKey(g, a)] = invState(a);
  return out;
}

export function restoreInventory(g, a, invs) {
  const st = invs?.[invKey(g, a)];
  if (!st?.slots) return false;
  g.setInventory(a, st.slots.map(copySlot), (st.armor ?? [null, null, null, null]).map(copySlot));
  if (a === g.me && Number.isInteger(st.sel)) { a.inv.selected = st.sel; a.inv.touch(); }
  return true;
}

export const saveChests = (g) => [...g.chests.entries()].filter(([, s]) => s?.some(Boolean)).map(([k, s]) => [k, s.map(copySlot)]);
export function restoreChests(g, list) {
  for (const [k, s] of list ?? []) if (Array.isArray(s)) g.chests.set(k, s.map(copySlot));
}

// Breaking a chest: its contents go to whoever broke it (or drop if full).
export function spillChest(g, a, x, y, z) {
  const k = key(x, y, z);
  const slots = g.chests.get(k);
  g.chests.delete(k);
  if (!slots) return;
  for (const s of slots) {
    if (!s) continue;
    const left = a?.inv ? g.give(a, s.id, s.count, s.tint ? { tint: s.tint } : {}) : s.count;
    if (left) g.spawnDrop(s.id, left, x + 0.5, y + 0.5, z + 0.5, { scatter: true });
  }
}

// Weighted pick: list of [value, weight].
export function weighted(list, rand = Math.random) {
  let total = 0;
  for (const e of list) total += e[1];
  let r = rand() * total;
  for (const e of list) { r -= e[1]; if (r <= 0) return e[0]; }
  return list[list.length - 1][0];
}

// A 27-slot chest from a loot table [[itemId, min, max, weight], ...].
export function rollLoot(table, rolls, rand = Math.random) {
  const slots = new Array(27).fill(null);
  const picks = table.map((e) => [e, e[3] ?? 1]);
  for (let i = 0; i < rolls; i++) {
    const [id, lo, hi] = weighted(picks, rand);
    const n = lo + Math.floor(rand() * (hi - lo + 1));
    if (n <= 0) continue;
    let at = Math.floor(rand() * 27);
    for (let k = 0; k < 27 && slots[at]; k++) at = (at + 7) % 27;
    if (!slots[at]) slots[at] = { id, count: n };
  }
  return slots;
}
