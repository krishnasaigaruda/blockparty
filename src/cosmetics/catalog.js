// Everything the shop sells. Prices in coins (earned by playing) or gems
// (rarer: level-ups, wins, daily streaks).
import { PETS, RARITY } from './pets.js';
import { EVENT_ITEMS } from '../events.js';

export const SKINS = [
  { id: 'default', name: 'Classic', price: 0, outfit: 'none', rarity: 'common' },
  { id: 'farmer', name: 'Farmer', price: 600, outfit: 'farmer', rarity: 'common', look: { hairStyle: 'cap', cap: '#3fbf6a' } },
  { id: 'chef', name: 'Chef', price: 800, outfit: 'chef', rarity: 'common' },
  { id: 'suit', name: 'Agent', price: 1200, outfit: 'suit', rarity: 'rare', look: { hairStyle: 'side', hair: '#1f1b1b' } },
  { id: 'pirate', name: 'Pirate', price: 1500, outfit: 'pirate', rarity: 'rare', look: { hairStyle: 'long', hair: '#3b2418' } },
  { id: 'ninja', name: 'Ninja', price: 2000, outfit: 'ninja', rarity: 'rare' },
  { id: 'dino', name: 'Dino Suit', price: 2500, outfit: 'dino', rarity: 'epic' },
  { id: 'wizard', name: 'Wizard', price: 3000, outfit: 'wizard', rarity: 'epic', look: { hair: '#efe4c8' } },
  { id: 'skeleton', name: 'Bones', price: 3000, outfit: 'skeleton', rarity: 'epic' },
  { id: 'knight', name: 'Knight', price: 4000, outfit: 'knight', rarity: 'epic' },
  { id: 'astronaut', name: 'Astronaut', price: 5000, outfit: 'astronaut', rarity: 'legendary' },
  { id: 'robot', name: 'Robot', price: 60, currency: 'gems', outfit: 'robot', rarity: 'legendary' },
  { id: 'hero', name: 'Super Hero', price: 80, currency: 'gems', outfit: 'hero', rarity: 'legendary', look: { hairStyle: 'spiky', hair: '#1f1b1b' } },
  { id: 'cyber', name: 'Cyber Punk', price: 100, currency: 'gems', outfit: 'cyber', rarity: 'mythic', look: { hairStyle: 'spiky', hair: '#4a5bd6' } },
  { id: 'king', name: 'Royal', price: 150, currency: 'gems', outfit: 'king', rarity: 'mythic', look: { hair: '#d9a441' } },
];

export const HATS = [
  { id: 'none', name: 'No Hat', price: 0, rarity: 'common' },
  { id: 'beanie', name: 'Beanie', price: 300, rarity: 'common' },
  { id: 'catears', name: 'Cat Ears', price: 400, rarity: 'common' },
  { id: 'bunny', name: 'Bunny Ears', price: 500, rarity: 'common' },
  { id: 'band', name: 'Headband', price: 500, rarity: 'common' },
  { id: 'cowboy', name: 'Cowboy Hat', price: 900, rarity: 'rare' },
  { id: 'chef', name: 'Chef Hat', price: 900, rarity: 'rare' },
  { id: 'party', name: 'Party Hat', price: 1000, rarity: 'rare' },
  { id: 'headphones', name: 'Headphones', price: 1200, rarity: 'rare' },
  { id: 'flowers', name: 'Flower Crown', price: 1200, rarity: 'rare' },
  { id: 'tophat', name: 'Top Hat', price: 1600, rarity: 'epic' },
  { id: 'viking', name: 'Viking Helmet', price: 2000, rarity: 'epic' },
  { id: 'antlers', name: 'Antlers', price: 2000, rarity: 'epic' },
  { id: 'santa', name: 'Holiday Hat', price: 2200, rarity: 'epic' },
  { id: 'propeller', name: 'Propeller Cap', price: 2500, rarity: 'epic' },
  { id: 'wizard', name: 'Wizard Hat', price: 3000, rarity: 'legendary' },
  { id: 'pumpkin', name: 'Pumpkin Head', price: 3500, rarity: 'legendary' },
  { id: 'devil', name: 'Little Horns', price: 40, currency: 'gems', rarity: 'legendary' },
  { id: 'astro', name: 'Space Bubble', price: 60, currency: 'gems', rarity: 'legendary' },
  { id: 'halo', name: 'Halo', price: 90, currency: 'gems', rarity: 'mythic' },
  { id: 'crown', name: 'Crown', price: 120, currency: 'gems', rarity: 'mythic' },
  { id: 'sprout', name: 'Little Sprout', price: 300, rarity: 'common' },
  { id: 'antennae', name: 'Bug Antennae', price: 500, rarity: 'common' },
  { id: 'mushroom', name: 'Mushroom Cap', price: 700, rarity: 'common' },
  { id: 'gamerset', name: 'Gamer Headset', price: 1300, rarity: 'rare' },
  { id: 'frog', name: 'Frog Buddy', price: 1400, rarity: 'rare' },
  { id: 'tricorn', name: 'Captain Tricorn', price: 1500, rarity: 'rare' },
  { id: 'cake', name: 'Party Cake', price: 1600, rarity: 'epic' },
  { id: 'witch', name: 'Witch Hat', price: 1800, rarity: 'epic' },
  { id: 'spider', name: 'Creepy Crawler', price: 2200, rarity: 'epic' },
  { id: 'knighthelm', name: 'Knight Helm', price: 2600, rarity: 'epic' },
  { id: 'zombiehead', name: 'Zombie Head', price: 2800, rarity: 'legendary' },
  { id: 'eyeball', name: 'Eyeball Hat', price: 3200, rarity: 'legendary' },
  { id: 'monsterhood', name: 'Monster Hood', price: 50, currency: 'gems', rarity: 'legendary' },
  { id: 'ufo', name: 'Tiny Saucer', price: 100, currency: 'gems', rarity: 'mythic' },
];

