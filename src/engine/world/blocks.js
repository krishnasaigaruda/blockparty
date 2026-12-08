// Block registry. IDs are 16-bit (worlds are Uint16Array); 256+ is the
// generated building set in buildset.js.
//
// hardness uses Minecraft units: a block takes ceil(30 * hardness / speed)
// ticks with the right tool, or ceil(100 * hardness / speed) when it
// needs a tool you are not holding (see breakTicks in game/rules.js).
//
// render:  'cube'   opaque full block
//          'cutout' full block with see-through pixels (leaves)
//          'glass'  translucent, drawn in a second pass
//          'ladder' thin panel against a wall
//          'cross'  two crossed sheets (plants, cobweb)
//          'liquid' water / lava
//          'shape'  built from boxes (slabs, stairs, fences, furniture...): see
//                   "shaped blocks" below. collide / collideAt give physics boxes,
//                   collideTop the standing height, variantOf / facing the facing
//                   family, placeVariant(id, yaw) the variant to place.
//          'none'   drawn as a model instead (beds)
// blast:   0 = broken by fireballs and TNT, 1 = only TNT, 2 = immune
import { TEAMS } from '../config.js';
import { addBuildingBlocks } from './buildset.js';

export const B = {
  AIR: 0,
  TURF: 1,
  LOAM: 2,
  SLATE: 3,
  COBBLE: 4,
  BRICKS: 5,
  LOG: 6,
  LEAF: 7,
  SAND: 8,
  TIMBER: 9,
  MOON: 10,
  VOID: 11,
  PRISM: 12,
  LOBBY_GLASS: 13,
  FORGE: 14,
  GOLD_GEN: 15,     // plate under a Gold generator
  DIAMOND_GEN: 16,  // plate under a Diamond generator
  BED: 17,
  LADDER: 18,   // 18..21, one per facing
  FLUFF: 24,    // 24..31, one per team color
  CLAY: 32,     // 32..39, one per team color
  // Map decoration.
  PLANKS_DARK: 40,
  ROOF: 41,
  LANTERN: 42,
  CRATE: 43,
  POLISHED: 44,
  GOLD_BLOCK: 45,
  DIAMOND_BLOCK: 46,
  BRICKS_MOSSY: 47,
  SNOW: 48,
  ICE: 49,
  SANDSTONE: 50,
  LEAF_AUTUMN: 51,
  CHEST: 52,
  LOG_DARK: 53,
  TNT: 54,          // placing it lights it straight away
  ENDER_CHEST: 55,  // personal storage, same contents in every ender chest
  // BlockParty: terrain, ores, liquids, plants and mode blocks.
  STONE: 60, BEDROCK: 61, GRAVEL: 62,
  COAL_ORE: 63, IRON_ORE: 64, GOLD_ORE: 65, DIAMOND_ORE: 66, EMERALD_ORE: 67,
  WATER: 68, LAVA: 69, OBSIDIAN: 70, GLASS: 71,
  PLANKS: 72, OAK_LOG: 73, OAK_LEAF: 74, JUNGLE_LOG: 75, JUNGLE_LEAF: 76,
  CACTUS: 77, PUMPKIN: 78, MELON: 79, HAY: 80, BOOKSHELF: 81, MUD: 82, MOSS: 83,
  CRAFTING: 84, FURNACE: 85, ONE_BLOCK: 86, CHECKPOINT: 87, FINISH: 88, START: 89,
  JUMP_PAD: 90, COBBLE_GEN: 91, QUARTZ: 92, RED_BRICK: 93, LAMP: 94, BARRIER: 95,
  TERRACOTTA: 96, PATH: 97,
  TALL_GRASS: 100, FERN: 101, FLOWER_RED: 102, FLOWER_YELLOW: 103, SAPLING: 104,
  MUSHROOM: 105, DEAD_BUSH: 106,
  // Shaped blocks and map-building blocks (painted by the blocks/art package).
  SLAB_STONE: 110, SLAB_PLANK: 111, STAIRS_STONE: 112, STAIRS_PLANK: 116,   // stairs: +0..3 facing
  PANE: 120, IRON_BARS: 121, FENCE: 122, RAIL: 123, COBWEB: 124, CHAIR: 125, // chair: +0..3 facing
  TABLE: 129, SHELF: 130, LANTERN_HANG: 131, LAVENDER_BRICKS: 132, STONE_TILES: 133, PILLAR: 134,
  YELLOW_TRIM: 135, HEDGE: 136, GREEN_PLANKS: 137, TERRACOTTA_BRICKS: 138, WINDOW: 139, CRATE_SMALL: 140,
  BARREL: 141, ROPE_COIL: 142, CARPET: 143, DARK_STONE: 144, WHITE_BRICKS: 145, COMMAND_BLOCK: 146, CARPET_COLOR: 148, GOLD_CHEST: 156, DIAMOND_CHEST: 157,
  CHERRY_LOG: 158, CHERRY_PLANKS: 159, CHERRY_LEAF: 160, ACACIA_LOG: 161, ACACIA_PLANKS: 162, ACACIA_LEAF: 163,
  MANGROVE_LOG: 164, MANGROVE_PLANKS: 165, MANGROVE_LEAF: 166, BAMBOO_BLOCK: 167, BAMBOO_PLANKS: 168,
  COPPER_ORE: 169, RUBY_ORE: 170, SAPPHIRE_ORE: 171, AMETHYST: 172, QUARTZ_ORE: 173, // 148..155 coloured carpets (fluff colours)
  CHEST_SMALL: 147,
  // Survival content batch: flowing liquids (levels), biome blocks, building blocks.
  WATER_FLOW: 56,   // 56..59 = flow level 1..4 (1 = strongest / falling)
  LAVA_FLOW: 22,    // 22..23 = flow level 1..2
  PODZOL: 98,
  RED_SAND: 174, TERRA_ORANGE: 175, TERRA_CREAM: 176, TERRA_BROWN: 177, VINE: 178, BAMBOO: 179, LILY_PAD: 180,
  MYCELIUM: 181, CAP_RED: 182, CAP_BROWN: 183, MUSH_STEM: 184, PACKED_ICE: 185,
  SMOOTH_STONE: 186, POLISHED_DARK: 187, SMOOTH_SANDSTONE: 188, MUD_BRICKS: 189, DARK_BRICKS: 190, BLUE_TILES: 191,
  GLASS_COLOR: 192,   // 192..197 stained glass
  PLASTER: 198,       // 198..205 plaster, one per team colour
  DARK_PILLAR: 206, SAND_PILLAR: 207, AMBER_LAMP: 208, SEA_LAMP: 209,
  WOOD_SHAPES: 210,   // 210..239: per wood (dark, cherry, acacia, mangrove, bamboo): slab, fence, stairs x4
  TRAMPOLINE: 240,    // bouncy pad: the physics (player/physics.js) bounces you, higher the further you fell
};

// Ladder facing = the direction the ladder's front points (away from its wall).
export const LADDER_FACINGS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

export const BLOCKS = [];

