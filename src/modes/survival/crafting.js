// Grid crafting for the survival modes: every recipe has a grid shape
// (shaped rows, or a shapeless bag of ingredients). Small recipes fit the
// 2x2 grid in your inventory; bigger ones need the 3x3 grid of a Crafting
// Table. Shaped recipes also match mirrored left-to-right.
//
// Recipe: { out: [id, n], in: [[id, n], ...] (derived, for lists and the
//           runtime's craft), station: B.CRAFTING | null (derived),
//           grid: { rows: ['XX', 'XX'], keys: { X: id | [ids] } } | { bag: [[id | [ids], n], ...] } }
import { B } from '../../engine/world/blocks.js';
import { SB, SPLASHABLE } from './items.js';
import { GLASS_COLORS, WOOD_SET } from '../../engine/world/blocks.js';
import { COLOURS, STONES, NEW_WOODS } from '../../engine/world/buildset.js';

const bi = (id) => `block:${id}`;
export const LOGS = [B.OAK_LOG, B.LOG, B.JUNGLE_LOG, B.LOG_DARK];
export const FLUFFS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => bi(B.FLUFF + i));
const P = bi(B.PLANKS), C = bi(B.COBBLE), S = 'stick';
// Any kind of planks works for the basics (sticks, tables, wooden tools...).
export const PL = [P, bi(B.PLANKS_DARK), bi(B.CHERRY_PLANKS), bi(B.ACACIA_PLANKS), bi(B.MANGROVE_PLANKS), bi(B.BAMBOO_PLANKS), bi(B.GREEN_PLANKS)];
export const ALL_LOGS = [B.OAK_LOG, B.LOG, B.JUNGLE_LOG, B.LOG_DARK, B.CHERRY_LOG, B.ACACIA_LOG, B.MANGROVE_LOG];

const first = (k) => (Array.isArray(k) ? k[0] : k);
export const idsOf = (k) => (Array.isArray(k) ? k : [k]);

// A shaped recipe from rows of key letters (space = empty cell).
export function shaped(out, n, rows, keys, extra = {}) {
  const need = new Map();
  for (const row of rows) for (const ch of row) if (ch !== ' ') need.set(ch, (need.get(ch) ?? 0) + 1);
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  return {
    out: [out, n], in: [...need].map(([ch, c]) => [first(keys[ch]), c]), alt: Object.fromEntries([...need.keys()].map((ch) => [first(keys[ch]), idsOf(keys[ch])])),
    station: w > 2 || h > 2 ? B.CRAFTING : null, grid: { rows: rows.map((r) => r.padEnd(w, ' ')), keys, w, h }, ...extra,
  };
}

// A shapeless recipe: any arrangement of these ingredients.
export function bag(out, n, items, extra = {}) {
  const cells = items.reduce((s, [, c]) => s + c, 0);
  return {
    out: [out, n], in: items.map(([k, c]) => [first(k), c]), alt: Object.fromEntries(items.map(([k]) => [first(k), idsOf(k)])),
    station: cells > 4 ? B.CRAFTING : null, grid: { bag: items }, ...extra,
  };
}

function tools(mat, m) {
  return [
    shaped(`${mat}_pickaxe`, 1, ['MMM', ' S ', ' S '], { M: m, S }),
    shaped(`${mat}_axe`, 1, ['MM', 'MS', ' S'], { M: m, S }),
    shaped(`${mat}_shovel`, 1, ['M', 'S', 'S'], { M: m, S }),
    shaped(`${mat}_sword`, 1, ['M', 'M', 'S'], { M: m, S }),
    shaped(`${mat}_hoe`, 1, ['MM', ' S', ' S'], { M: m, S }),
  ];
}
function armor(mat, m) {
  return [
    shaped(`${mat}_helmet`, 1, ['MMM', 'M M'], { M: m }),
    shaped(`${mat}_chestplate`, 1, ['M M', 'MMM', 'MMM'], { M: m }),
    shaped(`${mat}_leggings`, 1, ['MMM', 'M M', 'M M'], { M: m }),
    shaped(`${mat}_boots`, 1, ['M M', 'M M'], { M: m }),
  ];
}

