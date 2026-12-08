// Item registry. An inventory slot is { id, count } (count defaults to 1),
// e.g. { id: 'stone_sword' } or { id: 'block:24', count: 16 }.
//
// sprite + mat pick the pixel art in render/sprites.js. Leather armor is
// tinted with the wearer's team color (tint).
//
// Currencies: Silver and Coins come from your base generator, Gold from the
// gold generators and Diamonds from the diamond generators in the middle.
import { BLOCKS } from '../world/blocks.js';
import { GUN_STATS } from './guns.js';

export const ITEMS = {};
const add = (id, o) => { ITEMS[id] = { id, stack: 1, ...o }; };

// Swords: damage is in half-hearts, like Minecraft.
add('wood_sword', { name: 'Wooden Sword', kind: 'sword', tier: 0, damage: 4, sprite: 'sword', mat: 'wood' });
add('stone_sword', { name: 'Stone Sword', kind: 'sword', tier: 1, damage: 5, sprite: 'sword', mat: 'stone' });
add('iron_sword', { name: 'Iron Sword', kind: 'sword', tier: 2, damage: 6, sprite: 'sword', mat: 'iron' });
add('diamond_sword', { name: 'Diamond Sword', kind: 'sword', tier: 3, damage: 7, sprite: 'sword', mat: 'diamond' });