function def(id, o) {
  BLOCKS[id] = {
    id,
    name: o.name,
    tiles: o.tiles,
    render: o.render ?? 'cube',
    solid: o.solid ?? true,
    opaque: o.opaque ?? (o.render ?? 'cube') === 'cube',
    hardness: o.hardness ?? Infinity,
    tool: o.tool ?? null,
    needsTool: o.needsTool ?? false,
    minTier: o.minTier ?? 0,
    blast: o.blast ?? 2,
    height: o.height ?? 1,
    climbable: o.climbable ?? false,
    slip: o.slip ?? 0.6,
    team: o.team ?? -1,
    shopItem: o.shopItem ?? false,
    damage: o.damage ?? 0,       // hurts players touching it (lava, cactus)
    bounce: o.bounce ?? 0,       // launches players standing on it
    liquid: o.liquid ?? false,
    ...(o.liquidH !== undefined ? { liquidH: o.liquidH, flow: o.flow, fluid: o.fluid } : {}),   // flowing liquids
    ...(o.falls ? { falls: true } : {}),
    ...(o.chest ? { chest: o.chest } : {}),   // opens a chest inventory (gold / diamond chests pass it here)
    drop: o.drop,                // block id (or item id) dropped when broken
    // Shaped blocks (render 'shape'): see the "shaped blocks" section below.
    shape: o.shape ?? null,      // [[x0,y0,z0,x1,y1,z1, opts?], ...] in 1/16ths
    collide: o.collide ?? null,  // physics boxes, same units (null = full cell * height)
    conn: o.conn ?? null,        // connecting shape: { test(nb), build(mask), collide(mask), item }
    pass: o.pass ?? 'solid',     // 'glass' draws a shaped block in the translucent pass
    holes: o.holes ?? false,     // its tiles have see-through pixels (never cull neighbours against it)
    variantOf: o.variantOf ?? id, // facing families: the base id (STAIRS_STONE for STAIRS_STONE+2)
    facing: o.facing ?? -1,      // 0..3 = +x, -x, +z, -z (LADDER_FACINGS order)
    collideTop: o.collideTop ?? o.height ?? 1, // top of the collision boxes, in blocks
  };
}

const all = (t) => ({ top: t, bottom: t, side: t });

