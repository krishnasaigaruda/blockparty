// Survival items and blocks shared by Survival World and Dino Survival:
// raw ores, ingots, hides, bone tools, plus three shaped blocks (Torch,
// Bedroll, Campfire) built from existing atlas tiles. Imported by
// game/mobs.js so mob drops always resolve, in every mode.
import { ITEMS } from '../../engine/game/items.js';
import { BLOCKS, faceBoxes } from '../../engine/world/blocks.js';
import { COLOURS } from '../../engine/world/buildset.js';

const add = (id, o) => { if (!ITEMS[id]) ITEMS[id] = { id, stack: 1, ...o }; };

// ------------------------------------------------------------ items
add('raw_iron', { name: 'Raw Iron', kind: 'resource', sprite: 'lump', mat: 'leather', stack: 64 });
add('raw_gold', { name: 'Raw Gold', kind: 'resource', sprite: 'lump', mat: 'gold', stack: 64 });
add('gold_ingot', { name: 'Gold Ingot', kind: 'resource', sprite: 'bar', mat: 'gold', stack: 64 });
add('flint', { name: 'Flint', kind: 'resource', sprite: 'flint', mat: 'flint', stack: 64 });
add('hide', { name: 'Hide', kind: 'resource', sprite: 'lump', mat: 'leather', stack: 64 });
add('silk', { name: 'Spider Silk', kind: 'resource', sprite: 'stick', mat: 'milk', stack: 64 });
add('blast_powder', { name: 'Blast Powder', kind: 'resource', sprite: 'lump', mat: 'invisp', stack: 64 });
add('charcoal', { name: 'Charcoal', kind: 'resource', sprite: 'lump', mat: 'wood', stack: 64 });
add('raw_dino', { name: 'Raw Dino Meat', kind: 'food', food: 3, saturation: 1.8, sprite: 'steak', mat: 'meat', stack: 64 });
add('raw_bird', { name: 'Raw Drumstick', kind: 'food', food: 2, saturation: 1.2, sprite: 'steak', mat: 'meat', stack: 64 });
add('roast_bird', { name: 'Roast Drumstick', kind: 'food', food: 6, saturation: 7.2, sprite: 'steak', mat: 'bread', stack: 64 });
add('mushroom_stew', { name: 'Mushroom Stew', kind: 'food', food: 6, saturation: 7.2, sprite: 'bread', mat: 'bread', stack: 64 });
add('bone_pickaxe', { name: 'Bone Pickaxe', kind: 'pickaxe', tier: 1, speed: 6, sprite: 'pickaxe', mat: 'bone' });
add('bone_axe', { name: 'Bone Axe', kind: 'axe', tier: 1, speed: 7, sprite: 'axe', mat: 'bone' });
add('bone_shovel', { name: 'Bone Shovel', kind: 'shovel', tier: 1, speed: 6, sprite: 'shovel', mat: 'bone' });
add('rex_fang', { name: 'Rex Fang', kind: 'resource', sprite: 'claw', mat: 'bone', stack: 64 });
add('fang_spear', { name: 'Fang Spear', kind: 'sword', tier: 2, damage: 6.5, knockback: 0.5, sprite: 'sword', mat: 'bone' });

