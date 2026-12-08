// More kits for the gun kit modes (War and Capture the Flag), unlocked by
// level. Each mode turns these into its own kit format (see war.js and
// ctf.js): `base` is the kind of main gun (rifle, smg, shotgun, sniper) or
// 'melee' for a sword kit. The guns themselves still come from the player's
// level (rankguns.js), so a kit decides the kind of gun, health, speed,
// armor and extra items.
//
// armor: four letters, helmet / chestplate / leggings / boots:
// L leather, C chain, I iron, D diamond, . none.

const MAT = { L: 'leather', C: 'chain', I: 'iron', D: 'diamond' };
const PART = ['helmet', 'chestplate', 'leggings', 'boots'];
const armorOf = (s) => [...s].map((c, i) => (MAT[c] ? `${MAT[c]}_${PART[i]}` : null));
const rarityOf = (lvl) => (lvl < 10 ? 'common' : lvl < 22 ? 'rare' : lvl < 38 ? 'epic' : 'legendary');

// [id, name, base, level, hp, speed, armor, extras, tag, desc, melee?]
const RAW = [
  ['medic', 'Medic', 'rifle', 2, 20, 1, '.L..', 'heal_potion*2', 'RIFLE + HEALS', 'Two healing potions to stay in the fight'],
  ['sprinter', 'Sprinter', 'smg', 3, 18, 1.18, '....', 'speed_potion', 'FAST + SMG', 'Very quick feet and a speed potion for a getaway'],
  ['brawler', 'Brawler', 'shotgun', 4, 22, 1, '.LL.', 'steak*2', 'SHOTGUN + FOOD', 'Tough up close, with food to heal between fights'],
  ['spotter', 'Spotter', 'sniper', 5, 18, 1.05, 'L...', 'night_potion', 'SCOPE + NIGHT EYES', 'Long rifle and a potion to see in the dark'],
  ['grunt', 'Grunt', 'rifle', 6, 22, 0.97, 'LLLL', '', 'RIFLE + FULL LEATHER', 'A full leather suit for a long fight'],
  ['duelist', 'Duelist', 'melee', 7, 22, 1.08, '.C..', 'speed_potion', 'SWORD + SPEED', 'Rush in with an iron sword and a speed potion', 'iron_sword'],
  ['hopper', 'Hopper', 'smg', 8, 18, 1.1, '...L', 'jump_potion*2', 'SMG + JUMP', 'Jump potions to get onto walls and roofs'],
  ['pointman', 'Pointman', 'shotgun', 9, 20, 1.1, '.L.L', 'ender_pearl', 'SHOTGUN + PEARL', 'Pearl in close, then the shotgun does the rest'],
  ['ranger', 'Ranger', 'rifle', 10, 20, 1.08, 'L..L', 'ender_pearl', 'RIFLE + PEARL', 'Fast rifle kit with a pearl to change sides'],
  ['warden', 'Warden', 'rifle', 12, 24, 0.94, '.CC.', 'regen_potion', 'RIFLE + CHAIN', 'Chain armor and regeneration to hold a spot'],
  ['viper', 'Viper', 'smg', 13, 18, 1.15, '....', 'invis_potion', 'SMG + HIDDEN', 'Turn invisible and spray from behind'],
  ['longshot', 'Longshot', 'sniper', 14, 18, 1, '.L..', 'ender_pearl*2', 'SCOPE + 2 PEARLS', 'Snipe, then pearl away when they find you'],
  ['bulldog', 'Bulldog', 'shotgun', 15, 26, 0.92, 'CCL.', 'golden_apple', 'SHOTGUN + EXTRA APPLE', 'Slow but very hard to knock down'],
  ['knight', 'Knight', 'melee', 16, 26, 1, 'CCCC', 'golden_apple', 'SWORD + FULL CHAIN', 'Full chain armor and an iron sword', 'iron_sword'],
  ['striker', 'Striker', 'rifle', 18, 20, 1.05, '.C..', 'strength_potion', 'RIFLE + STRENGTH', 'A strength potion makes every hit count'],
  ['phantom', 'Phantom', 'smg', 19, 18, 1.2, '....', 'invis_potion*2', 'FASTEST + HIDDEN', 'The fastest kit, two invisibility potions'],
  ['hunter', 'Hunter', 'sniper', 20, 20, 1.05, 'LC..', 'speed_potion', 'SCOPE + SPEED', 'Move between perches quickly'],
  ['raider', 'Raider', 'shotgun', 21, 22, 1.12, '.C.L', 'ender_pearl', 'FAST SHOTGUN', 'Quick shotgun kit for raids'],
  ['sentinel', 'Sentinel', 'rifle', 22, 26, 0.92, 'ICL.', 'regen_potion', 'RIFLE + IRON', 'An iron helmet and chain chest to hold the line'],
  ['ninja', 'Ninja', 'melee', 23, 20, 1.22, '....', 'invis_potion*2,ender_pearl', 'SWORD + HIDDEN', 'Invisible, fast, with a diamond sword', 'diamond_sword'],
  ['commando', 'Commando', 'smg', 24, 22, 1.08, '.CC.', 'heal_potion', 'SMG + CHAIN', 'Armored SMG for pushing in'],
  ['deadeye', 'Deadeye', 'sniper', 26, 18, 1, 'I...', 'strength_potion', 'SCOPE + STRENGTH', 'One shot, one knockout'],
  ['tanker', 'Tanker', 'shotgun', 27, 30, 0.88, 'IICC', 'regen_potion', 'SHOTGUN + HEAVY', 'The toughest shotgun kit'],
  ['vanguard', 'Vanguard', 'rifle', 28, 24, 1.02, 'CICL', 'ender_pearl', 'RIFLE + IRON CHEST', 'Lead the push with an iron chestplate'],
  ['gladiator', 'Gladiator', 'melee', 30, 30, 1, 'IIII', 'golden_apple*2', 'SWORD + FULL IRON', 'Full iron armor and a diamond sword', 'diamond_sword'],
  ['wraith', 'Wraith', 'smg', 32, 20, 1.2, '...C', 'invis_potion,ender_pearl*2', 'SMG + PEARLS', 'Blink around the map with two pearls'],
  ['overwatch', 'Overwatch', 'sniper', 33, 22, 1, 'ICL.', 'regen_potion,ender_pearl', 'SCOPE + IRON', 'An armored sniper that holds a tower'],
  ['juggernaut', 'Juggernaut', 'rifle', 35, 34, 0.84, 'IIII', 'regen_potion', 'RIFLE + FULL IRON', 'Very slow, very hard to stop'],
  ['reaper', 'Reaper', 'shotgun', 36, 24, 1.15, '.I.C', 'strength_potion,ender_pearl', 'SHOTGUN + STRENGTH', 'Fast, strong and deadly up close'],
  ['blademaster', 'Blademaster', 'melee', 38, 28, 1.12, 'DCCD', 'speed_potion,strength_potion', 'SWORD + DIAMOND', 'Diamond helmet and boots, a diamond sword, two potions', 'diamond_sword'],
  ['elite', 'Elite', 'rifle', 40, 26, 1.06, 'DICL', 'heal_potion,ender_pearl', 'RIFLE + DIAMOND', 'A diamond helmet and an iron chestplate'],
  ['specter', 'Specter', 'smg', 43, 22, 1.22, 'C..C', 'invis_potion*2,speed_potion', 'SMG + GHOST', 'Hard to see and harder to catch'],
  ['marshal', 'Marshal', 'sniper', 45, 24, 1.02, 'DI..', 'regen_potion,ender_pearl*2', 'SCOPE + DIAMOND', 'The best armored sniper'],
  ['warlord', 'Warlord', 'shotgun', 48, 32, 0.95, 'DIID', 'golden_apple,strength_potion', 'SHOTGUN + DIAMOND', 'Heavy diamond armor and strength'],
  ['champion', 'Champion', 'rifle', 52, 30, 1.04, 'DDIC', 'golden_apple,regen_potion,ender_pearl', 'RIFLE + DIAMOND CHEST', 'A diamond chestplate, an apple and a pearl'],
  ['legend', 'Legend', 'melee', 60, 34, 1.1, 'DDDD', 'golden_apple*2,strength_potion,speed_potion', 'FULL DIAMOND', 'Full diamond armor, a diamond sword and three potions', 'diamond_sword'],
];

const extrasOf = (s) => (s ? s.split(',').map((p) => { const [id, n] = p.split('*'); return { id, count: Number(n) || 1 }; }) : []);

export const EXTRA_KITS = RAW.map(([id, name, base, level, hp, speed, armor, extra, tag, desc, melee]) => ({
  id, name, base, level, hp, speed, armor: armorOf(armor), extra: extrasOf(extra), tag, desc, melee: melee ?? null, rarity: rarityOf(level),
}));

// Kits a level may use, and the kits a bot of that level picks from.
export const kitLevel = (k) => k?.level ?? 1;