def(B.AIR, { name: 'Air', tiles: null, render: 'none', solid: false, opaque: false });
def(B.TURF, { name: 'Moss Turf', tiles: { top: 'turf_top', bottom: 'loam', side: 'turf_side' } });
def(B.LOAM, { name: 'Loam', tiles: all('loam') });
def(B.SLATE, { name: 'Slate', tiles: all('slate') });
def(B.COBBLE, { name: 'Cobble', tiles: all('cobble') });
def(B.BRICKS, { name: 'Slate Bricks', tiles: all('bricks') });
def(B.LOG, { name: 'Birch Log', tiles: { top: 'log_top', bottom: 'log_top', side: 'log_side' } });
def(B.LEAF, { name: 'Leaves', tiles: all('leaf'), render: 'cutout', opaque: false });
def(B.SAND, { name: 'Sand', tiles: all('sand') });
def(B.FORGE, { name: 'Forge', tiles: { top: 'forge_top', bottom: 'forge_side', side: 'forge_side' } });
def(B.GOLD_GEN, { name: 'Gold Generator', tiles: { top: 'goldgen_top', bottom: 'bricks', side: 'bricks' } });
def(B.DIAMOND_GEN, { name: 'Diamond Generator', tiles: { top: 'diagen_top', bottom: 'bricks', side: 'bricks' } });
def(B.PLANKS_DARK, { name: 'Dark Planks', tiles: all('planks_dark') });
def(B.ROOF, { name: 'Roof Tiles', tiles: all('roof') });
def(B.LANTERN, { name: 'Lantern Block', tiles: all('lantern') });
def(B.CRATE, { name: 'Crate', tiles: { top: 'crate_top', bottom: 'crate_top', side: 'crate_side' } });
def(B.POLISHED, { name: 'Polished Stone', tiles: all('polished') });
def(B.GOLD_BLOCK, { name: 'Gold Block', tiles: all('gold_block') });
def(B.DIAMOND_BLOCK, { name: 'Diamond Block', tiles: all('diamond_block') });
def(B.BRICKS_MOSSY, { name: 'Mossy Bricks', tiles: all('bricks_mossy') });
def(B.SNOW, { name: 'Snowy Turf', tiles: { top: 'snow_top', bottom: 'loam', side: 'snow_side' } });
def(B.ICE, { name: 'Ice', tiles: all('ice'), slip: 0.98 });
def(B.SANDSTONE, { name: 'Sandstone', tiles: { top: 'sandstone_top', bottom: 'sandstone_top', side: 'sandstone_side' } });
def(B.LEAF_AUTUMN, { name: 'Autumn Leaves', tiles: all('leaf_autumn'), render: 'cutout', opaque: false });
def(B.CHEST, { name: 'Team Chest', tiles: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side' } });
def(B.LOG_DARK, { name: 'Dark Log', tiles: { top: 'log_dark_top', bottom: 'log_dark_top', side: 'log_dark_side' } });
def(B.ENDER_CHEST, { name: 'Ender Chest', tiles: { top: 'echest_top', bottom: 'echest_top', side: 'echest_side' } });
def(B.TNT, { name: 'TNT', tiles: { top: 'tnt_top', bottom: 'tnt_top', side: 'tnt_side' }, hardness: 0, blast: 0, shopItem: true });
def(B.LOBBY_GLASS, { name: 'Lobby Glass', tiles: all('lobby_glass'), render: 'glass', opaque: false });

// Blocks players can buy, place and break.
def(B.TIMBER, { name: 'Timber', tiles: all('timber'), hardness: 2, tool: 'axe', blast: 0, shopItem: true });
def(B.MOON, { name: 'Moonstone', tiles: all('moonstone'), hardness: 3, tool: 'pickaxe', needsTool: true, blast: 1, shopItem: true });
def(B.VOID, { name: 'Voidstone', tiles: all('voidstone'), hardness: 50, tool: 'pickaxe', needsTool: true, minTier: 3, blast: 2, shopItem: true });
def(B.PRISM, { name: 'Prism Glass', tiles: all('prism'), render: 'glass', opaque: false, hardness: 0.3, blast: 2, shopItem: true });
def(B.BED, { name: 'Bed', tiles: null, render: 'none', opaque: false, hardness: 0.2, height: 0.5625 });
for (let f = 0; f < 4; f++) {
  def(B.LADDER + f, { name: 'Rope Ladder', tiles: all('ladder'), render: 'ladder', solid: false, opaque: false, hardness: 0.4, tool: 'axe', blast: 0, climbable: true, shopItem: true });
}
TEAMS.forEach((t, i) => {
  def(B.FLUFF + i, { name: `${t.name} Fluff`, tiles: all(`fluff_${i}`), hardness: 0.8, tool: 'shears', blast: 0, team: i, shopItem: true });
  def(B.CLAY + i, { name: `${t.name} Clay Tile`, tiles: all(`clay_${i}`), hardness: 1.25, tool: 'pickaxe', needsTool: true, blast: 0, team: i, shopItem: true });
});

export const isLadder = (id) => id >= B.LADDER && id < B.LADDER + 4;
export const block = (id) => BLOCKS[id] ?? BLOCKS[0];

// ---------------------------------------------------------------- BlockParty blocks
const P = { tool: 'pickaxe', needsTool: true };
def(B.STONE, { name: 'Stone', tiles: all('stone'), hardness: 1.5, ...P, blast: 0, drop: B.COBBLE });
def(B.BEDROCK, { name: 'Bedrock', tiles: all('bedrock') });
def(B.GRAVEL, { name: 'Gravel', tiles: all('gravel'), hardness: 0.6, tool: 'shovel', blast: 0 });
def(B.COAL_ORE, { name: 'Coal Ore', tiles: all('ore_coal'), hardness: 3, ...P, blast: 0, drop: 'coal' });
def(B.IRON_ORE, { name: 'Iron Ore', tiles: all('ore_iron'), hardness: 3, ...P, minTier: 1, blast: 0, drop: 'iron_ingot' });
def(B.GOLD_ORE, { name: 'Gold Ore', tiles: all('ore_gold'), hardness: 3, ...P, minTier: 2, blast: 0, drop: 'gold' });
// More woods.
for (const [w, name] of [['CHERRY', 'Cherry'], ['ACACIA', 'Acacia'], ['MANGROVE', 'Mangrove']]) {
  const t = w.toLowerCase();
  def(B[`${w}_LOG`], { name: `${name} Log`, tiles: { top: `${t}_log_top`, bottom: `${t}_log_top`, side: `${t}_log_side` }, hardness: 2, tool: 'axe', blast: 0 });
  def(B[`${w}_PLANKS`], { name: `${name} Planks`, tiles: all(`${t}_planks`), hardness: 2, tool: 'axe', blast: 0 });
  def(B[`${w}_LEAF`], { name: `${name} Leaves`, tiles: all(`${t}_leaf`), opaque: false, hardness: 0.2, blast: 0 });
}
def(B.BAMBOO_BLOCK, { name: 'Bamboo Block', tiles: { top: 'bamboo_planks', bottom: 'bamboo_planks', side: 'bamboo_block' }, hardness: 1.5, tool: 'axe', blast: 0 });
def(B.BAMBOO_PLANKS, { name: 'Bamboo Planks', tiles: all('bamboo_planks'), hardness: 1.5, tool: 'axe', blast: 0 });
// More minerals.
def(B.COPPER_ORE, { name: 'Copper Ore', tiles: all('ore_copper'), hardness: 3, ...P, minTier: 1, blast: 0, drop: 'raw_copper' });
def(B.RUBY_ORE, { name: 'Ruby Ore', tiles: all('ore_ruby'), hardness: 3, ...P, minTier: 2, blast: 0, drop: 'ruby' });
def(B.SAPPHIRE_ORE, { name: 'Sapphire Ore', tiles: all('ore_sapphire'), hardness: 3, ...P, minTier: 2, blast: 0, drop: 'sapphire' });
def(B.AMETHYST, { name: 'Amethyst Cluster', tiles: all('amethyst'), hardness: 1.5, ...P, blast: 0, drop: 'amethyst_shard' });
def(B.QUARTZ_ORE, { name: 'Quartz Ore', tiles: all('ore_quartz'), hardness: 3, ...P, minTier: 1, blast: 0, drop: 'quartz_crystal' });
def(B.DIAMOND_ORE, { name: 'Diamond Ore', tiles: all('ore_diamond'), hardness: 3, ...P, minTier: 2, blast: 0, drop: 'diamond' });
def(B.EMERALD_ORE, { name: 'Emerald Ore', tiles: all('ore_emerald'), hardness: 3, ...P, minTier: 2, blast: 0, drop: 'emerald' });
def(B.WATER, { name: 'Water', tiles: all('water'), render: 'liquid', solid: false, opaque: false, liquid: true });
def(B.LAVA, { name: 'Lava', tiles: all('lava'), render: 'liquid', solid: false, opaque: false, liquid: true, damage: 4 });
def(B.OBSIDIAN, { name: 'Obsidian', tiles: all('obsidian'), hardness: 50, ...P, minTier: 3, blast: 2 });
def(B.GLASS, { name: 'Glass', tiles: all('glass'), render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null });
def(B.PLANKS, { name: 'Oak Planks', tiles: all('planks_oak'), hardness: 2, tool: 'axe', blast: 0 });
def(B.OAK_LOG, { name: 'Oak Log', tiles: { top: 'oak_log_top', bottom: 'oak_log_top', side: 'oak_log_side' }, hardness: 2, tool: 'axe', blast: 0 });
def(B.OAK_LEAF, { name: 'Oak Leaves', tiles: all('oak_leaf'), render: 'cutout', opaque: false, hardness: 0.2, blast: 0, drop: null });
def(B.JUNGLE_LOG, { name: 'Jungle Log', tiles: { top: 'oak_log_top', bottom: 'oak_log_top', side: 'jungle_log_side' }, hardness: 2, tool: 'axe', blast: 0 });
def(B.JUNGLE_LEAF, { name: 'Jungle Leaves', tiles: all('jungle_leaf'), render: 'cutout', opaque: false, hardness: 0.2, blast: 0, drop: null });
def(B.CACTUS, { name: 'Cactus', tiles: { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' }, hardness: 0.4, blast: 0, damage: 1 });
def(B.PUMPKIN, { name: 'Pumpkin', tiles: { top: 'pumpkin_top', bottom: 'pumpkin_side', side: 'pumpkin_side' }, hardness: 1, tool: 'axe', blast: 0 });
def(B.MELON, { name: 'Melon', tiles: { top: 'melon_top', bottom: 'melon_top', side: 'melon_side' }, hardness: 1, tool: 'axe', blast: 0, drop: 'melon_slice' });
def(B.HAY, { name: 'Hay Bale', tiles: { top: 'hay_top', bottom: 'hay_top', side: 'hay_side' }, hardness: 0.5, blast: 0 });
def(B.BOOKSHELF, { name: 'Bookshelf', tiles: { top: 'planks_oak', bottom: 'planks_oak', side: 'bookshelf' }, hardness: 1.5, tool: 'axe', blast: 0 });
def(B.MUD, { name: 'Mud', tiles: all('mud'), hardness: 0.5, tool: 'shovel', blast: 0 });
def(B.MOSS, { name: 'Moss Block', tiles: all('moss'), hardness: 0.5, tool: 'shovel', blast: 0 });
def(B.CRAFTING, { name: 'Crafting Table', tiles: { top: 'craft_top', bottom: 'planks_oak', side: 'craft_side' }, hardness: 2.5, tool: 'axe', blast: 0 });
def(B.FURNACE, { name: 'Furnace', tiles: { top: 'cobble', bottom: 'cobble', side: 'furnace_side' }, hardness: 3.5, ...P, blast: 0 });
def(B.ONE_BLOCK, { name: 'One Block', tiles: all('oneblock'), hardness: 1 });
def(B.CHECKPOINT, { name: 'Checkpoint', tiles: { top: 'checkpoint_top', bottom: 'polished', side: 'polished' } });
def(B.FINISH, { name: 'Finish', tiles: { top: 'finish_top', bottom: 'polished', side: 'polished' } });
def(B.START, { name: 'Start', tiles: { top: 'start_top', bottom: 'polished', side: 'polished' } });
def(B.JUMP_PAD, { name: 'Jump Pad', tiles: { top: 'jumppad_top', bottom: 'jumppad_side', side: 'jumppad_side' }, hardness: 0.5, blast: 0, bounce: 1.25 });
// Trampoline: landing on it springs you back up, higher the further you fell
// (player/physics.js reads `spring`). Sneak to stand on it without bouncing.
def(B.TRAMPOLINE, { name: 'Trampoline', tiles: { top: 'trampoline_top', bottom: 'trampoline_bottom', side: 'trampoline_side' }, hardness: 0.6, blast: 0 });
BLOCKS[B.TRAMPOLINE].spring = true;
def(B.COBBLE_GEN, { name: 'Cobble Generator', tiles: { top: 'cobble', bottom: 'cobble', side: 'cobblegen_side' }, hardness: 3, ...P });
def(B.QUARTZ, { name: 'Quartz', tiles: all('quartz'), hardness: 0.8, ...P, blast: 0 });
def(B.RED_BRICK, { name: 'Red Bricks', tiles: all('red_brick'), hardness: 2, ...P, blast: 0 });
def(B.LAMP, { name: 'Lamp', tiles: all('lamp'), hardness: 0.3, blast: 0 });
def(B.BARRIER, { name: 'Barrier', tiles: all('barrier'), render: 'none', opaque: false });
def(B.TERRACOTTA, { name: 'Terracotta', tiles: all('terracotta'), hardness: 1.25, ...P, blast: 0 });
def(B.PATH, { name: 'Dirt Path', tiles: { top: 'path_top', bottom: 'loam', side: 'loam' }, hardness: 0.6, tool: 'shovel', blast: 0, drop: B.LOAM });
const plant = (id, name, tile, drop = null) => def(id, { name, tiles: all(tile), render: 'cross', solid: false, opaque: false, hardness: 0, blast: 0, drop });
plant(B.TALL_GRASS, 'Tall Grass', 'tallgrass');
plant(B.FERN, 'Fern', 'fern');
plant(B.FLOWER_RED, 'Red Flower', 'flower_red', B.FLOWER_RED);
plant(B.FLOWER_YELLOW, 'Yellow Flower', 'flower_yellow', B.FLOWER_YELLOW);
plant(B.SAPLING, 'Sapling', 'sapling', B.SAPLING);
plant(B.MUSHROOM, 'Mushroom', 'mushroom_red', B.MUSHROOM);
plant(B.DEAD_BUSH, 'Dead Bush', 'dead_bush');

// Base blocks get sensible tools/hardness so survival modes can mine them.
Object.assign(BLOCKS[B.TURF], { hardness: 0.6, tool: 'shovel', blast: 0, drop: B.LOAM });
Object.assign(BLOCKS[B.LOAM], { hardness: 0.5, tool: 'shovel', blast: 0 });
Object.assign(BLOCKS[B.SAND], { hardness: 0.5, tool: 'shovel', blast: 0 });
Object.assign(BLOCKS[B.SNOW], { hardness: 0.6, tool: 'shovel', blast: 0, drop: B.LOAM });
for (const id of [B.SLATE, B.BRICKS, B.BRICKS_MOSSY, B.POLISHED, B.SANDSTONE]) Object.assign(BLOCKS[id], { hardness: 1.5, tool: 'pickaxe', needsTool: true, blast: 0 });
Object.assign(BLOCKS[B.COBBLE], { hardness: 2, tool: 'pickaxe', needsTool: true, blast: 0 });
for (const id of [B.LOG, B.LOG_DARK, B.PLANKS_DARK, B.CRATE, B.CHEST]) Object.assign(BLOCKS[id], { hardness: 2, tool: 'axe', blast: 0 });
for (const id of [B.LEAF, B.LEAF_AUTUMN]) Object.assign(BLOCKS[id], { hardness: 0.2, blast: 0, drop: null });
Object.assign(BLOCKS[B.ICE], { hardness: 0.5, tool: 'pickaxe', blast: 0 });
for (const id of [B.ROOF, B.LANTERN, B.GOLD_BLOCK, B.DIAMOND_BLOCK]) Object.assign(BLOCKS[id], { hardness: 2, tool: 'pickaxe', blast: 0 });

// What a block drops when broken: undefined = itself, null = nothing.
export function dropOf(id) {
  const b = BLOCKS[id];
  if (!b) return null;
  if (b.drop === undefined) return `block:${id}`;
  if (b.drop === null) return null;
  return typeof b.drop === 'number' ? `block:${b.drop}` : b.drop;
}

// ---------------------------------------------------------------- shaped blocks
// A shaped block (render 'shape') is drawn from boxes in 1/16ths:
//   [x0, y0, z0, x1, y1, z1, opts?]
// opts is a tile name for every face, or { all, top, bottom, side, ew, ns, fit, glow, no }:
//   ew / ns  tile for the +-x / +-z faces (before rotation)
//   fit      stretch the whole tile over each face instead of cropping it by position
//   glow     vertex brightness for lit parts (skips AO and face shading)
//   no       faces to leave out, e.g. 'px nz' (px nx py ny pz nz)
// Without opts a box uses the block's own tiles. UVs are cropped to the box like a
// block model, so a slab shows the lower half of its side tile.
// Facing families use consecutive ids: base + f, f = 0..3 = +x, -x, +z, -z.

const TURNS = [0, 2, 1, 3];   // quarter turns (+x -> +z) that take +x to facing 0..3
const NO_TURN = { px: 'pz', pz: 'nx', nx: 'nz', nz: 'px' };
function turnOpts(o) {
  if (!o || typeof o !== 'object') return o;
  const out = { ...o };
  if (o.ew || o.ns) { out.ew = o.ns; out.ns = o.ew; }
  if (o.no) out.no = o.no.split(' ').map((k) => NO_TURN[k] ?? k).join(' ');
  return out;
}
function turn1(bx) {
  const [x0, y0, z0, x1, y1, z1, o] = bx;
  const r = [16 - z1, y0, x0, 16 - z0, y1, x1];
  if (o !== undefined) r.push(turnOpts(o));
  return r;
}
// Rotate boxes about the block's vertical axis by k quarter turns (+x towards +z).
export function turnBoxes(boxes, k) { let out = boxes; for (let i = 0; i < (k & 3); i++) out = out.map(turn1); return out; }
// Boxes facing f (0..3) from boxes authored facing +x.
export const faceBoxes = (boxes, f) => turnBoxes(boxes, TURNS[f]);

const fullCube = (nb) => nb.solid && nb.opaque && nb.render === 'cube';

// Connection bits: 1 = +x, 2 = -x, 4 = +z, 8 = -z (LADDER_FACINGS order).
export function connMask(world, x, y, z, b) {
  let m = 0;
  for (let i = 0; i < 4; i++) {
    const f = LADDER_FACINGS[i];
    const nb = BLOCKS[world.get(x + f[0], y, z + f[2])];
    if (nb && nb.id && b.conn.test(nb, b)) m |= 1 << i;
  }
  return m;
}
export function connBoxes(b, m) { const c = b.conn; return ((c.cache ??= [])[m] ??= c.build(m)); }
// The boxes a shaped block draws at (x, y, z) (connecting shapes look at neighbours).
export function shapeAt(world, x, y, z, b) { return b.conn ? connBoxes(b, connMask(world, x, y, z, b)) : b.shape; }
// Boxes for a lone copy (held items, drops, icons).
export function itemShape(b) { return b.conn ? connBoxes(b, b.conn.item ?? 0) : b.shape; }

// Which variant to place when a player holding `id` looks along `yaw`
// (runtime look vector = (-sin yaw, -cos yaw)). Stairs climb away from the
// player; chairs turn to face them. Other blocks come back unchanged.
export function placeVariant(id, yaw) {
  const b = BLOCKS[id];
  if (!b || b.facing < 0) return id;
  const base = b.variantOf;
  let f = lookFacing(yaw);
  if (BLOCKS[base].faceToward) f ^= 1;
  return base + f;
}
// The facing (0..3 = +x, -x, +z, -z) closest to the way `yaw` looks.
export function lookFacing(yaw) {
  const lx = -Math.sin(yaw), lz = -Math.cos(yaw);
  return Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 0 : 1) : (lz > 0 ? 2 : 3);
}
// Two-cell blocks (the Survival bed). The item block has `pairItem` = the
// head's first id; head ids head+f and foot ids foot+f (f = facing, the way
// from head to foot) have `pair` = { f, foot, head, footBase }. The foot sits
// one cell along facing f from the head.
// The other half of the pair block `id` at (x, y, z): [x, y, z, id], or null.
export function pairCell(x, y, z, id) {
  const p = BLOCKS[id]?.pair;
  if (!p) return null;
  const d = LADDER_FACINGS[p.f], s = p.foot ? -1 : 1;
  return [x + d[0] * s, y, z + d[2] * s, p.foot ? p.head + p.f : p.footBase + p.f];
}
// The same, but only when that cell really holds the matching half.
export function pairMate(world, x, y, z, id) {
  const c = pairCell(x, y, z, id);
  return c && world.get(c[0], c[1], c[2]) === c[3] ? c : null;
}
// The block's outline in blocks [x0, y0, z0, x1, y1, z1] (whole cell for plain blocks).
export function boundsOf(id) {
  const b = BLOCKS[id];
  const boxes = b && (b.shape ?? (b.conn ? itemShape(b) : null));
  if (!boxes) return [0, 0, 0, 1, b?.height ?? 1, 1];
  const o = [16, 16, 16, 0, 0, 0];
  for (const bx of boxes) for (let i = 0; i < 3; i++) { o[i] = Math.min(o[i], bx[i]); o[i + 3] = Math.max(o[i + 3], bx[i + 3]); }
  return o.map((v) => Math.min(16, v) / 16);
}

const strip = (boxes) => boxes.map((bx) => bx.slice(0, 6));
const AXE = { tool: 'axe', blast: 0 };
const PICK = { tool: 'pickaxe', needsTool: true, blast: 0 };
const shaped = (id, o) => def(id, { render: 'shape', opaque: false, collide: o.collide ?? (o.shape ? strip(o.shape) : null), ...o });
const connecting = (id, o, conn) => {
  shaped(id, { ...o, conn });
  // Exact collision for the current connections; physics falls back to `collide`.
  BLOCKS[id].collideAt = (world, x, y, z) => { const m = connMask(world, x, y, z, BLOCKS[id]); return ((conn.ccache ??= [])[m] ??= conn.collide(m)); };
};

// --- slabs and stairs
const SLAB = [[0, 0, 0, 16, 8, 16]];
shaped(B.SLAB_STONE, { name: 'Stone Slab', tiles: { top: 'slab_top', bottom: 'slab_top', side: 'slab_side' }, shape: SLAB, height: 0.5, hardness: 2, ...PICK });
shaped(B.SLAB_PLANK, { name: 'Plank Slab', tiles: all('planks_oak'), shape: SLAB, height: 0.5, hardness: 2, ...AXE });
const STAIR = [[0, 0, 0, 16, 8, 16], [8, 8, 0, 16, 16, 16]];
for (let f = 0; f < 4; f++) {
  const shape = faceBoxes(STAIR, f);
  shaped(B.STAIRS_STONE + f, { name: 'Stone Stairs', tiles: { top: 'slab_top', bottom: 'slab_top', side: 'slab_side' }, shape, hardness: 2, ...PICK, variantOf: B.STAIRS_STONE, facing: f, drop: B.STAIRS_STONE });
  shaped(B.STAIRS_PLANK + f, { name: 'Plank Stairs', tiles: all('planks_oak'), shape, hardness: 2, ...AXE, variantOf: B.STAIRS_PLANK, facing: f, drop: B.STAIRS_PLANK });
}

// --- panes and bars: a 2px sheet that runs towards neighbours it joins
function sheet(face, edge) {
  return (m) => {
    if (!(m & 15)) m = 3;                       // lone: a flat sheet along x
    let mx = m & 3, mz = m & 12;
    if (mx && !mz) mx = 3;                      // the end of a run still spans the cell
    if (mz && !mx) mz = 12;
    const tx = { ns: face, ew: edge, top: edge, bottom: edge };
    const tz = { ew: face, ns: edge, top: edge, bottom: edge };
    const out = [];
    if (mx) out.push([mx & 2 ? 0 : 7, 0, 7, mx & 1 ? 16 : 9, 16, 9, tx]);
    if (mz && mx) {
      if (mz & 8) out.push([7, 0, 0, 9, 16, 7, { ...tz, no: 'pz' }]);
      if (mz & 4) out.push([7, 0, 9, 9, 16, 16, { ...tz, no: 'nz' }]);
    } else if (mz) out.push([7, 0, mz & 8 ? 0 : 7, 9, 16, mz & 4 ? 16 : 9, tz]);
    return out;
  };
}
const sheetJoins = (nb) => nb.conn?.fam === 'sheet' || fullCube(nb) || (nb.solid && nb.render === 'glass');
const sheetConn = (face, edge) => ({ fam: 'sheet', test: sheetJoins, build: sheet(face, edge), collide: (m) => strip(sheet(face, edge)(m)), item: 3 });
const SHEET_COLLIDE = [[7, 0, 0, 9, 16, 16], [0, 0, 7, 16, 16, 9]];
connecting(B.PANE, { name: 'Glass Pane', tiles: all('pane'), pass: 'glass', holes: true, hardness: 0.3, blast: 0, drop: null, collide: SHEET_COLLIDE }, sheetConn('pane', 'pane_edge'));
connecting(B.IRON_BARS, { name: 'Iron Bars', tiles: all('bars'), holes: true, hardness: 5, ...PICK, blast: 1, collide: SHEET_COLLIDE }, sheetConn('bars', 'bars_edge'));

// --- fence: a post with two rails towards each neighbour it joins (1.5 tall to collide)
const POST = 'wood_post', RAIL = 'wood_rail';
const fenceBuild = (m) => {
  const out = [[6, 0, 6, 10, 16, 10, POST]];
  for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...faceBoxes([[10, 12, 7, 16, 15, 9, { all: RAIL, no: 'nx' }], [10, 5, 7, 16, 8, 9, { all: RAIL, no: 'nx' }]], i));
  return out;
};
const fenceCollide = (m) => {
  const out = [[6, 0, 6, 10, 24, 10]];
  for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...strip(faceBoxes([[10, 0, 6, 16, 24, 10]], i)));
  return out;
};
connecting(B.FENCE, { name: 'Fence', tiles: all(POST), hardness: 2, ...AXE, collide: [[6, 0, 0, 10, 24, 16], [0, 0, 6, 16, 24, 10]], collideTop: 1.5 },
  { fam: 'fence', test: (nb) => nb.conn?.fam === 'fence' || fullCube(nb), build: fenceBuild, collide: fenceCollide, item: 3 });

// --- railing: low metal balcony rail with balusters
const MET = 'rail_metal';
const railBuild = (m) => {
  const out = [[7, 0, 7, 9, 14, 9, MET]];
  if (!m) out.push([6.5, 13, 6.5, 9.5, 15, 9.5, MET]);
  for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...faceBoxes([
    [9, 12, 6.5, 16, 14, 9.5, { all: MET, no: 'nx' }],
    [9, 1, 7.5, 16, 2, 8.5, { all: MET, no: 'nx' }],
    [11.5, 2, 7.5, 12.5, 12, 8.5, MET],
  ], i));
  return out;
};
const railCollide = (m) => {
  const out = [[7, 0, 7, 9, 16, 9]];
  for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...strip(faceBoxes([[9, 0, 6.5, 16, 16, 9.5]], i)));
  return out;
};
connecting(B.RAIL, { name: 'Railing', tiles: all(MET), hardness: 3, tool: 'pickaxe', blast: 0, collide: [[7, 0, 0, 9, 16, 16], [0, 0, 7, 16, 16, 9]] },
  { fam: 'rail', test: (nb) => nb.conn?.fam === 'rail' || fullCube(nb), build: railBuild, collide: railCollide, item: 3 });