// Tools. speed already includes the Efficiency enchant they come with
// (Minecraft: tool speed + level² + 1).
add('wood_pickaxe', { name: 'Wooden Pickaxe', kind: 'pickaxe', tier: 0, speed: 3, sprite: 'pickaxe', mat: 'wood' });
add('stone_pickaxe', { name: 'Stone Pickaxe', kind: 'pickaxe', tier: 1, speed: 5, sprite: 'pickaxe', mat: 'stone' });
add('iron_pickaxe', { name: 'Iron Pickaxe', kind: 'pickaxe', tier: 2, speed: 8, sprite: 'pickaxe', mat: 'iron' });
add('gold_pickaxe', { name: 'Golden Pickaxe', kind: 'pickaxe', tier: 1, speed: 14, sprite: 'pickaxe', mat: 'gold' });
add('diamond_pickaxe', { name: 'Diamond Pickaxe', kind: 'pickaxe', tier: 3, speed: 12, sprite: 'pickaxe', mat: 'diamond' });
add('wood_shovel', { name: 'Wooden Shovel', kind: 'shovel', tier: 0, speed: 3, sprite: 'shovel', mat: 'wood' });
add('stone_shovel', { name: 'Stone Shovel', kind: 'shovel', tier: 1, speed: 5, sprite: 'shovel', mat: 'stone' });
add('iron_shovel', { name: 'Iron Shovel', kind: 'shovel', tier: 2, speed: 8, sprite: 'shovel', mat: 'iron' });
add('diamond_shovel', { name: 'Diamond Shovel', kind: 'shovel', tier: 3, speed: 12, sprite: 'shovel', mat: 'diamond' });
// New minerals and their gear.
add('raw_copper', { name: 'Raw Copper', kind: 'resource', sprite: 'lump', mat: 'copper', stack: 64 });
add('copper_ingot', { name: 'Copper Ingot', kind: 'resource', sprite: 'bar', mat: 'copper', stack: 64 });
add('ruby', { name: 'Ruby', kind: 'resource', sprite: 'gem', mat: 'ruby', stack: 64 });
add('sapphire', { name: 'Sapphire', kind: 'resource', sprite: 'gem', mat: 'sapphire', stack: 64 });
add('amethyst_shard', { name: 'Amethyst Shard', kind: 'resource', sprite: 'emerald', mat: 'amethyst', stack: 64 });
add('quartz_crystal', { name: 'Quartz Crystal', kind: 'resource', sprite: 'nugget', mat: 'quartz', stack: 64 });
add('copper_sword', { name: 'Copper Sword', kind: 'sword', tier: 1, damage: 5.5, sprite: 'sword', mat: 'copper' });
add('copper_pickaxe', { name: 'Copper Pickaxe', kind: 'pickaxe', tier: 1, speed: 6.5, sprite: 'pickaxe', mat: 'copper' });
add('copper_axe', { name: 'Copper Axe', kind: 'axe', tier: 1, speed: 6.5, sprite: 'axe', mat: 'copper' });
add('copper_shovel', { name: 'Copper Shovel', kind: 'shovel', tier: 1, speed: 6.5, sprite: 'shovel', mat: 'copper' });
add('ruby_sword', { name: 'Ruby Sword', kind: 'sword', tier: 3, damage: 7.5, sprite: 'sword', mat: 'ruby' });
add('sapphire_sword', { name: 'Sapphire Sword', kind: 'sword', tier: 3, damage: 7, knockback: 1, sprite: 'sword', mat: 'sapphire' });
add('amethyst_pickaxe', { name: 'Amethyst Pickaxe', kind: 'pickaxe', tier: 3, speed: 15, sprite: 'pickaxe', mat: 'amethyst' });
// Party-mode weapons.
// Guns: every gun (stats, class, rarity, sound, zoom, recoil) lives in
// guns.js; damage per bullet (half-hearts), cooldown ticks between shots, mag
// size, reload ticks, spread (radians), pellets, auto (hold to fire), range.
for (const [id, g] of Object.entries(GUN_STATS)) add(id, { kind: 'gun', sprite: 'gun', ...g });
add('claws', { name: 'Infected Claws', kind: 'sword', tier: 2, damage: 20, sprite: 'claw', mat: 'goo' });
add('seeker_sword', { name: 'Seeker Sword', kind: 'sword', tier: 2, damage: 5, sprite: 'sword', mat: 'diamond' });
add('bone_club', { name: 'Bone Club', kind: 'sword', tier: 1, damage: 5, sprite: 'bone', mat: 'bone' });
// Materials.
add('stick', { name: 'Stick', kind: 'resource', sprite: 'stick', mat: 'wood', stack: 64 });
add('coal', { name: 'Coal', kind: 'resource', sprite: 'lump', mat: 'coal', stack: 64 });
add('iron_ingot', { name: 'Iron Ingot', kind: 'resource', sprite: 'bar', mat: 'iron', stack: 64 });
add('emerald', { name: 'Emerald', kind: 'resource', sprite: 'emerald', mat: 'emerald', stack: 64 });
add('bone', { name: 'Bone', kind: 'resource', sprite: 'bone', mat: 'bone', stack: 64 });
add('bread', { name: 'Bread', kind: 'food', food: 5, saturation: 6, sprite: 'bread', mat: 'bread', stack: 64 });
add('melon_slice', { name: 'Melon Slice', kind: 'food', food: 2, saturation: 1.2, sprite: 'slice', mat: 'melon', stack: 64 });
add('raw_meat', { name: 'Raw Meat', kind: 'food', food: 3, saturation: 1.8, sprite: 'steak', mat: 'meat', stack: 64 });
add('dino_meat', { name: 'Dino Steak', kind: 'food', food: 10, saturation: 14, sprite: 'steak', mat: 'dino', stack: 64 });
add('wood_axe', { name: 'Wooden Axe', kind: 'axe', tier: 0, speed: 4, sprite: 'axe', mat: 'wood' });
add('stone_axe', { name: 'Stone Axe', kind: 'axe', tier: 1, speed: 6, sprite: 'axe', mat: 'stone' });
add('iron_axe', { name: 'Iron Axe', kind: 'axe', tier: 2, speed: 11, sprite: 'axe', mat: 'iron' });
add('diamond_axe', { name: 'Diamond Axe', kind: 'axe', tier: 3, speed: 18, sprite: 'axe', mat: 'diamond' });
add('shears', { name: 'Shears', kind: 'shears', tier: 0, speed: 5, sprite: 'shears', mat: 'iron' });

add('kb_stick', { name: 'Knockback Stick', kind: 'sword', tier: -1, damage: 1, knockback: 2, sprite: 'stick', mat: 'wood' });