export const CAPES = [
  { id: 'none', name: 'No Cape', price: 0, rarity: 'common' },
  { id: 'red', name: 'Red Cape', price: 700, rarity: 'common', pattern: 'solid', c1: 0xd8323a, c2: 0xd8323a },
  { id: 'stripes', name: 'Striped', price: 1100, rarity: 'rare', pattern: 'stripes', c1: 0x3f7bff, c2: 0xffffff },
  { id: 'check', name: 'Checkers', price: 1300, rarity: 'rare', pattern: 'check', c1: 0x23232c, c2: 0xf2f2f2 },
  { id: 'split', name: 'Two Tone', price: 1300, rarity: 'rare', pattern: 'split', c1: 0x4fd65a, c2: 0xffd23f },
  { id: 'star', name: 'Star Cape', price: 2200, rarity: 'epic', pattern: 'star', c1: 0x2f5fd8, c2: 0xffd23f },
  { id: 'flame', name: 'Flame Cape', price: 3000, rarity: 'epic', pattern: 'flame', c1: 0x23232c, c2: 0xff8a2a },
  { id: 'galaxy', name: 'Galaxy', price: 70, currency: 'gems', rarity: 'legendary', pattern: 'galaxy', c1: 0x2a1a5a, c2: 0xffffff },
  { id: 'rainbow', name: 'Rainbow', price: 110, currency: 'gems', rarity: 'mythic', pattern: 'rainbow', c1: 0xff4b4b, c2: 0xffffff },
];

// Wings and other things worn on the back.
export const BACKS = [
  { id: 'none', name: 'Nothing', price: 0, rarity: 'common' },
  { id: 'backpack', name: 'Backpack', price: 600, rarity: 'common' },
  { id: 'shield', name: 'Shield', price: 900, rarity: 'common' },
  { id: 'sword', name: 'Back Sword', price: 1200, rarity: 'rare' },
  { id: 'butterfly', name: 'Butterfly Wings', price: 1800, rarity: 'rare' },
  { id: 'bat', name: 'Bat Wings', price: 2400, rarity: 'epic' },
  { id: 'angel', name: 'Angel Wings', price: 3200, rarity: 'epic' },
  { id: 'jetpack', name: 'Jetpack', price: 3800, rarity: 'epic' },
  { id: 'fairy', name: 'Fairy Wings', price: 60, currency: 'gems', rarity: 'legendary' },
  { id: 'dragon', name: 'Dragon Wings', price: 90, currency: 'gems', rarity: 'legendary' },
  { id: 'crystal', name: 'Crystal Wings', price: 120, currency: 'gems', rarity: 'mythic' },
  { id: 'phoenix', name: 'Phoenix Wings', price: 160, currency: 'gems', rarity: 'mythic' },
  { id: 'bigpack', name: 'Explorer Pack', price: 800, rarity: 'common' },
  { id: 'quiver', name: 'Arrow Quiver', price: 1000, rarity: 'rare' },
  { id: 'turtle', name: 'Turtle Shell', price: 1300, rarity: 'rare' },
  { id: 'guitar', name: 'Rock Guitar', price: 1600, rarity: 'rare' },
  { id: 'katana', name: 'Night Katana', price: 2200, rarity: 'epic' },
  { id: 'slimepack', name: 'Slime Pack', price: 2600, rarity: 'epic' },
  { id: 'balloons', name: 'Balloon Bunch', price: 3000, rarity: 'legendary' },
  { id: 'mechwings', name: 'Jet Wings', price: 80, currency: 'gems', rarity: 'legendary' },
];