// --- cobweb: two crossed sheets; anything inside crawls (physics: `web`)
def(B.COBWEB, { name: 'Cobweb', tiles: all('cobweb'), render: 'cross', solid: false, opaque: false, web: true, hardness: 4, tool: 'shears', blast: 0, drop: null });

// --- furniture
const SEAT = { all: RAIL };
const CHAIR = [
  [12, 0, 2, 14, 8, 4, POST], [12, 0, 12, 14, 8, 14, POST],          // front legs
  [2, 0, 2, 4, 16, 4, POST], [2, 0, 12, 4, 16, 14, POST],            // back legs run up into the backrest
  [2, 16, 2, 4, 20, 4, POST], [2, 16, 12, 4, 20, 14, POST],
  [2, 8, 2, 14, 10, 14, SEAT],                                       // seat
  [2, 17, 4, 4, 20, 12, SEAT], [2.5, 12, 4, 3.5, 14.5, 12, SEAT],    // top rail, middle slat
];
const CHAIR_COLLIDE = [[2, 0, 2, 14, 10, 14], [2, 10, 2, 4, 20, 14]];
for (let f = 0; f < 4; f++) {
  shaped(B.CHAIR + f, { name: 'Chair', tiles: all(RAIL), shape: faceBoxes(CHAIR, f), collide: faceBoxes(CHAIR_COLLIDE, f), height: 1, collideTop: 1.25, hardness: 2, ...AXE, variantOf: B.CHAIR, facing: f, drop: B.CHAIR });
}
BLOCKS[B.CHAIR].faceToward = true;