export const BASE_RECIPES = [
  ...LOGS.map((l) => bag(P, 4, [[bi(l), 1]], { log: l })),
  shaped(S, 4, ['P', 'P'], { P: PL }),
  shaped(bi(B.CRAFTING), 1, ['PP', 'PP'], { P: PL }),
  shaped(bi(SB.TORCH), 4, ['K', 'S'], { K: ['coal', 'charcoal'], S }),
  shaped(bi(SB.CAMPFIRE), 1, [' S ', 'SKS', 'PPP'], { S, K: ['coal', 'charcoal'], P: PL }),
  bag('mushroom_stew', 1, [[bi(B.MUSHROOM), 2], [PL, 1]]),
  shaped(bi(B.SANDSTONE), 1, ['XX', 'XX'], { X: bi(B.SAND) }),
  ...tools('wood', PL),
  ...tools('stone', C),
  ...tools('iron', 'iron_ingot'),
  ...tools('diamond', 'diamond'),
  shaped('gold_hoe', 1, ['MM', ' S', ' S'], { M: 'gold_ingot', S }),
  shaped(bi(B.FURNACE), 1, ['CCC', 'C C', 'CCC'], { C }),
  shaped(bi(SB.STOVE), 1, ['III', 'IFI', 'CCC'], { I: 'iron_ingot', F: bi(B.FURNACE), C }),
  shaped('glass_bottle', 3, ['G G', ' G '], { G: bi(B.GLASS) }),
  // New woods -> planks, bamboo.
  bag(bi(B.CHERRY_PLANKS), 4, [[bi(B.CHERRY_LOG), 1]]), bag(bi(B.ACACIA_PLANKS), 4, [[bi(B.ACACIA_LOG), 1]]),
  bag(bi(B.MANGROVE_PLANKS), 4, [[bi(B.MANGROVE_LOG), 1]]), bag(bi(B.BAMBOO_PLANKS), 2, [[bi(B.BAMBOO_BLOCK), 1]]),
  // Copper, ruby, sapphire, amethyst gear.
  shaped('copper_sword', 1, ['X', 'X', 'S'], { X: 'copper_ingot', S }), shaped('copper_pickaxe', 1, ['XXX', ' S ', ' S '], { X: 'copper_ingot', S }),
  shaped('copper_axe', 1, ['XX', 'XS', ' S'], { X: 'copper_ingot', S }), shaped('copper_shovel', 1, ['X', 'S', 'S'], { X: 'copper_ingot', S }),
  shaped('ruby_sword', 1, ['X', 'X', 'S'], { X: 'ruby', S }), shaped('sapphire_sword', 1, ['X', 'X', 'S'], { X: 'sapphire', S }),
  shaped('amethyst_pickaxe', 1, ['XXX', ' S ', ' S '], { X: 'amethyst_shard', S }),
  // Building and furniture.
  shaped(bi(B.LADDER), 3, ['S S', 'SSS', 'S S'], { S }),
  shaped(bi(B.FENCE), 3, ['PSP', 'PSP'], { P, S }),
  shaped(bi(B.SLAB_PLANK), 6, ['PPP'], { P }), shaped(bi(B.SLAB_STONE), 6, ['CCC'], { C }),
  shaped(bi(B.STAIRS_PLANK), 4, ['P  ', 'PP ', 'PPP'], { P }), shaped(bi(B.STAIRS_STONE), 4, ['C  ', 'CC ', 'CCC'], { C }),
  shaped(bi(B.PANE), 16, ['GGG', 'GGG'], { G: bi(B.GLASS) }), shaped(bi(B.IRON_BARS), 16, ['III', 'III'], { I: 'iron_ingot' }),
  shaped(bi(B.BARREL), 1, ['PSP', 'P P', 'PSP'], { P, S: bi(B.SLAB_PLANK) }),
  shaped(bi(B.TABLE), 1, ['SSS', 'P P'], { S: bi(B.SLAB_PLANK), P }), shaped(bi(B.CHAIR), 1, ['P  ', 'PPP', 'S S'], { P, S }),
  shaped(bi(B.CRATE_SMALL), 2, ['PSP', 'SPS', 'PSP'], { P, S }), shaped(bi(B.LANTERN), 1, ['III', 'ITI', 'III'], { I: 'iron_ingot', T: bi(SB.TORCH) }),
  shaped(bi(B.BOOKSHELF), 1, ['PPP', 'SSS', 'PPP'], { P, S }), shaped(bi(B.QUARTZ), 1, ['QQ', 'QQ'], { Q: 'quartz_crystal' }),
  ...FLUFFS.map((f, i) => shaped(bi(B.CARPET_COLOR + i), 3, ['FF'], { F: f })),
  shaped(bi(SB.BREWING), 1, [' R ', 'CCC'], { R: 'stick', C }),
  shaped(bi(SB.CLAIM), 1, ['GIG', 'IEI', 'GIG'], { G: 'gold_ingot', I: 'iron_ingot', E: 'emerald' }),
  shaped(bi(SB.PRIVATE_CHEST), 1, ['PPP', 'PIP', 'PPP'], { P: PL, I: 'iron_ingot' }),
  shaped('saddle', 1, ['HHH', 'HIH', '   '], { H: 'hide', I: 'iron_ingot' }),
  shaped(bi(SB.TRADER), 1, ['GGG', 'IEI', 'III'], { G: bi(B.GLASS), I: 'iron_ingot', E: 'emerald' }),
  shaped(bi(B.ENDER_CHEST), 1, ['CCC', 'CAC', 'CCC'], { C, A: 'amethyst_shard' }),
  // Farming food.
  shaped('bread', 1, ['WWW'], { W: 'wheat' }),
  bag('beet_soup', 1, [['beetroot', 4]]),
  bag('veggie_stew', 1, [['carrot', 1], ['potato', 1], ['beetroot', 1]]),
  bag('bone_meal', 3, [['bone', 1]]),
  bag('cookie', 4, [['bread', 1], ['apple', 1]]),
  bag('pumpkin_pie', 1, [[bi(B.PUMPKIN), 1], ['bread', 1]]),
  bag('burger', 1, [['bread', 1], ['steak', 1]]),
  bag('sushi', 2, [['raw_fish', 1], [bi(B.OAK_LEAF), 1]]),
  bag('pizza_slice', 2, [['bread', 1], ['cheese', 1]]),
  bag('cake_slice', 2, [['bread', 1], ['berries', 1], ['apple', 1]]),
  bag('donut', 2, [['bread', 1], ['berries', 1]]),
  shaped(bi(B.CHEST_SMALL), 1, ['PPP', 'P P', 'PPP'], { P: PL }),
  shaped(bi(SB.LOOM), 1, ['TT', 'PP'], { T: 'silk', P: PL }),
  shaped(bi(SB.BEDROLL), 1, ['FFF', 'PPP'], { F: FLUFFS, P: PL }),
  shaped('bow', 1, [' ST', 'S T', ' ST'], { S, T: 'silk' }),
  shaped('arrow', 4, ['F', 'S'], { F: 'flint', S }),
  shaped(bi(B.LAMP), 1, [' G ', 'GTG', ' G '], { G: bi(B.GLASS), T: bi(SB.TORCH) }),
  shaped(bi(B.LANTERN_HANG), 1, ['I', 'T'], { I: 'iron_ingot', T: bi(SB.TORCH) }),
  shaped(bi(B.TNT), 1, ['XSX', 'SXS', 'XSX'], { X: 'blast_powder', S: bi(B.SAND) }),
  shaped('shears', 1, [' I', 'I '], { I: 'iron_ingot' }),
  ...armor('leather', 'hide'),
  ...armor('iron', 'iron_ingot'),
  ...armor('diamond', 'diamond'),
  shaped('golden_apple', 1, ['GGG', 'GAG', 'GGG'], { G: 'gold_ingot', A: 'apple' }),
  bag('bread', 3, [[bi(B.HAY), 1]]),
  shaped(bi(B.BRICKS), 4, ['XX', 'XX'], { X: bi(B.STONE) }),
  shaped(bi(B.STONE_TILES), 4, ['XX', 'XX'], { X: bi(B.POLISHED) }),
  shaped(bi(B.SLAB_STONE), 6, ['CCC'], { C }),
  shaped(bi(B.SLAB_PLANK), 6, ['PPP'], { P }),
  shaped(bi(B.STAIRS_STONE), 4, ['C  ', 'CC ', 'CCC'], { C }),
  shaped(bi(B.STAIRS_PLANK), 4, ['P  ', 'PP ', 'PPP'], { P }),
  shaped(bi(B.FENCE), 3, ['PSP', 'PSP'], { P, S }),
  shaped(bi(B.LADDER), 3, ['S S', 'SSS', 'S S'], { S }),
  shaped(bi(B.TABLE), 1, ['PPP', 'S S'], { P, S }),
  shaped(bi(B.CHAIR), 1, ['S  ', 'PPP', 'S S'], { P, S }),
  shaped(bi(B.BARREL), 1, ['PSP', 'P P', 'PSP'], { P, S: bi(B.SLAB_PLANK) }),
  shaped(bi(B.BOOKSHELF), 1, ['PPP', 'HHH', 'PPP'], { P, H: 'hide' }),
  shaped(bi(B.PANE), 16, ['GGG', 'GGG'], { G: bi(B.GLASS) }),
  shaped(bi(B.IRON_BARS), 16, ['III', 'III'], { I: 'iron_ingot' }),
  shaped(bi(B.CARPET), 3, ['FF'], { F: FLUFFS }),
  shaped(bi(B.GOLD_BLOCK), 1, ['XXX', 'XXX', 'XXX'], { X: 'gold_ingot' }),
  shaped(bi(B.DIAMOND_BLOCK), 1, ['XXX', 'XXX', 'XXX'], { X: 'diamond' }),
  bag('gold_ingot', 9, [[bi(B.GOLD_BLOCK), 1]]),
  bag('diamond', 9, [[bi(B.DIAMOND_BLOCK), 1]]),
  bag(bi(B.FLUFF + 5), 1, [['silk', 4]]),
  // ---- content batch: buckets, gear, throwables
  shaped('bucket', 1, ['I I', ' I '], { I: 'iron_ingot' }),
  shaped('shield', 1, ['PIP', 'PPP', ' P '], { P: PL, I: 'iron_ingot' }),
  shaped('crossbow', 1, ['SIS', 'T T', ' S '], { S, I: 'iron_ingot', T: 'silk' }),
  shaped('fishing_rod', 1, ['  S', ' ST', 'S T'], { S, T: 'silk' }),
  bag('ender_pearl', 2, [['amethyst_shard', 2], ['emerald', 1]]),
  // Survival dimensions.
  bag('spark_striker', 1, [['iron_ingot', 1], ['flint', 1]]),
  bag('ember_dust', 2, [['ember_rod', 1]]),
  bag('seeker_eye', 1, [['ender_pearl', 1], ['ember_dust', 1]]),
  bag('sky_rocket', 3, [['blast_powder', 1], ['silk', 1]]),
  shaped(bi(B.CINDER_BRICKS), 4, ['XX', 'XX'], { X: bi(B.CINDERROCK) }),
  shaped(bi(B.FARSTONE_BRICKS), 4, ['XX', 'XX'], { X: bi(B.FARSTONE) }),
  shaped(bi(B.VIOLET_TILES), 4, ['XX', 'XX'], { X: 'shell_shard' }),
  shaped(bi(B.EMBERGLOW), 1, ['XX', 'XX'], { X: 'ember_dust' }),
  bag('snowball', 4, [[bi(B.ICE), 1]]),
  ...SPLASHABLE.map((id) => bag(`splash_${id}`, 1, [[id, 1], ['blast_powder', 1]])),
  // ---- content batch: building blocks
  shaped(bi(B.SMOOTH_STONE), 2, ['XX'], { X: bi(B.POLISHED) }),
  bag(bi(B.DARK_STONE), 2, [[C, 1], [['coal', 'charcoal'], 1]]),
  shaped(bi(B.POLISHED_DARK), 4, ['XX', 'XX'], { X: bi(B.DARK_STONE) }),
  shaped(bi(B.DARK_BRICKS), 4, ['XX', 'XX'], { X: bi(B.POLISHED_DARK) }),
  shaped(bi(B.DARK_PILLAR), 2, ['X', 'X'], { X: bi(B.POLISHED_DARK) }),
  shaped(bi(B.SMOOTH_SANDSTONE), 4, ['XX', 'XX'], { X: bi(B.SANDSTONE) }),
  shaped(bi(B.SAND_PILLAR), 2, ['X', 'X'], { X: bi(B.SMOOTH_SANDSTONE) }),
  shaped(bi(B.PILLAR), 2, ['X', 'X'], { X: bi(B.QUARTZ) }),
  shaped(bi(B.MUD_BRICKS), 4, ['XX', 'XX'], { X: bi(B.MUD) }),
  shaped(bi(B.BLUE_TILES), 8, ['XXX', 'XSX', 'XXX'], { X: bi(B.POLISHED), S: 'sapphire' }),
  shaped(bi(B.RED_BRICK), 4, ['XX', 'XX'], { X: bi(B.TERRACOTTA) }),
  shaped(bi(B.TERRACOTTA_BRICKS), 4, ['XX', 'XX'], { X: [bi(B.TERRA_ORANGE), bi(B.TERRA_CREAM), bi(B.TERRA_BROWN)] }),
  shaped(bi(B.WHITE_BRICKS), 4, ['XX', 'XX'], { X: bi(B.SMOOTH_STONE) }),
  shaped(bi(B.LAVENDER_BRICKS), 4, ['XA', 'AX'], { X: bi(B.BRICKS), A: 'amethyst_shard' }),
  shaped(bi(B.PACKED_ICE), 1, ['II', 'II'], { I: bi(B.ICE) }),
  shaped(bi(B.AMBER_LAMP), 2, ['PGP', 'GTG', 'PGP'], { P: PL, G: bi(B.GLASS), T: bi(SB.TORCH) }),
  shaped(bi(B.SEA_LAMP), 2, ['QGQ', 'GTG', 'QGQ'], { Q: 'quartz_crystal', G: bi(B.GLASS), T: bi(SB.TORCH) }),
  ...GLASS_COLORS.map((_, i) => shaped(bi(B.GLASS_COLOR + i), 8, ['GGG', 'GDG', 'GGG'], { G: bi(B.GLASS), D: [bi(B.FLUFF), bi(B.FLUFF + 3), bi(B.FLUFF + 2), bi(B.FLUFF + 4), 'amethyst_shard', 'coal'][i] })),
  ...FLUFFS.map((f, i) => bag(bi(B.PLASTER + i), 4, [[bi(B.SAND), 2], [bi(B.GRAVEL), 1], [f, 1]])),
  bag(bi(B.BAMBOO_BLOCK), 1, [[bi(B.BAMBOO), 4]]),
  shaped(S, 2, ['B', 'B'], { B: bi(B.BAMBOO) }),
  // Slabs, stairs and fences for every wood.
  ...WOOD_SET.flatMap(([key, , , planks]) => [
    shaped(bi(B[`SLAB_${key}`]), 6, ['PPP'], { P: bi(planks) }),
    shaped(bi(B[`STAIRS_${key}`]), 4, ['P  ', 'PP ', 'PPP'], { P: bi(planks) }),
    shaped(bi(B[`FENCE_${key}`]), 3, ['PSP', 'PSP'], { P: bi(planks), S }),
  ]),
];