// Shoulder buddies and pads.
export const SHOULDERS = [
  { id: 'none', name: 'Nothing', price: 0, rarity: 'common' },
  { id: 'slimebuddy', name: 'Slime Buddy', price: 900, rarity: 'common' },
  { id: 'parrot', name: 'Parrot Pal', price: 1400, rarity: 'rare' },
  { id: 'owl', name: 'Night Owl', price: 1600, rarity: 'rare' },
  { id: 'cat', name: 'Shoulder Cat', price: 2400, rarity: 'epic' },
  { id: 'pauldrons', name: 'Golden Pauldrons', price: 3000, rarity: 'legendary' },
  { id: 'dragonling', name: 'Tiny Dragon', price: 90, currency: 'gems', rarity: 'mythic' },
];

// Gloves and glowing hands.
export const HANDS = [
  { id: 'none', name: 'Nothing', price: 0, rarity: 'common' },
  { id: 'boxing', name: 'Boxing Gloves', price: 900, rarity: 'common' },
  { id: 'claws', name: 'Monster Claws', price: 1500, rarity: 'rare' },
  { id: 'slimehands', name: 'Slime Hands', price: 2200, rarity: 'epic' },
  { id: 'icehands', name: 'Frost Hands', price: 2800, rarity: 'epic' },
  { id: 'firehands', name: 'Fire Fists', price: 70, currency: 'gems', rarity: 'legendary' },
];

// Special footwear (over your shoes).
export const BOOTS = [
  { id: 'none', name: 'Nothing', price: 0, rarity: 'common' },
  { id: 'flippers', name: 'Frog Flippers', price: 800, rarity: 'common' },
  { id: 'skates', name: 'Roller Skates', price: 1500, rarity: 'rare' },
  { id: 'cloud', name: 'Cloud Steps', price: 2600, rarity: 'epic' },
  { id: 'rocket', name: 'Rocket Boots', price: 60, currency: 'gems', rarity: 'legendary' },
];

// Glasses, masks and other face things.
export const FACES = [
  { id: 'none', name: 'Nothing', price: 0, rarity: 'common' },
  { id: 'mustache', name: 'Mustache', price: 300, rarity: 'common' },
  { id: 'nerd', name: 'Round Glasses', price: 400, rarity: 'common' },
  { id: 'shades', name: 'Cool Shades', price: 800, rarity: 'rare' },
  { id: 'mask', name: 'Face Mask', price: 800, rarity: 'rare' },
  { id: 'heart', name: 'Heart Glasses', price: 1400, rarity: 'epic' },
  { id: 'monocle', name: 'Monocle', price: 1600, rarity: 'epic' },
  { id: 'visor', name: 'Cyber Visor', price: 50, currency: 'gems', rarity: 'legendary' },
  { id: 'stars', name: 'Star Eyes', price: 70, currency: 'gems', rarity: 'mythic' },
  { id: 'eyepatch', name: 'Eye Patch', price: 500, rarity: 'common' },
  { id: 'bandana', name: 'Bandana', price: 700, rarity: 'common' },
  { id: 'pixelshades', name: 'Pixel Shades', price: 1200, rarity: 'rare' },
  { id: 'goggles', name: 'Snow Goggles', price: 1500, rarity: 'rare' },
  { id: 'snorkel', name: 'Snorkel Mask', price: 1800, rarity: 'epic' },
];

// What you turn into when you're infected (Infection mode).
export const ZOMBIES = [
  { id: 'classic', name: 'Classic Zombie', price: 0, rarity: 'common', zskin: '#6fae4a', zrag: '#7a5a3a' },
  { id: 'ghoul', name: 'Ghoul', price: 800, rarity: 'common', zskin: '#9aa29a', zrag: '#3a3a44' },
  { id: 'frost', name: 'Frost Zombie', price: 1500, rarity: 'rare', zskin: '#8fd6f0', zrag: '#2a4a7a', hat: 'beanie' },
  { id: 'toxic', name: 'Toxic Zombie', price: 2000, rarity: 'rare', zskin: '#b4f23a', zrag: '#6a2a8a', face: 'mask' },
  { id: 'lava', name: 'Lava Zombie', price: 3000, rarity: 'epic', zskin: '#ff7a2a', zrag: '#2a1a1a', back: 'phoenix' },
  { id: 'pumpkin', name: 'Pumpkin Zombie', price: 3500, rarity: 'epic', zskin: '#6fae4a', zrag: '#ef8a1f', hat: 'pumpkin' },
  { id: 'shadow', name: 'Shadow Zombie', price: 60, currency: 'gems', rarity: 'legendary', zskin: '#3a2a5a', zrag: '#120a20', face: 'visor' },
  { id: 'king', name: 'Zombie King', price: 120, currency: 'gems', rarity: 'mythic', zskin: '#7ac850', zrag: '#a8182a', hat: 'crown', cape: 'rainbow' },
];