// Content batch: buckets, throwables, PvP gear, fishing, new potions.
add('saddle', { name: 'Saddle', kind: 'resource', sprite: 'saddle', mat: 'leather', stack: 1, hint: 'Right-click a horse to saddle it, then right-click with an empty hand to ride' });
add('bucket', { name: 'Bucket', kind: 'bucket', sprite: 'bucket', mat: 'bucket', stack: 16, hint: 'Right-click water or lava to scoop it up, or a cow for milk' });
add('water_bucket', { name: 'Water Bucket', kind: 'bucket', fill: 'water', sprite: 'bucket', mat: 'bucket_water', hint: 'Right-click to pour the water out' });
add('lava_bucket', { name: 'Lava Bucket', kind: 'bucket', fill: 'lava', sprite: 'bucket', mat: 'bucket_lava', hint: 'Right-click to pour the lava out. Careful' });
add('milk_bucket', { name: 'Milk Bucket', kind: 'drink', sprite: 'bucket', mat: 'bucket_milk', hint: 'Right-click to drink: clears every potion effect' });
add('snowball', { name: 'Snowball', kind: 'throw', throwKind: 'snowball', sprite: 'pearl', mat: 'snow', stack: 16, hint: 'Right-click to throw: knocks players and mobs back' });
add('egg', { name: 'Egg', kind: 'throw', throwKind: 'egg', sprite: 'egg', mat: 'egg', stack: 16, hint: 'Right-click to throw. Sometimes a chick hatches' });
add('shield', { name: 'Shield', kind: 'shield', sprite: 'shield', mat: 'shield', hint: 'Hold right-click to block hits and arrows from the front (you move slower)' });
add('crossbow', { name: 'Crossbow', kind: 'crossbow', sprite: 'crossbow', mat: 'wood', hint: 'Hold right-click to load an arrow, then right-click to fire a strong shot' });
add('fishing_rod', { name: 'Fishing Rod', kind: 'rod', sprite: 'rod', mat: 'wood', hint: 'Right-click to cast into water. When the float dips, right-click to reel in' });
add('raw_salmon', { name: 'Raw Salmon', kind: 'food', food: 2, saturation: 0.4, sprite: 'fish', mat: 'salmon', stack: 64 });
add('cooked_salmon', { name: 'Cooked Salmon', kind: 'food', food: 6, saturation: 9.6, sprite: 'fish', mat: 'bread', stack: 64 });
add('pufferfish', { name: 'Puffer Fish', kind: 'food', food: 1, saturation: 0.2, poison: true, sprite: 'fish', mat: 'puffer', stack: 64 });
add('slow_potion', { name: 'Potion of Slowness (30s)', kind: 'potion', effect: 'slow', level: 2, ticks: 600, sprite: 'potion', mat: 'slowp', stack: 1 });
add('poison_potion', { name: 'Potion of Poison (20s)', kind: 'potion', effect: 'poison', level: 1, ticks: 400, sprite: 'potion', mat: 'poisonp', stack: 1 });
// Splash versions of every potion: thrown, they burst over a small area.
export const SPLASHABLE = ['heal_potion', 'regen_potion', 'strength_potion', 'speed_potion', 'jump_potion', 'invis_potion', 'fire_potion', 'night_potion', 'slow_potion', 'poison_potion'];
for (const id of SPLASHABLE) {
  const b = ITEMS[id];
  if (!b) continue;
  add(`splash_${id}`, { name: `Splash ${b.name.replace(/ \(.*\)$/, '')}`, kind: 'throw', throwKind: 'splash', effect: b.effect, level: b.level, ticks: Math.round(b.ticks * 0.75), sprite: 'splash', mat: b.mat, stack: 1, hint: 'Right-click to throw: the effect hits everyone where it bursts' });
}
// Dyes for the building set (concrete powder, fired clay, glass, fluff...).
for (const [k, n, hx] of COLOURS) add(`dye_${k.toLowerCase()}`, { name: `${n} Dye`, kind: 'resource', sprite: 'lump', mat: 'stone', rgb: hx, stack: 64 });
// Survival dimensions (dimensions.js): the Ember Depths and the Far Isles.
add('spark_striker', { name: 'Spark Striker', kind: 'resource', sprite: 'striker', mat: 'iron', stack: 1, hint: 'Right-click TNT to light it, or the inside of an obsidian frame to open a Rift Portal' });
add('ember_rod', { name: 'Ember Rod', kind: 'resource', sprite: 'stick', mat: 'fire', stack: 64 });
add('ember_dust', { name: 'Ember Dust', kind: 'resource', sprite: 'lump', mat: 'fire', stack: 64 });
add('seeker_eye', { name: 'Seeker Eye', kind: 'resource', sprite: 'eye', mat: 'seeker', stack: 16, hint: 'Right-click to see which way the nearest stronghold lies · right-click a Seeker Frame to fill it' });
add('glider_wings', { name: 'Glider Wings', kind: 'armor', slot: 1, defense: 0, glide: true, sprite: 'wings', mat: 'glider', stack: 1, hint: 'Wear in the chest slot. Jump while falling to glide; look down to dive, up to climb' });
add('sky_rocket', { name: 'Sky Rocket', kind: 'resource', sprite: 'rocket', mat: 'tower', stack: 64, hint: 'Right-click while gliding for a burst of speed' });
add('shell_shard', { name: 'Shell Shard', kind: 'resource', sprite: 'gem', mat: 'violet', stack: 64 });
add('wyrm_scale', { name: 'Wyrm Scale', kind: 'resource', sprite: 'gem', mat: 'violet', stack: 64 });
add('drift_fruit', { name: 'Drift Fruit', kind: 'food', food: 3, saturation: 2.4, blink: true, sprite: 'apple', mat: 'berry', stack: 64, hint: 'Eat it to blink a few blocks in a random direction' });
ITEMS.ender_pearl.throwKind = 'orb';
ITEMS.ender_pearl.hint = 'Right-click to throw. You teleport to where it lands';