// Vehicles (game/vehicles.js): wheels from iron and coal, then a few simple
// vehicles at the crafting table. The rest are Creative / Raid finds.
BASE_RECIPES.push(
  shaped('veh_wheel', 2, ['KIK', 'I I', 'KIK'], { K: ['coal', 'charcoal'], I: 'iron_ingot' }),
  shaped('veh_motorbike', 1, ['  I', 'III', 'W W'], { I: 'iron_ingot', W: 'veh_wheel' }),
  shaped('veh_car', 1, [' G ', 'III', 'WIW'], { G: bi(B.GLASS), I: 'iron_ingot', W: 'veh_wheel' }),
  shaped('veh_pickup', 1, ['GII', 'III', 'WIW'], { G: bi(B.GLASS), I: 'iron_ingot', W: 'veh_wheel' }),
  shaped('veh_offroader', 1, ['I I', 'III', 'WIW'], { I: 'iron_ingot', W: 'veh_wheel' }),
  shaped('veh_boat', 1, ['P P', 'PIP', 'PPP'], { P: PL, I: 'iron_ingot' }),
);

// ---- the building set (buildset.js): dyes, colour blocks, stone families,
// woods, furniture and decor.
const dye = (k) => `dye_${k.toLowerCase()}`;
const G = bi(B.GLASS), I = 'iron_ingot';
const fur = (k) => ({ OAK: P, DARK: bi(B.PLANKS_DARK), CHERRY: bi(B.CHERRY_PLANKS), ACACIA: bi(B.ACACIA_PLANKS), MANGROVE: bi(B.MANGROVE_PLANKS), BAMBOO: bi(B.BAMBOO_PLANKS) })[k] ?? bi(B[`${k}_PLANKS`]);
const slabStairs = (key, src) => [shaped(bi(B[`SLAB_${key}`]), 6, ['XXX'], { X: src }), shaped(bi(B[`STAIRS_${key}`]), 4, ['X  ', 'XX ', 'XXX'], { X: src })];
export const BUILD_RECIPES = [
  // Dyes from flowers, plants and minerals; mixed dyes from two others.
  bag(dye('WHITE'), 2, [['bone', 1]]), bag(dye('BLACK'), 2, [[['coal', 'charcoal'], 1]]), bag(dye('RED'), 2, [[bi(B.FLOWER_RED), 1]]),
  bag(dye('YELLOW'), 2, [[bi(B.FLOWER_YELLOW), 1]]), bag(dye('GREEN'), 2, [[bi(B.CACTUS), 1]]), bag(dye('BLUE'), 2, [['sapphire', 1]]),
  bag(dye('BROWN'), 2, [[bi(B.CAP_BROWN), 1]]), bag(dye('PURPLE'), 2, [['amethyst_shard', 1]]),
  bag(dye('GRAY'), 2, [[dye('BLACK'), 1], [dye('WHITE'), 1]]), bag(dye('LIGHT_GRAY'), 2, [[dye('GRAY'), 1], [dye('WHITE'), 1]]),
  bag(dye('ORANGE'), 2, [[dye('RED'), 1], [dye('YELLOW'), 1]]), bag(dye('LIME'), 2, [[dye('GREEN'), 1], [dye('WHITE'), 1]]),
  bag(dye('CYAN'), 2, [[dye('GREEN'), 1], [dye('BLUE'), 1]]), bag(dye('LIGHT_BLUE'), 2, [[dye('BLUE'), 1], [dye('WHITE'), 1]]),
  bag(dye('MAGENTA'), 2, [[dye('PURPLE'), 1], [dye('PINK'), 1]]), bag(dye('PINK'), 2, [[dye('RED'), 1], [dye('WHITE'), 1]]),
  ...COLOURS.flatMap(([k]) => {
    const D = dye(k), r = [
      bag(bi(B[`POWDER_${k}`]), 8, [[bi(B.SAND), 4], [bi(B.GRAVEL), 4], [D, 1]]),
      shaped(bi(B[`TERRA_${k}`]), 8, ['XXX', 'XDX', 'XXX'], { X: bi(B.TERRACOTTA), D }),
      shaped(bi(B[`CBRICK_${k}`]), 4, ['XX', 'XX'], { X: bi(B[`CONCRETE_${k}`]) }),
      shaped(bi(B[`MOSAIC_${k}`]), 4, ['XX', 'XX'], { X: bi(B[`TERRA_${k}`]) }),
      bag(bi(B[`LAMP_${k}`]), 1, [[bi(B.LAMP), 1], [D, 1]]),
      shaped(bi(B[`PANE_${k}`]), 16, ['XXX', 'XXX'], { X: bi(B[`GLASS_${k}`]) }),
      ...slabStairs(`CONCRETE_${k}`, bi(B[`CONCRETE_${k}`])),
      shaped(bi(B[`SOFA_${k}`]), 1, ['F  ', 'FFF', 'PPP'], { F: bi(B[`FLUFF_${k}`]), P: PL }),
    ];
    if (B[`GLASS_${k}`] >= 256) r.push(shaped(bi(B[`GLASS_${k}`]), 8, ['GGG', 'GDG', 'GGG'], { G, D }));
    if (B[`FLUFF_${k}`] >= 256) r.push(bag(bi(B[`FLUFF_${k}`]), 1, [[FLUFFS, 1], [D, 1]]), shaped(bi(B[`CARPET_${k}`]), 3, ['XX'], { X: bi(B[`FLUFF_${k}`]) }));
    return r;
  }),
  ...STONES.flatMap(([k, , , col]) => [
    bag(bi(B[k]), 2, [[C, 2], [dye(col), 1]]),
    shaped(bi(B[`${k}_POLISHED`]), 4, ['XX', 'XX'], { X: bi(B[k]) }),
    shaped(bi(B[`${k}_BRICKS`]), 4, ['XX', 'XX'], { X: bi(B[`${k}_POLISHED`]) }),
    shaped(bi(B[`${k}_TILES`]), 4, ['XX', 'XX'], { X: bi(B[`${k}_BRICKS`]) }),
    bag(bi(B[`${k}_MOSSY`]), 1, [[bi(B[`${k}_BRICKS`]), 1], [[bi(B.VINE), bi(B.MOSS)], 1]]),
    shaped(bi(B[`${k}_CHISELED`]), 1, ['X', 'X'], { X: bi(B[`SLAB_${k}`]) }),
    ...slabStairs(k, bi(B[`${k}_POLISHED`])), ...slabStairs(`${k}_BRICK`, bi(B[`${k}_BRICKS`])),
    shaped(bi(B[`WALL_${k}`]), 6, ['XXX', 'XXX'], { X: bi(B[`${k}_BRICKS`]) }),
  ]),
  ...[['COBBLE', C], ['SLATE_BRICK', bi(B.BRICKS)], ['MOSSY_BRICK', bi(B.BRICKS_MOSSY)], ['RED_BRICK', bi(B.RED_BRICK)], ['SANDSTONE', bi(B.SANDSTONE)], ['SMOOTH_SANDSTONE', bi(B.SMOOTH_SANDSTONE)],
    ['QUARTZ', bi(B.QUARTZ)], ['DARK_BRICK', bi(B.DARK_BRICKS)], ['MUD_BRICK', bi(B.MUD_BRICKS)], ['WHITE_BRICK', bi(B.WHITE_BRICKS)], ['POLISHED_DARK', bi(B.POLISHED_DARK)],
    ['SMOOTH_STONE', bi(B.SMOOTH_STONE)], ['STONE_TILE', bi(B.STONE_TILES)], ['TERRACOTTA_BRICK', bi(B.TERRACOTTA_BRICKS)]].flatMap(([k, src]) => [...slabStairs(k, src), shaped(bi(B[`WALL_${k}`]), 6, ['XXX', 'XXX'], { X: src })]),
  bag(bi(B.MOSSY_COBBLE), 1, [[C, 1], [[bi(B.VINE), bi(B.MOSS)], 1]]),
  bag(bi(B.OVERGROWN_STONE), 1, [[bi(B.STONE), 1], [[bi(B.VINE), bi(B.MOSS)], 1]]),
  shaped(bi(B.CHISELED_STONE), 1, ['X', 'X'], { X: bi(B.SLAB_STONE) }),
  // New woods: logs from a sapling's cousin (any log + a hint), planks, shapes.
  bag(bi(B.PINE_LOG), 1, [[bi(B.OAK_LOG), 1], [bi(B.FERN), 1]]), bag(bi(B.WALNUT_LOG), 1, [[bi(B.LOG_DARK), 1], [dye('BROWN'), 1]]), bag(bi(B.ASHWOOD_LOG), 1, [[bi(B.LOG), 1], ['bone', 1]]),
  ...NEW_WOODS.flatMap(([k]) => [bag(bi(B[`${k}_PLANKS`]), 4, [[bi(B[`${k}_LOG`]), 1]]), ...slabStairs(k, bi(B[`${k}_PLANKS`])), shaped(bi(B[`FENCE_${k}`]), 3, ['PSP', 'PSP'], { P: bi(B[`${k}_PLANKS`]), S })]),
  shaped(bi(B.PARQUET), 4, ['AB', 'BA'], { A: P, B: bi(B.PLANKS_DARK) }), bag(bi(B.WEATHERED_PLANKS), 2, [[PL, 2], [bi(B.GRAVEL), 1]]),
  bag(bi(B.WHITE_PLANKS), 4, [[PL, 4], [dye('WHITE'), 1]]), shaped(bi(B.LOG_CABIN), 2, ['L', 'L'], { L: bi(B.OAK_LOG) }),
  // Furniture.
  ...['OAK', 'DARK', 'CHERRY', 'ACACIA', 'MANGROVE', 'BAMBOO', 'PINE', 'WALNUT', 'ASHWOOD'].flatMap((k) => {
    const W = fur(k);
    return [
      shaped(bi(B[`CHAIR_${k}`]), 2, ['W  ', 'WWW', 'S S'], { W, S }), shaped(bi(B[`TABLE_${k}`]), 1, ['WWW', 'S S', 'S S'], { W, S }),
      shaped(bi(B[`BENCH_${k}`]), 2, ['W  ', 'WWW', 'SWS'], { W, S }), shaped(bi(B[`STOOL_${k}`]), 2, ['WW', 'SS'], { W, S }),
      shaped(bi(B[`CUPBOARD_${k}`]), 1, ['WWW', 'W W', 'WWW'], { W }),
    ];
  }),
  // Decor and lights.
  shaped(bi(B.BARREL_DARK), 1, ['PSP', 'P P', 'PSP'], { P: bi(B.PLANKS_DARK), S }),
  ...['RED', 'BLUE', 'YELLOW', 'GREEN', 'GRAY'].map((k) => shaped(bi(B[`DRUM_${k}`]), 1, ['I I', 'IDI', 'III'], { I, D: dye(k) })),
  shaped(bi(B.TRASH_CAN), 1, ['I I', 'I I', 'III'], { I }), shaped(bi(B.BIN_GREEN), 1, ['IDI', 'I I', 'III'], { I, D: dye('GREEN') }), shaped(bi(B.BIN_BLUE), 1, ['IDI', 'I I', 'III'], { I, D: dye('BLUE') }),
  shaped(bi(B.BASKET), 1, ['R R', 'RRR'], { R: bi(B.HAY) }),
  shaped(bi(B.MAILBOX_RED), 1, ['III', 'IDI', ' I '], { I, D: dye('RED') }), shaped(bi(B.MAILBOX_BLUE), 1, ['III', 'IDI', ' I '], { I, D: dye('BLUE') }),
  bag(bi(B.CRATE_DARK), 1, [[bi(B.CRATE), 1], [['coal', 'charcoal'], 1]]), shaped(bi(B.CRATE_STEEL), 2, ['III', 'I I', 'III'], { I }),
  bag(bi(B.CRATE_SUPPLY), 1, [[bi(B.CRATE), 1], [dye('GREEN'), 1]]), bag(bi(B.CRATE_FRUIT), 1, [[bi(B.CRATE_SMALL), 1], ['apple', 1]]),
  shaped(bi(B.WALL_SHELF), 2, ['PPP', 'S S'], { P: PL, S }), shaped(bi(B.PANTRY_SHELF), 1, ['PPP', 'PGP', 'PPP'], { P: PL, G }), shaped(bi(B.TOOL_RACK), 1, ['PIP'], { P: PL, I }),
  ...[['POT_RED', bi(B.FLOWER_RED)], ['POT_YELLOW', bi(B.FLOWER_YELLOW)], ['POT_FERN', bi(B.FERN)], ['POT_CACTUS', bi(B.CACTUS)], ['POT_TREE', bi(B.SAPLING)], ['POT_TULIP', dye('PINK')]]
    .map(([k, f]) => shaped(bi(B[k]), 1, ['F', 'T'], { F: f, T: bi(B.TERRACOTTA) })),
  shaped(bi(B.TABLE_LAMP), 1, ['F', 'T', 'I'], { F: FLUFFS, T: bi(SB.TORCH), I }), shaped(bi(B.FLOOR_LAMP), 1, ['F', 'T', 'I'], { F: FLUFFS, T: bi(SB.TORCH), I: S }),
  shaped(bi(B.STREET_LAMP), 1, ['IGI', ' I ', ' I '], { I, G: bi(B.LAMP) }), shaped(bi(B.WALL_LANTERN), 2, ['II', 'TI'], { I, T: bi(SB.TORCH) }),
  shaped(bi(B.PAPER_LANTERN_RED), 2, ['F', 'T', 'F'], { F: bi(B.FLUFF), T: bi(SB.TORCH) }), shaped(bi(B.PAPER_LANTERN_WHITE), 2, ['F', 'T', 'F'], { F: bi(B.FLUFF + 5), T: bi(SB.TORCH) }),
  shaped(bi(B.CEILING_LIGHT), 2, ['III', 'GLG'], { I, G, L: bi(B.LAMP) }), shaped(bi(B.LIGHT_PANEL), 2, ['GLG'], { G, L: bi(B.LAMP) }),
  shaped(bi(B.GLOW_STRIP), 2, ['GLG'], { G, L: bi(B.LAMP_CYAN) }), shaped(bi(B.ENERGY_CORE), 1, ['IAI', 'ALA', 'IAI'], { I, A: 'amethyst_shard', L: bi(B.LAMP) }),
  shaped(bi(B.PLAQUE_BRASS), 2, ['GG'], { G: 'gold_ingot' }), shaped(bi(B.PLAQUE_WOOD), 2, ['PP'], { P: PL }), shaped(bi(B.PLAQUE_STONE), 2, ['XX'], { X: bi(B.POLISHED) }),
  bag(bi(B.WANTED_BOARD), 1, [[PL, 2], [S, 1]]), shaped(bi(B.WALL_CLOCK), 1, ['PPP', 'PGP', 'PPP'], { P: PL, G: 'gold_ingot' }),
  shaped(bi(B.VENT), 2, ['III', '   ', 'III'], { I }), shaped(bi(B.GRATE), 4, ['I I', ' I ', 'I I'], { I }),
  shaped(bi(B.PIPE_STEEL), 4, ['I', 'I', 'I'], { I }), shaped(bi(B.PIPE_STEEL_H), 4, ['III'], { I }), shaped(bi(B.PIPE_COPPER), 4, ['I', 'I', 'I'], { I: 'copper_ingot' }),
  shaped(bi(B.PIPE_COPPER_H), 4, ['III'], { I: 'copper_ingot' }), bag(bi(B.PIPE_VALVE), 1, [[bi(B.PIPE_STEEL), 1], [dye('RED'), 1]]),
  shaped(bi(B.COUNTER), 1, ['XXX', 'WWW', 'WWW'], { X: bi(B.POLISHED), W: bi(B.WHITE_PLANKS) }), bag(bi(B.COUNTER_SINK), 1, [[bi(B.COUNTER), 1], ['bucket', 1]]),
  shaped(bi(B.OVEN), 1, ['III', 'IFI', 'III'], { I, F: bi(B.FURNACE) }), shaped(bi(B.FRIDGE), 1, ['III', 'ISI', 'III'], { I, S: bi(B.SNOW) }), bag(bi(B.FRIDGE_STEEL), 1, [[bi(B.FRIDGE), 1], [I, 1]]),
  shaped(bi(B.MICROWAVE), 1, ['III', 'IGI'], { I, G }),
  shaped(bi(B.TV_FLAT), 1, ['III', 'IGI', ' I '], { I, G: bi(B.GLASS_LIGHT_BLUE) }), shaped(bi(B.TV_RETRO), 1, ['PPP', 'PGP', 'PPP'], { P: PL, G: bi(B.GLASS_LIGHT_BLUE) }),
  bag(bi(B.DESK_COMPUTER), 1, [[bi(B.TV_FLAT), 1], [PL, 1], [I, 1]]), shaped(bi(B.LAPTOP), 1, ['G', 'I'], { G: bi(B.GLASS_LIGHT_BLUE), I }),
  shaped(bi(B.SERVER_RACK), 1, ['III', 'ILI', 'III'], { I, L: bi(B.LAMP_LIME) }), shaped(bi(B.GAME_CABINET), 1, ['DGD', 'DID', 'DDD'], { D: bi(B.CONCRETE_PURPLE), G: bi(B.GLASS_LIGHT_BLUE), I }),
  shaped(bi(B.BOLLARD), 2, ['I', 'I'], { I }), shaped(bi(B.TRAFFIC_CONE), 2, [' D ', 'DWD'], { D: dye('ORANGE'), W: FLUFFS }), shaped(bi(B.HYDRANT), 1, ['I', 'D', 'I'], { I, D: dye('RED') }),
  shaped(bi(B.METAL_BENCH), 1, ['I  ', 'PPP', 'I I'], { I, P: PL }), shaped(bi(B.SIGN_POST), 2, ['DDD', ' I ', ' I '], { D: dye('GREEN'), I }),
  shaped(bi(B.PLANTER), 1, ['H', 'C'], { H: bi(B.HEDGE), C: bi(B.CONCRETE_LIGHT_GRAY) }),
  shaped(bi(B.IRON_FENCE), 6, ['III', 'III'], { I }), shaped(bi(B.GLASS_RAILING), 6, ['GGG', 'III'], { G, I }), shaped(bi(B.PICKET_FENCE), 6, ['WSW', 'WSW'], { W: bi(B.WHITE_PLANKS), S }),
  shaped(bi(B.CHAIN_FENCE), 8, ['I I', ' I ', 'I I'], { I }),
  shaped(bi(B.WINDOW_WOOD), 4, [' P ', 'PGP', ' P '], { P: PL, G }), shaped(bi(B.WINDOW_ARCH), 4, [' Q ', 'QGQ', ' Q '], { Q: bi(B.QUARTZ), G }),
  shaped(bi(B.WINDOW_LEADED), 4, [' I ', 'IGI', ' I '], { I: S, G }), shaped(bi(B.WINDOW_MODERN), 4, [' I ', 'IGI', ' I '], { I, G }),
  shaped(bi(B.SHUTTER), 2, ['PP', 'PP'], { P: bi(B.GREEN_PLANKS) }),
  shaped(bi(B.DOOR_OAK), 2, ['PP', 'PP', 'PP'], { P }), shaped(bi(B.DOOR_DARK), 2, ['PP', 'PP', 'PP'], { P: bi(B.PLANKS_DARK) }), shaped(bi(B.DOOR_IRON), 2, ['II', 'II', 'II'], { I }),
  shaped(bi(B.DOOR_GLASS), 2, ['IG', 'IG', 'IG'], { I, G }),
  ...[['RED', 'RED'], ['GREEN', 'GREEN'], ['BLUE', 'BLUE']].map(([k, c]) => shaped(bi(B[`AWNING_${k}`]), 4, ['DWD', 'S S'], { D: dye(c), W: FLUFFS, S })),
  ...['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE', 'BLACK'].map((k) => shaped(bi(B[`BANNER_${k}`]), 1, ['FFF', 'FDF', ' S '], { F: FLUFFS, D: dye(k), S })),
  shaped(bi(B.THATCH), 2, ['HH', 'HH'], { H: bi(B.HAY) }), shaped(bi(B.BAMBOO_MAT), 2, ['BB', 'BB'], { B: bi(B.BAMBOO) }), bag(bi(B.REED_BLOCK), 2, [[bi(B.HAY), 1], [bi(B.BAMBOO), 1]]),
  bag(bi(B.SANDBAGS), 2, [[bi(B.SAND), 2], [FLUFFS, 1]]), shaped(bi(B.ANVIL_BLOCK), 1, ['III', ' I ', 'III'], { I }),
  shaped(bi(B.WELL_BUCKET), 1, ['SLS', 'S S', 'SBS'], { S, L: bi(B.OAK_LOG), B: 'bucket' }),
  bag(bi(B.RUBBLE), 2, [[C, 1], [bi(B.GRAVEL), 1]]), bag(bi(B.BROKEN_PILLAR), 1, [[bi(B.PILLAR), 1], [bi(B.GRAVEL), 1]]), bag(bi(B.FALLEN_COLUMN), 1, [[bi(B.PILLAR), 1], [C, 1]]),
  bag(bi(B.HAZARD), 4, [[I, 1], [dye('YELLOW'), 1], [dye('BLACK'), 1]]), shaped(bi(B.CORRUGATED), 4, ['I I', ' I '], { I }), shaped(bi(B.STEEL_PLATE), 2, ['II', 'II'], { I }),
  bag(bi(B.RUSTY_PLATE), 1, [[bi(B.STEEL_PLATE), 1], ['water_bucket', 1]]), shaped(bi(B.TREAD_PLATE), 2, ['II', 'II'], { I: bi(B.STEEL_PLATE) }),
  bag(bi(B.HULL_PLATE), 2, [[bi(B.STEEL_PLATE), 1], [dye('WHITE'), 1]]), bag(bi(B.TECH_PANEL), 2, [[bi(B.STEEL_PLATE), 1], [dye('CYAN'), 1]]),
  bag(bi(B.CIRCUIT), 1, [[I, 1], ['gold_ingot', 1], [dye('GREEN'), 1]]), shaped(bi(B.CONCRETE_BLOCKS), 4, ['CC', 'CC'], { C: bi(B.CONCRETE_LIGHT_GRAY) }),
  bag(bi(B.ASPHALT), 4, [[bi(B.GRAVEL), 2], [['coal', 'charcoal'], 1], [C, 1]]), bag(bi(B.ROAD_LINE), 1, [[bi(B.ASPHALT), 1], [dye('WHITE'), 1]]), shaped(bi(B.PAVEMENT), 4, ['XX', 'XX'], { X: bi(B.SMOOTH_STONE) }),
];
// Smelting additions: glazed tiles from fired clay, cracked bricks, glass.
export const BUILD_SMELT = {
  ...Object.fromEntries(COLOURS.map(([k]) => [bi(B[`TERRA_${k}`]), bi(B[`GLAZED_${k}`])])),
  ...Object.fromEntries(STONES.map(([k]) => [bi(B[`${k}_BRICKS`]), bi(B[`${k}_CRACKED`])])),
  [bi(B.BRICKS)]: bi(B.CRACKED_BRICKS), [bi(B.RED_BRICK)]: bi(B.CRACKED_RED_BRICK),
};
BASE_RECIPES.push(...BUILD_RECIPES);