// Tables join into one long top; legs only stand at the outer corners.
const TOP = { top: 'table_top', side: RAIL, bottom: RAIL };
const tableBuild = (m) => {
  const out = [[0, 13, 0, 16, 16, 16, TOP]];
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    if (m & (sx > 0 ? 1 : 2) || m & (sz > 0 ? 4 : 8)) continue;
    const x0 = sx > 0 ? 13 : 1, z0 = sz > 0 ? 13 : 1;
    out.push([x0, 0, z0, x0 + 2, 13, z0 + 2, POST]);
  }
  return out;
};
shaped(B.TABLE, { name: 'Table', tiles: all(RAIL), conn: { fam: 'table', test: (nb, b) => nb.id === b.id, build: tableBuild, item: 0 }, collide: [[0, 0, 0, 16, 16, 16]], hardness: 2.5, ...AXE });

const BOARD = { top: 'table_top', bottom: RAIL, side: RAIL };
const BOOKS = { side: 'books', top: 'book_top', bottom: 'book_top' };
shaped(B.SHELF, {
  name: 'Shelf', tiles: all(RAIL), hardness: 1.5, ...AXE, collide: [[0, 0, 0, 16, 16, 16]],
  shape: [
    [0, 0, 0, 2, 16, 2, POST], [14, 0, 0, 16, 16, 2, POST], [0, 0, 14, 2, 16, 16, POST], [14, 0, 14, 16, 16, 16, POST],
    [0, 0, 0, 16, 2, 16, BOARD], [0, 7, 0, 16, 9, 16, BOARD], [0, 14, 0, 16, 16, 16, BOARD],
    [2.5, 2, 3.5, 8.5, 6.5, 12.5, BOOKS],
    [10, 2, 5, 14, 6, 9, { side: 'pot', top: 'pot_top', bottom: 'pot', fit: true }],
    [3, 9, 3, 8, 13, 8, { all: 'crate_small_side', top: 'crate_small_top', fit: true }],
    [9.5, 9, 4.5, 13.5, 13.5, 12, BOOKS],
  ],
});