// ------------------------------------------------------------ blocks
// Ids at the top of the byte range so the blocks package (adding after 150)
// never collides with them.
export const SB = { TORCH: 250, BEDROLL: 251, CAMPFIRE: 252, LOOM: 253, STOVE: 254, BREWING: 248, CLAIM: 249, PRIVATE_CHEST: 247, TRADER: 246,
  // Two-block bed, 4 facings each: far above the building set (256 up) and
  // below the mod range (40000 up), so neither can ever grow into them.
  BED_HEAD: 39000, BED_FOOT: 39004 };

function defBlock(id, o) {
  if (BLOCKS[id] && BLOCKS[id].name !== o.name) console.warn(`[survival] block id ${id} already used by ${BLOCKS[id].name}`);
  const height = o.height ?? 1;
  BLOCKS[id] = {
    id, tiles: null, render: 'cube', solid: true, opaque: false, hardness: Infinity, tool: null, needsTool: false, minTier: 0,
    blast: 0, height, climbable: false, slip: 0.6, team: -1, shopItem: false, damage: 0, bounce: 0, liquid: false, drop: undefined,
    shape: null, collide: null, conn: null, pass: 'solid', holes: false, variantOf: id, facing: -1, collideTop: height, ...o,
  };
}

const GLOW = { all: 'lantern_glow', fit: true, glow: 1.45 };
defBlock(SB.TORCH, {
  name: 'Torch', tiles: { top: 'wood_post', bottom: 'wood_post', side: 'wood_post' }, render: 'shape', solid: false, hardness: 0,
  shape: [[7, 0, 7, 9, 9, 9, 'wood_post'], [6.5, 9, 6.5, 9.5, 12.5, 9.5, GLOW], [7.2, 12.5, 7.2, 8.8, 14, 8.8, GLOW]],
});
// Bed: the Bed Wars four-poster, two blocks long. Authored facing +x across
// x = 0..32 (head end at x = 0), then cut into a head block (x 0..16) and a
// foot block (x 16..32) so the halves always line up. Wooden frame and posts,
// a headboard and a short footboard, a cream mattress, a red quilted blanket
// with a white sheet folded back, and a pillow. 9/16 tall to stand on.
const QUILT = 'bed_quilt', KNOB = 'fluff_0';
const BED = [
  [0.5, 1.5, 0.5, 31.5, 4.5, 15.5, 'planks_dark'],                                   // frame
  [0.5, 0, 0.5, 2.75, 13.5, 2.75, 'planks_oak'], [0.5, 0, 13.25, 2.75, 13.5, 15.5, 'planks_oak'],   // head posts
  [0, 13.5, 0, 3.25, 15.5, 3.25, KNOB], [0, 13.5, 12.75, 3.25, 15.5, 16, KNOB],
  [29.25, 0, 0.5, 31.5, 9.5, 2.75, 'planks_oak'], [29.25, 0, 13.25, 31.5, 9.5, 15.5, 'planks_oak'],   // foot posts
  [28.75, 9.5, 0, 32, 11, 3.25, KNOB], [28.75, 9.5, 12.75, 32, 11, 16, KNOB],
  [0.75, 4.5, 2.75, 2.25, 12.5, 13.25, 'planks_oak'], [0.5, 8.5, 4, 2.5, 10.5, 12, KNOB],   // headboard
  [29.75, 4.5, 2.75, 31.25, 8.5, 13.25, 'planks_oak'],                                 // footboard
  [2.25, 4.5, 0.75, 29.75, 7, 15.25, 'bed_mattress'],                                   // mattress
  [11.5, 6, 0.25, 29.25, 9, 15.75, QUILT],                                              // blanket
  [9, 6, 0.2, 11.5, 9.4, 15.8, 'fluff_5'],                                              // sheet folded back
  [3, 7, 3, 8.5, 10, 13, 'fluff_5'],                                                    // pillow
];
// The part of each box inside x0..x0+16, moved into the cell (no faces on the cut).
const NO_CUT = (o, no) => (typeof o === 'string' ? { all: o, no } : { ...o, no: [o.no, no].filter(Boolean).join(' ') });
function bedHalf(x0) {
  const out = [];
  for (const [a, y0, z0, b, y1, z1, o] of BED) {
    const lo = Math.max(a, x0), hi = Math.min(b, x0 + 16);
    if (hi <= lo) continue;
    const cut = [lo > a ? 'nx' : '', hi < b ? 'px' : ''].filter(Boolean).join(' ');
    out.push([lo - x0, y0, z0, hi - x0, y1, z1, cut ? NO_CUT(o, cut) : o]);
  }
  return out;
}
const BED_HEAD = bedHalf(0), BED_FOOT = bedHalf(16);
const BED_COLLIDE = [[0, 0, 0, 16, 9, 16]];
// The item, and the old one-block bed still found in older saved worlds: the
// whole bed shrunk into one cell. Placing it puts down a two-block bed.
defBlock(SB.BEDROLL, {
  name: 'Bed', tiles: { top: QUILT, bottom: 'planks_oak', side: QUILT }, render: 'shape', hardness: 0.4, tool: 'axe', height: 0.5625,
  shape: BED.map(([x0, y0, z0, x1, y1, z1, o]) => [x0 / 2, y0 * 0.75, 3 + z0 * 0.625, x1 / 2, y1 * 0.75, 3 + z1 * 0.625, o]),
  collide: BED_COLLIDE, pairItem: SB.BED_HEAD,
});
for (let f = 0; f < 4; f++) {
  const half = { name: 'Bed', tiles: { top: QUILT, bottom: 'planks_oak', side: QUILT }, render: 'shape', hardness: 0.4, tool: 'axe', height: 0.5625,
    collide: BED_COLLIDE, drop: SB.BEDROLL, variantOf: SB.BEDROLL, hidden: true };
  const pair = { f, head: SB.BED_HEAD, footBase: SB.BED_FOOT };
  defBlock(SB.BED_HEAD + f, { ...half, shape: faceBoxes(BED_HEAD, f), pair: { ...pair, foot: false } });
  defBlock(SB.BED_FOOT + f, { ...half, shape: faceBoxes(BED_FOOT, f), pair: { ...pair, foot: true } });
}
// Any bed block: the old one-block bed or either half of a new one.
export const isBed = (id) => id === SB.BEDROLL || !!BLOCKS[id]?.pair;
// Campfire: a ring of stones, crossed logs in two layers and glowing embers.
// The flame itself is drawn by engine/render/flames.js (flickering crossed
// fire sheets and a smoke column) for every block with `flame`. Standing in
// it burns (weaker than lava): runtime lifeTick, `damage` + `burns`.
const EMBER = { all: 'lava', glow: 1.4 };
defBlock(SB.CAMPFIRE, {
  name: 'Campfire', tiles: { top: 'oak_log_top', bottom: 'oak_log_top', side: 'oak_log_side' }, render: 'shape', hardness: 1.5, tool: 'axe', height: 0.5,
  shape: [
    // stone ring
    [0, 0, 0, 4, 2.5, 4, 'cobble'], [12, 0, 0, 16, 2.5, 4, 'cobble'], [0, 0, 12, 4, 2.5, 16, 'cobble'], [12, 0, 12, 16, 2.5, 16, 'cobble'],
    [6, 0, 0, 10, 2, 3, 'cobble'], [6, 0, 13, 10, 2, 16, 'cobble'], [0, 0, 6, 3, 2, 10, 'cobble'], [13, 0, 6, 16, 2, 10, 'cobble'],
    // logs: lower pair along x, upper pair along z
    [2, 1, 4.5, 14, 4, 7, 'oak_log_side'], [2, 1, 9, 14, 4, 11.5, 'oak_log_side'],
    [4.5, 4, 2, 7, 7, 14, 'oak_log_side'], [9, 4, 2, 11.5, 7, 14, 'oak_log_side'],
    // embers and flames
    [4.5, 0, 4.5, 11.5, 1.2, 11.5, EMBER],
    [6, 6.5, 6, 10, 7.5, 10, EMBER],
  ],
  collide: [[0, 0, 0, 16, 7, 16]],
  flame: 1, damage: 1, burns: true,
});