// Bows: power multiplies arrow damage, punch adds knockback.
add('bow', { name: 'Bow', kind: 'bow', power: 0, punch: 0, sprite: 'bow', mat: 'wood' });
add('bow_power', { name: 'Bow (Power I)', kind: 'bow', power: 1, punch: 0, sprite: 'bow', mat: 'gold' });
add('bow_punch', { name: 'Bow (Power I, Punch I)', kind: 'bow', power: 1, punch: 1, sprite: 'bow', mat: 'diamond' });
add('arrow', { name: 'Arrow', kind: 'ammo', sprite: 'arrow', mat: 'stone', stack: 64 });

// Utility items, used with right click.
add('fireball', { name: 'Fireball', kind: 'throw', sprite: 'fireball', mat: 'fire', stack: 64 });
add('ender_pearl', { name: 'Blink Orb', kind: 'throw', sprite: 'pearl', mat: 'pearl', stack: 16 });
// Builders: right-click a spot and the structure builds itself there.
add('bridge_egg', { name: 'Instant Bridge', kind: 'deploy', build: 'bridge', sprite: 'egg', mat: 'egg', stack: 16 });
add('popup_tower', { name: 'Pop-up Tower', kind: 'deploy', build: 'tower', sprite: 'tower', mat: 'tower', stack: 64 });
add('speed_potion', { name: 'Speed II Potion (45s)', kind: 'potion', effect: 'speed', level: 2, ticks: 900, sprite: 'potion', mat: 'speedp', stack: 1 });
add('jump_potion', { name: 'Jump V Potion (45s)', kind: 'potion', effect: 'jump', level: 5, ticks: 900, sprite: 'potion', mat: 'jumpp', stack: 1 });
add('invis_potion', { name: 'Invisibility Potion (30s)', kind: 'potion', effect: 'invis', level: 1, ticks: 600, sprite: 'potion', mat: 'invisp', stack: 1 });
add('glass_bottle', { name: 'Glass Bottle', kind: 'resource', sprite: 'potion', mat: 'invisp', stack: 16 });
add('water_bottle', { name: 'Water Bottle', kind: 'resource', sprite: 'potion', mat: 'speedp', stack: 1 });
add('heal_potion', { name: 'Potion of Healing', kind: 'potion', effect: 'heal', level: 1, ticks: 1, sprite: 'potion', mat: 'apple', stack: 1 });
add('regen_potion', { name: 'Potion of Regeneration (45s)', kind: 'potion', effect: 'regen', level: 1, ticks: 900, sprite: 'potion', mat: 'tower', stack: 1 });
add('strength_potion', { name: 'Potion of Strength (90s)', kind: 'potion', effect: 'strength', level: 1, ticks: 1800, sprite: 'potion', mat: 'fire', stack: 1 });
add('fire_potion', { name: 'Potion of Fire Resistance (2m)', kind: 'potion', effect: 'fire_res', level: 1, ticks: 2400, sprite: 'potion', mat: 'bread', stack: 1 });
add('night_potion', { name: 'Potion of Night Vision (2m)', kind: 'potion', effect: 'night', level: 1, ticks: 2400, sprite: 'potion', mat: 'blaster', stack: 1 });
// Totem of Second Wind: held anywhere in the hotbar, it cancels one death
// (game/runtime.js tryTotem) and is used up. Rare: Hexers, loot, Creative.
add('totem_second_wind', { name: 'Totem of Second Wind', kind: 'totem', sprite: 'totem', mat: 'totem', stack: 1, hint: 'Keep it in your hotbar: the next time you would die, it saves you once' });
add('magic_milk', { name: 'Magic Milk', kind: 'potion', effect: 'milk', level: 1, ticks: 600, sprite: 'milk', mat: 'milk', stack: 1 });

// Currencies.
add('silver', { name: 'Silver', kind: 'resource', sprite: 'bar', mat: 'silver', stack: 64 });
add('coin', { name: 'Coins', kind: 'resource', sprite: 'coin', mat: 'gold', stack: 999 });
add('gold', { name: 'Gold', kind: 'resource', sprite: 'nugget', mat: 'gold', stack: 64 });
add('diamond', { name: 'Diamond', kind: 'resource', sprite: 'gem', mat: 'diamond', stack: 64 });