shaped(B.LANTERN_HANG, {
  name: 'Hanging Lantern', tiles: all('lantern_metal'), solid: false, collide: [], hardness: 3.5, tool: 'pickaxe', blast: 0,   // walk straight through it (tunnels are 2 tall)
  shape: [
    [7.5, 11.5, 7.5, 8.5, 16, 8.5, 'chain'],
    [6.5, 10.5, 6.5, 9.5, 11.5, 9.5],
    [4, 9, 4, 12, 10.5, 12],
    [4.5, 2, 4.5, 11.5, 9, 11.5, { all: 'lantern_glow', top: 'lantern_metal', bottom: 'lantern_metal', fit: true, glow: 1.25 }],
    [4, 1, 4, 12, 2, 12],
  ],
});

shaped(B.CRATE_SMALL, { name: 'Small Crate', tiles: { top: 'crate_small_top', bottom: 'crate_small_top', side: 'crate_small_side' }, shape: [[2, 0, 2, 14, 12, 14]], height: 0.75, hardness: 2, ...AXE });
const BARREL = [[2, 0, 4, 14, 16, 12], [4, 0, 2, 12, 16, 14], [3, 0, 3, 13, 16, 13]];
shaped(B.BARREL, { name: 'Barrel', tiles: { top: 'barrel_top', bottom: 'barrel_top', side: 'barrel_side' }, shape: BARREL, collide: strip(BARREL.slice(0, 2)), hardness: 2.5, ...AXE });
const ROPE = [[4, 0, 4, 12, 16, 12, { side: 'rope_dark' }]];
for (const y of [0, 4, 8, 12]) ROPE.push([3, y, 4, 13, y + 3.5, 12], [4, y, 3, 12, y + 3.5, 13]);
shaped(B.ROPE_COIL, { name: 'Rope Coil', tiles: { top: 'rope_top', bottom: 'rope_top', side: 'rope_side' }, shape: ROPE, collide: [[3, 0, 3, 13, 16, 13]], hardness: 0.8, blast: 0 });
shaped(B.CARPET, { name: 'Carpet', tiles: all('carpet'), shape: [[0, 0, 0, 16, 1, 16]], height: 0.0625, hardness: 0.1, blast: 0 });
for (let i = 0; i < 8; i++) shaped(B.CARPET_COLOR + i, { name: `${TEAMS[i].name} Carpet`, tiles: all(`fluff_${i}`), shape: [[0, 0, 0, 16, 1, 16]], height: 0.0625, hardness: 0.1, blast: 0 });
// Chests: a body, a darker rim where the lid closes, the lid, reinforced
// corners and a latch. Three looks: wood, gold-banded, diamond-studded.
const chestShape = (body, rim, lid, corner, latch = 'latch') => [
  [1, 0, 1, 15, 9, 15, body], [0.7, 9, 0.7, 15.3, 10.4, 15.3, rim], [1, 10.4, 1, 15, 14, 15, lid],
  [0.6, 0, 0.6, 2.4, 14.2, 2.4, corner], [13.6, 0, 0.6, 15.4, 14.2, 2.4, corner], [0.6, 0, 13.6, 2.4, 14.2, 15.4, corner], [13.6, 0, 13.6, 15.4, 14.2, 15.4, corner],
  [6.5, 7, 15, 9.5, 11.5, 16, latch],
].map((bx) => (bx[6] == null ? bx.slice(0, 6) : bx));
const CHEST_SHAPE = chestShape(null, 'planks_dark', null, 'polished');
const CHEST_TILES = { top: 'chest_top', bottom: 'chest_top', side: 'chest_side' };
shaped(B.CHEST_SMALL, { name: 'Chest', tiles: CHEST_TILES, shape: CHEST_SHAPE, collide: [[1, 0, 1, 15, 14, 15]], height: 0.875, hardness: 2.5, ...AXE });
shaped(B.CHEST, { name: 'Team Chest', tiles: CHEST_TILES, shape: CHEST_SHAPE, collide: [[1, 0, 1, 15, 14, 15]], height: 0.875, hardness: 2, ...AXE });
shaped(B.GOLD_CHEST, { name: 'Gold Chest', tiles: { top: 'planks_dark', bottom: 'planks_dark', side: 'planks_dark' }, shape: chestShape('planks_dark', 'gold_block', 'planks_dark', 'gold_block', 'gold_block'), collide: [[1, 0, 1, 15, 14, 15]], height: 0.875, hardness: 2.5, ...AXE, chest: 2 });
shaped(B.DIAMOND_CHEST, { name: 'Diamond Chest', tiles: { top: 'diamond_block', bottom: 'polished', side: 'polished' }, shape: chestShape('polished', 'diamond_block', 'diamond_block', 'diamond_block', 'gold_block'), collide: [[1, 0, 1, 15, 14, 15]], height: 0.875, hardness: 3, ...PICK, chest: 3 });
for (const id of [B.CHEST, B.CHEST_SMALL, B.ENDER_CHEST]) BLOCKS[id].chest = 1;