// Dino Island extras: bone tools, fang spear, hide bows.
export const DINO_RECIPES = [
  ...tools('bone', 'bone').filter((r) => r.out[0] !== 'bone_sword' && r.out[0] !== 'bone_hoe'),
  shaped('bone_club', 1, ['B', 'B', 'S'], { B: 'bone', S }),
  shaped('fang_spear', 1, ['  F', ' B ', 'S  '], { F: 'rex_fang', B: 'bone', S }),
  shaped('bow', 1, [' SH', 'S H', ' SH'], { S, H: 'hide' }),
  shaped('arrow', 2, ['B', 'S'], { B: 'bone', S }),
];

// ------------------------------------------------------------ matching

const matches = (k, id) => (Array.isArray(k) ? k.includes(id) : k === id);

// cells: n*n array of stacks (or null). Returns the matching recipe or null.
export function matchGrid(recipes, cells, n) {
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  const filled = [];
  for (let i = 0; i < n * n; i++) if (cells[i]) { const x = i % n, y = (i / n) | 0; filled.push(cells[i].id); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (!filled.length) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const at = (x, y) => cells[(y0 + y) * n + x0 + x]?.id ?? null;
  for (const r of recipes) {
    const g = r.grid;
    if (!g) continue;
    if (g.rows) {
      if (g.w !== w || g.h !== h) continue;
      for (const mirror of [false, true]) {
        let ok = true;
        for (let y = 0; y < h && ok; y++) for (let x = 0; x < w && ok; x++) {
          const ch = g.rows[y][mirror ? w - 1 - x : x], id = at(x, y);
          ok = ch === ' ' ? id == null : id != null && matches(g.keys[ch], id);
        }
        if (ok) return r;
      }
    } else {
      const left = [...filled];
      let ok = left.length === g.bag.reduce((s, [, c]) => s + c, 0);
      for (const [k, c] of g.bag) {
        for (let j = 0; j < c && ok; j++) { const i = left.findIndex((id) => matches(k, id)); if (i < 0) ok = false; else left.splice(i, 1); }
      }
      if (ok && !left.length) return r;
    }
  }
  return null;
}

// Grid layout of a recipe for an n-grid: [[keyOrIds, cellIndex], ...], or
// null when it does not fit.
export function layoutOf(r, n) {
  const g = r.grid, out = [];
  if (g.rows) {
    if (g.w > n || g.h > n) return null;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const ch = g.rows[y][x]; if (ch !== ' ') out.push([g.keys[ch], y * n + x]); }
  } else {
    let i = 0;
    for (const [k, c] of g.bag) for (let j = 0; j < c; j++) out.push([k, i++]);
    if (i > n * n) return null;
  }
  return out;
}

// How many of each ingredient a recipe needs, alternatives pooled: [[ids, n]].
export function needsOf(r) {
  const g = r.grid, m = new Map();
  const addK = (k, c) => { const key = idsOf(k).join('|'); m.set(key, { ids: idsOf(k), n: (m.get(key)?.n ?? 0) + c }); };
  if (g.rows) for (const row of g.rows) for (const ch of row) { if (ch !== ' ') addK(g.keys[ch], 1); }
  else for (const [k, c] of g.bag) addK(k, c);
  return [...m.values()];
}

export const haveFor = (inv, r, extra = null) => needsOf(r).every(({ ids, n }) => ids.reduce((s, id) => s + inv.count(id) + (extra?.get(id) ?? 0), 0) >= n);