// Stove: an iron kitchen range that cooks food faster than a campfire.
defBlock(SB.STOVE, {
  name: 'Stove', tiles: { top: 'polished', bottom: 'polished', side: 'polished' }, render: 'shape', hardness: 3, tool: 'pickaxe',
  shape: [
    [0, 0, 0, 16, 13, 16, 'polished'],
    [2, 3, 0, 14, 10, 0.6, 'cobble'], [3, 4, 0, 13, 9, 0.3, EMBER],
    [1, 11, 0, 15, 12, 0.8, 'planks_dark'],
    [0, 13, 0, 16, 14, 16, 'cobble'],
    [2.5, 14, 2.5, 6.5, 14.6, 6.5, EMBER], [9.5, 14, 2.5, 13.5, 14.6, 6.5, EMBER],
    [2.5, 14, 9.5, 6.5, 14.6, 13.5, EMBER], [9.5, 14, 9.5, 13.5, 14.6, 13.5, EMBER],
    [0, 14, 14, 16, 16, 16, 'polished'],
  ],
  collide: [[0, 0, 0, 16, 14.6, 16]],
});

// Brewing Stand: a stone base, a central rod and three bottle hooks.
defBlock(SB.BREWING, {
  name: 'Brewing Stand', tiles: { top: 'cobble', bottom: 'cobble', side: 'cobble' }, render: 'shape', hardness: 1.5, tool: 'pickaxe', height: 0.875,
  shape: [
    [1, 0, 1, 15, 2, 15, 'cobble'], [7, 2, 7, 9, 14, 9, 'wood_post'],
    [3, 9, 7.5, 13, 10, 8.5, 'wood_post'], [7.5, 9, 3, 8.5, 10, 13, 'wood_post'],
    [2, 2, 6.5, 5, 7, 9.5, GLOW], [11, 2, 6.5, 14, 7, 9.5, GLOW], [6.5, 2, 11, 9.5, 7, 14, GLOW],
    [6.5, 14, 6.5, 9.5, 15, 9.5, 'gold_block'],
  ],
  collide: [[1, 0, 1, 15, 14, 15]],
});