// --- full building blocks
def(B.LAVENDER_BRICKS, { name: 'Lavender Bricks', tiles: all('lavender_bricks'), hardness: 1.5, ...PICK });
def(B.STONE_TILES, { name: 'Stone Tiles', tiles: all('stone_tiles'), hardness: 1.5, ...PICK });
def(B.PILLAR, { name: 'Pillar', tiles: { top: 'pillar_top', bottom: 'pillar_top', side: 'pillar_side' }, hardness: 0.8, ...PICK });
def(B.YELLOW_TRIM, { name: 'Yellow Trim', tiles: all('yellow_trim'), hardness: 1.5, ...PICK });
def(B.HEDGE, { name: 'Hedge', tiles: all('hedge'), hardness: 0.4, tool: 'shears', blast: 0 });
def(B.GREEN_PLANKS, { name: 'Green Planks', tiles: all('green_planks'), hardness: 2, ...AXE });
def(B.TERRACOTTA_BRICKS, { name: 'Terracotta Bricks', tiles: all('terracotta_bricks'), hardness: 2, ...PICK });
def(B.WINDOW, { name: 'Window', tiles: all('window'), render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null });
def(B.DARK_STONE, { name: 'Dark Stone', tiles: all('dark_stone'), hardness: 1.5, ...PICK });
def(B.WHITE_BRICKS, { name: 'White Bricks', tiles: all('white_bricks'), hardness: 1.5, ...PICK });
def(B.COMMAND_BLOCK, { name: 'Command Block', tiles: { top: 'cmd_top', bottom: 'cmd_top', side: 'cmd_side' }, blast: 2 });


// ---------------------------------------------------------------- survival content batch
// Flowing liquids: level 1 (strongest) .. max. They never act as sources;
// the host's fluid ticker (modes/survival/fluids.js) spreads and drains them.
for (let i = 0; i < 4; i++) def(B.WATER_FLOW + i, { name: 'Flowing Water', tiles: all('water'), render: 'liquid', solid: false, opaque: false, liquid: true, liquidH: 0.8 - i * 0.17, flow: i + 1, fluid: 'water', drop: null });
for (let i = 0; i < 2; i++) def(B.LAVA_FLOW + i, { name: 'Flowing Lava', tiles: all('lava'), render: 'liquid', solid: false, opaque: false, liquid: true, damage: 4, liquidH: 0.7 - i * 0.3, flow: i + 1, fluid: 'lava', drop: null });
Object.assign(BLOCKS[B.WATER], { fluid: 'water', flow: 0 });
Object.assign(BLOCKS[B.LAVA], { fluid: 'lava', flow: 0 });
// Blocks that fall when nothing holds them up.
for (const id of [B.SAND, B.GRAVEL]) BLOCKS[id].falls = true;