// Food: food points and saturation, as in Minecraft. eatTicks = 32 (1.6 s).
// More foods (sprite = shape, mat = colours).
const F = (id, name, food, sat, sprite, mat) => add(id, { name, kind: 'food', food, saturation: sat, sprite, mat, stack: 64 });
F('carrot', 'Carrot', 3, 3.6, 'lump', 'carrot');
F('baked_potato', 'Baked Potato', 5, 6, 'lump', 'potato');
F('berries', 'Sweet Berries', 2, 1.2, 'apple', 'berry');
F('cookie', 'Cookie', 2, 0.4, 'coin', 'cookie');
F('pumpkin_pie', 'Pumpkin Pie', 8, 4.8, 'slice', 'pie');
F('cake_slice', 'Cake Slice', 4, 2, 'slice', 'cake');
F('cheese', 'Cheese Wedge', 4, 4, 'slice', 'cheese');
F('raw_fish', 'Raw Fish', 2, 0.4, 'steak', 'fish');
F('cooked_fish', 'Cooked Fish', 6, 9.6, 'steak', 'bread');
F('sushi', 'Sushi Roll', 5, 6, 'lump', 'fish');
F('honey_bottle', 'Honey Bottle', 6, 1.2, 'milk', 'honey');
F('candy', 'Candy Drop', 1, 0.2, 'gem', 'candy');
F('pizza_slice', 'Pizza Slice', 7, 8, 'slice', 'pizza');
F('donut', 'Donut', 4, 2.4, 'coin', 'cake');
F('burger', 'Burger', 10, 12, 'bread', 'steak');
F('chocolate', 'Chocolate Bar', 3, 2, 'bar', 'choc');
// ---- Farming (game/farming.js): hoes till grass and dirt into farmland; seeds
// and crops planted on farmland grow in 4 stages.
for (const [mat, name, tier, uses] of [['wood', 'Wooden', 0, 1], ['stone', 'Stone', 1, 1], ['iron', 'Iron', 2, 1], ['gold', 'Golden', 1, 1], ['diamond', 'Diamond', 3, 1]]) {
  add(`${mat}_hoe`, { name: `${name} Hoe`, kind: 'hoe', tier, speed: 2 + tier * 2, damage: 1 + tier * 0.5, sprite: 'hoe', mat, hint: 'Right-click grass or dirt to till it into farmland, then plant seeds on it' });
}
add('wheat_seeds', { name: 'Wheat Seeds', kind: 'seed', plants: 'WHEAT', sprite: 'seeds', mat: 'seeds', stack: 64, hint: 'Right-click farmland to plant. Found in tall grass' });
add('beet_seeds', { name: 'Beetroot Seeds', kind: 'seed', plants: 'BEETS', sprite: 'seeds', mat: 'beetseed', stack: 64, hint: 'Right-click farmland to plant' });
add('wheat', { name: 'Wheat', kind: 'resource', sprite: 'wheat', mat: 'wheat', stack: 64, hint: 'Craft 3 into Bread' });
F('potato', 'Potato', 1, 0.6, 'lump', 'potato');
F('beetroot', 'Beetroot', 1, 1.2, 'lump', 'beet');
F('beet_soup', 'Beetroot Soup', 6, 7.2, 'bread', 'beet');
F('veggie_stew', 'Veggie Stew', 8, 9.6, 'bread', 'carrot');
add('bone_meal', { name: 'Bone Meal', kind: 'resource', sprite: 'lump', mat: 'bone', stack: 64, hint: 'Right-click a crop to make it grow' });
ITEMS.potato.plants = 'POTATOES'; ITEMS.potato.hint = 'Eat it raw, bake it in a furnace, or plant it on farmland';
ITEMS.carrot.plants = 'CARROTS'; ITEMS.carrot.hint = 'Eat it or plant it on farmland';
ITEMS.beetroot.hint = 'Eat it, or make Beetroot Soup';
add('apple', { name: 'Apple', kind: 'food', food: 4, saturation: 2.4, sprite: 'apple', mat: 'apple', stack: 64 });
add('steak', { name: 'Steak', kind: 'food', food: 8, saturation: 12.8, sprite: 'steak', mat: 'steak', stack: 64 });
// Ammo Box: when a gun's spare ammo runs out, reloading opens one (runtime.startReload).
add('ammo', { name: 'Ammo Box', kind: 'misc', sprite: 'ammo', mat: 'ammo', stack: 16 });
add('golden_apple', { name: 'Golden Apple', kind: 'food', food: 4, saturation: 9.6, golden: true, sprite: 'apple', mat: 'gold', stack: 64 });