// Private Chest: only the player who placed it can open or break it.
defBlock(SB.PRIVATE_CHEST, {
  name: 'Private Chest', tiles: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side' }, render: 'shape', hardness: 2.5, tool: 'axe', height: 0.875,
  shape: [[1, 0, 1, 15, 9, 15], [0.7, 9, 0.7, 15.3, 10.4, 15.3, 'gold_block'], [1, 10.4, 1, 15, 14, 15], [6, 6, 15, 10, 11.5, 16.2, 'polished'], [7, 7, 16, 9, 9, 16.6, 'gold_block']],
  collide: [[1, 0, 1, 15, 14, 15]],
});

// Trading Machine: a player shop. The owner stocks it and sets a price;
// anyone can buy from it, even when the owner is away.
defBlock(SB.TRADER, {
  name: 'Trading Machine', tiles: { top: 'polished', bottom: 'polished', side: 'polished' }, render: 'shape', hardness: 3, tool: 'pickaxe',
  shape: [
    [1, 0, 1, 15, 14, 15, 'polished'], [2, 6, 0.6, 14, 13, 1.2, 'glass'], [3, 1, 0.5, 13, 4, 1.2, 'gold_block'],
    [0.5, 14, 0.5, 15.5, 16, 15.5, 'gold_block'], [11, 7, 0.4, 13, 9, 0.8, GLOW],
  ],
  collide: [[1, 0, 1, 15, 16, 15]],
});

// Private Block: protects a 5x5-chunk area (80x80, chunk-aligned) for its
// owner. Open it to invite or remove builders.
defBlock(SB.CLAIM, {
  name: 'Private Block', tiles: { top: 'gold_block', bottom: 'polished', side: 'polished' }, render: 'shape', hardness: 6, tool: 'pickaxe',
  shape: [
    [0, 0, 0, 16, 16, 16, 'polished'], [-0.05, 3, 6, 16.05, 13, 10, 'gold_block'], [6, 3, -0.05, 10, 13, 16.05, 'gold_block'],
    [6.5, 9, -0.1, 9.5, 12, 16.1, GLOW], [-0.1, 9, 6.5, 16.1, 12, 9.5, GLOW], [0, 16, 0, 16, 16.4, 16, 'gold_block'],
  ],
  collide: [[0, 0, 0, 16, 16, 16]],
});

// Loom: a small weaving frame with a half-woven cloth on its bench.
defBlock(SB.LOOM, {
  name: 'Loom', tiles: { top: 'planks_oak', bottom: 'planks_oak', side: 'planks_oak' }, render: 'shape', hardness: 2.5, tool: 'axe',
  shape: [
    [0, 0, 1, 16, 2, 15, 'planks_oak'],
    [1, 2, 2, 3, 16, 4, 'wood_post'], [13, 2, 2, 15, 16, 4, 'wood_post'],
    [1, 2, 12, 3, 9, 14, 'wood_post'], [13, 2, 12, 15, 9, 14, 'wood_post'],
    [0.5, 14, 1.5, 15.5, 16, 4.5, 'planks_oak'],
    [1, 8, 7, 15, 10, 14.5, 'planks_oak'],
    [3, 7, 2.6, 13, 14, 3.4, 'fluff_5'],
    [3, 10, 8, 13, 10.8, 13.5, 'fluff_1'], [5, 10.8, 9, 11, 11.4, 12.5, 'fluff_3'],
    [2, 6, 3.5, 14, 7, 5, 'wood_post'],
  ],
  collide: [[0, 0, 0, 16, 16, 16]],
});

export const blockItem = (id) => `block:${id}`;