const SHOVEL = { tool: 'shovel', blast: 0 };
def(B.RED_SAND, { name: 'Red Sand', tiles: all('red_sand'), hardness: 0.5, ...SHOVEL, falls: true });
def(B.TERRA_ORANGE, { name: 'Amber Clay', tiles: all('terra_orange'), hardness: 1.25, ...PICK });
def(B.TERRA_CREAM, { name: 'Cream Clay', tiles: all('terra_cream'), hardness: 1.25, ...PICK });
def(B.TERRA_BROWN, { name: 'Umber Clay', tiles: all('terra_brown'), hardness: 1.25, ...PICK });
def(B.VINE, { name: 'Hanging Vines', tiles: all('vine'), render: 'cross', solid: false, opaque: false, hardness: 0.2, tool: 'shears', blast: 0, climbable: true, drop: null });
shaped(B.BAMBOO, { name: 'Bamboo', tiles: { top: 'bamboo_planks', bottom: 'bamboo_planks', side: 'bamboo_block' }, shape: [[6, 0, 6, 10, 16, 10]], collide: [[6, 0, 6, 10, 16, 10]], hardness: 0.6, ...AXE });
shaped(B.LILY_PAD, { name: 'Lily Pad', tiles: all('lily_pad'), shape: [[0, 0, 0, 16, 0.4, 16, { top: 'lily_pad', bottom: 'lily_pad', side: 'lily_pad', no: 'px nx pz nz' }]], height: 0.03, holes: true, hardness: 0, blast: 0 });
def(B.MYCELIUM, { name: 'Mycelium', tiles: { top: 'mycelium_top', bottom: 'loam', side: 'mycelium_side' }, hardness: 0.6, ...SHOVEL, drop: B.LOAM });
def(B.PODZOL, { name: 'Needle Turf', tiles: { top: 'podzol_top', bottom: 'loam', side: 'podzol_side' }, hardness: 0.6, ...SHOVEL, drop: B.LOAM });
def(B.CAP_RED, { name: 'Red Cap Block', tiles: all('cap_red'), hardness: 0.2, ...AXE, drop: B.MUSHROOM });
def(B.CAP_BROWN, { name: 'Brown Cap Block', tiles: all('cap_brown'), hardness: 0.2, ...AXE });
def(B.MUSH_STEM, { name: 'Mushroom Stem', tiles: { top: 'mush_pore', bottom: 'mush_pore', side: 'mush_stem' }, hardness: 0.2, ...AXE });
def(B.PACKED_ICE, { name: 'Packed Ice', tiles: all('packed_ice'), hardness: 0.5, tool: 'pickaxe', blast: 0, slip: 0.98 });
def(B.SMOOTH_STONE, { name: 'Smooth Stone', tiles: all('smooth_stone'), hardness: 2, ...PICK });
def(B.POLISHED_DARK, { name: 'Polished Dark Stone', tiles: all('polished_dark'), hardness: 2, ...PICK });
def(B.SMOOTH_SANDSTONE, { name: 'Smooth Sandstone', tiles: all('smooth_sandstone'), hardness: 1.5, ...PICK });
def(B.MUD_BRICKS, { name: 'Mud Bricks', tiles: all('mud_bricks'), hardness: 1.5, ...PICK });
def(B.DARK_BRICKS, { name: 'Dark Bricks', tiles: all('dark_bricks'), hardness: 2, ...PICK });
def(B.BLUE_TILES, { name: 'Glazed Blue Tiles', tiles: all('blue_tiles'), hardness: 1.5, ...PICK });
export const GLASS_COLORS = [['Red', '#e8423f'], ['Amber', '#f29a2e'], ['Lime', '#7ad83a'], ['Sky', '#4fb8f0'], ['Violet', '#9a5ae8'], ['Smoke', '#4a4e5a']];
GLASS_COLORS.forEach(([n], i) => def(B.GLASS_COLOR + i, { name: `${n} Stained Glass`, tiles: all(`glass_c${i}`), render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null }));
TEAMS.forEach((t, i) => def(B.PLASTER + i, { name: `${t.name} Plaster`, tiles: all(`plaster_${i}`), hardness: 1.8, ...PICK }));
def(B.DARK_PILLAR, { name: 'Dark Pillar', tiles: { top: 'dark_pillar_top', bottom: 'dark_pillar_top', side: 'dark_pillar_side' }, hardness: 1.5, ...PICK });
def(B.SAND_PILLAR, { name: 'Sandstone Pillar', tiles: { top: 'sand_pillar_top', bottom: 'sand_pillar_top', side: 'sand_pillar_side' }, hardness: 1.2, ...PICK });
def(B.AMBER_LAMP, { name: 'Amber Lamp', tiles: all('amber_lamp'), hardness: 0.3, blast: 0 });
def(B.SEA_LAMP, { name: 'Sea Lamp', tiles: all('sea_lamp'), hardness: 0.3, blast: 0 });

// Slabs, fences and stairs for every other wood (oak keeps the originals).
export const WOOD_SET = [['DARK', 'Dark', 'planks_dark', B.PLANKS_DARK], ['CHERRY', 'Cherry', 'cherry_planks', B.CHERRY_PLANKS], ['ACACIA', 'Acacia', 'acacia_planks', B.ACACIA_PLANKS], ['MANGROVE', 'Mangrove', 'mangrove_planks', B.MANGROVE_PLANKS], ['BAMBOO', 'Bamboo', 'bamboo_planks', B.BAMBOO_PLANKS]];
const woodFence = (tile) => (m) => {
  const out = [[6, 0, 6, 10, 16, 10, tile]];
  for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...faceBoxes([[10, 12, 7, 16, 15, 9, { all: tile, no: 'nx' }], [10, 5, 7, 16, 8, 9, { all: tile, no: 'nx' }]], i));
  return out;
};
WOOD_SET.forEach(([key, name, tile], w) => {
  const base = B.WOOD_SHAPES + w * 6;
  B[`SLAB_${key}`] = base; B[`FENCE_${key}`] = base + 1; B[`STAIRS_${key}`] = base + 2;
  shaped(base, { name: `${name} Slab`, tiles: all(tile), shape: SLAB, height: 0.5, hardness: 2, ...AXE });
  connecting(base + 1, { name: `${name} Fence`, tiles: all(tile), hardness: 2, ...AXE, collide: [[6, 0, 0, 10, 24, 16], [0, 0, 6, 16, 24, 10]], collideTop: 1.5 },
    { fam: 'fence', test: (nb) => nb.conn?.fam === 'fence' || fullCube(nb), build: woodFence(tile), collide: fenceCollide, item: 3 });
  for (let f = 0; f < 4; f++) shaped(base + 2 + f, { name: `${name} Stairs`, tiles: all(tile), shape: faceBoxes(STAIR, f), hardness: 2, ...AXE, variantOf: base + 2, facing: f, drop: base + 2 });
});

// The generated building set (ids 256+): colours, stone families, woods,
// furniture and decor. See buildset.js; append-only.
export const BUILD_END = addBuildingBlocks({ B, BLOCKS, def, shaped, connecting, faceBoxes, strip, all, SLAB, STAIR, sheetConn, fenceCollide, woodFence, fullCube, TEAMS });

// Mod blocks (src/mods/registry.js) never take ids from the base game: they
// live in this reserved range, handed out per "modId:blockKey" at load time.
// Every id in the range starts as the "Missing Mod Block" placeholder, so a
// world made with a mod you no longer have still loads (and never crashes the
// mesher); an installed, enabled mod overwrites its own ids.
export const MOD_BASE = 40000, MOD_END = 41024;
export function missingModBlock(id) {
  def(id, { name: 'Missing Mod Block', tiles: all('mod_missing'), hardness: 0.5, blast: 0, drop: null, variantOf: MOD_BASE });
  BLOCKS[id].hidden = true;
  BLOCKS[id].modMissing = true;
  return BLOCKS[id];
}
export function defineModBlock(id, o) { def(id, o); return BLOCKS[id]; }
for (let id = MOD_BASE; id < MOD_END; id++) missingModBlock(id);