// Armor. Helmet and chestplate are always team leather; leggings and boots
// are the tier you bought. defense = Minecraft armor points.
const ARMOR = [
  ['leather', 'Leather', [1, 3, 2, 1]],
  ['chain', 'Chain', [2, 5, 4, 1]],
  ['iron', 'Iron', [2, 6, 5, 2]],
  ['diamond', 'Diamond', [3, 8, 6, 3]],
];
const PIECES = [['helmet', 'Helmet'], ['chestplate', 'Chestplate'], ['leggings', 'Leggings'], ['boots', 'Boots']];
for (const [mat, matName, points] of ARMOR) {
  PIECES.forEach(([piece, pieceName], i) => {
    add(`${mat}_${piece}`, { name: `${matName} ${pieceName}`, kind: 'armor', slot: i, defense: points[i], sprite: piece, mat });
  });
}

export function getItem(id) {
  if (!id) return null;
  if (id.startsWith('block:')) {
    const block = Number(id.slice(6));
    const b = BLOCKS[block];
    if (!b) return null;
    return { id, name: b.name, kind: 'block', block, stack: 64 };
  }
  return ITEMS[id] ?? null;
}

export const blockItem = (blockId) => `block:${blockId}`;
export const stackSize = (id) => getItem(id)?.stack ?? 1;

// One-line "how do I use this" shown when you pick the item in your hotbar.
const HINTS = {
  sniper: 'Right-click to scope in · Left-click to fire · R to reload',
  sniper_nightjar: 'Right-click to scope in · Left-click to fire · R to reload',
  sniper_starpiercer: 'Right-click to scope in · Left-click to fire · R to reload',
  sg_twinfang: 'Two shots, then reload · Best up close',
  minigun: 'You are the last survivor! Hold left-click to shred zombies',
  fireball: 'Right-click to throw. Explodes on impact and launches players',
  ender_pearl: 'Right-click to throw. You teleport to where it lands',
  bridge_egg: 'Aim at the edge and right-click: a 3-wide bridge with railings builds the way you face',
  popup_tower: 'Aim at the ground and right-click: a 4x4 tower with a ladder builds there',
  magic_milk: 'Right-click to drink. Enemy traps ignore you for 30s',
  kb_stick: 'Hit players to knock them far away',
  silver: 'Spend it at the Item Shop',
  gold: 'Spend it at the Item Shop on better gear',
  diamond: 'Spend it at the Item Shop on the best gear',
  coin: 'Spend coins on Team Upgrades',
};
export function itemHint(id) {
  const item = getItem(id);
  if (!item) return '';
  if (item.hint) return item.hint;
  if (HINTS[item.id]) return HINTS[item.id];
  if (item.kind === 'block') return item.block === 54 ? 'Place it: it lights itself and explodes after 3s' : 'Right-click to place · Shift to sneak at edges';
  return {
    sword: 'Left-click players to attack. Jump + hit for a critical',
    pickaxe: 'Hold left-click to mine Clay, Moonstone and Voidstone',
    axe: 'Hold left-click to chop Timber fast',
    shears: 'Hold left-click to cut Fluff fast',
    bow: 'Hold right-click to draw, let go to shoot',
    gun: 'Left-click to shoot · Right-click to aim · R to reload',
    food: 'Hold right-click to eat',
    potion: 'Right-click to drink',
    armor: 'Right-click to wear it',
    ammo: 'Arrows for your bow',
  }[item.kind] ?? '';
}