// Particle trails while you move.
export const TRAILS = [
  { id: 'none', name: 'No Trail', price: 0, rarity: 'common' },
  { id: 'dust', name: 'Dust Puffs', price: 500, rarity: 'common', colors: [[230, 220, 200], [200, 190, 170]] },
  { id: 'hearts', name: 'Hearts', price: 1400, rarity: 'rare', colors: [[255, 80, 120], [255, 140, 170]] },
  { id: 'bubbles', name: 'Bubbles', price: 1400, rarity: 'rare', colors: [[160, 220, 255], [220, 245, 255]], float: true },
  { id: 'leaves', name: 'Leaves', price: 1800, rarity: 'epic', colors: [[90, 200, 80], [240, 140, 40]] },
  { id: 'fire', name: 'Fire', price: 2600, rarity: 'epic', colors: [[255, 140, 40], [255, 220, 80]], float: true },
  { id: 'magic', name: 'Magic Sparks', price: 50, currency: 'gems', rarity: 'legendary', colors: [[200, 120, 255], [120, 220, 255]], float: true },
  { id: 'rainbow', name: 'Rainbow', price: 90, currency: 'gems', rarity: 'mythic', rainbow: true, float: true },
];

// Eggs roll a pet. weights by rarity.
export const EGGS = [
  { id: 'basic', name: 'Grass Egg', price: 750, color: '#7be84f', spots: '#3e9a22', weights: { common: 72, rare: 24, epic: 4 } },
  { id: 'rare', name: 'Ocean Egg', price: 2000, color: '#5ec8ff', spots: '#1f7ab0', weights: { common: 35, rare: 45, epic: 17, legendary: 3 } },
  { id: 'epic', name: 'Volcano Egg', price: 45, currency: 'gems', color: '#ff7a3a', spots: '#a8241a', weights: { rare: 40, epic: 45, legendary: 14, mythic: 1 } },
  { id: 'legend', name: 'Galaxy Egg', price: 120, currency: 'gems', color: '#b06bff', spots: '#3a1a7a', weights: { epic: 50, legendary: 42, mythic: 8 } },
];

export function rollEgg(egg, rand = Math.random) {
  const total = Object.values(egg.weights).reduce((a, b) => a + b, 0);
  let r = rand() * total;
  let rarity = 'common';
  for (const [k, w] of Object.entries(egg.weights)) { r -= w; if (r <= 0) { rarity = k; break; } }
  const pool = Object.entries(PETS).filter(([, p]) => p.rarity === rarity).map(([k]) => k);
  return pool[Math.floor(rand() * pool.length)];
}

// Seasonal event cosmetics (src/events.js): bought with that event's currency
// in the hub's Events panel; the normal shop tabs leave them out (see hub.listFor).
for (const it of EVENT_ITEMS) ({ hats: HATS, shoulders: SHOULDERS, capes: CAPES, trails: TRAILS })[it.cat]?.push(it);

export const CATEGORIES = { skins: SKINS, hats: HATS, faces: FACES, backs: BACKS, shoulders: SHOULDERS, hands: HANDS, boots: BOOTS, capes: CAPES, trails: TRAILS, zombies: ZOMBIES };

// Economy: coins are the everyday currency (prices x3); Party Bucks (stored as
// 'gems') are rare — about one per win — so their prices are small numbers.
export const COIN_PRICE_MULT = 6;   // x2 again (user: everything 2x more expensive)
export const toBucks = (p) => Math.max(2, Math.round(p / 5));
export function rescalePrices(list) {
  for (const it of list) {
    if (!it.price || it.priceScaled) continue;
    it.price = it.currency === 'gems' ? toBucks(it.price) : it.price * COIN_PRICE_MULT;
    it.priceScaled = true;
  }
  return list;
}
for (const list of [...Object.values(CATEGORIES), EGGS]) rescalePrices(list);
export { RARITY };
