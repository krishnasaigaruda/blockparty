// Gun catalogue (owned by the weapons package).
//
// GUN_STATS holds every gun's item fields; items.js registers them all into
// ITEMS (this file must not import items.js: items.js imports it). GUNS is
// the shop list: { id, name, rarity, level, slot ('primary' | 'secondary' |
// 'special'), cls, price, desc, special? }. Specials (the minigun) are not sold.
//
// Item fields read by the game:
//   damage (half-hearts per bullet/pellet), cooldown (ticks between shots, 20
//   ticks = 1 s), mag, reserve (spare ammo), reloadTicks, spread (radians),
//   auto (hold to fire), range (blocks), pellets, knock (knockback)
//   sound  - shot sound name for audio.js: pistol smg ar dmr sniper shotgun lmg blaster minigun
//   zoom   - aim-down-sights FOV multiplier (0.33 = sniper scope)
//   recoil - camera kick per shot (radians of pitch)
//   tracer - bullet trail colour (0xRRGGBB)
//   cls    - pistol smg ar dmr sniper shotgun lmg blaster heavy
// 3D models: assets/items/<id>.glb (tools/blender/guns2.py).

export const RARITIES = ['common', 'rare', 'epic', 'legendary', 'mythic'];
export const RARITY_COLOR = { common: '#9aa7b8', rare: '#3fa2ff', epic: '#b45cff', legendary: '#ffb21a', mythic: '#ff4a6a' };
export const RARITY_PRICE = { common: 300, rare: 800, epic: 1800, legendary: 4000, mythic: 9000 };

export const GUN_CLASSES = {
  pistol: { name: 'Pistol', slot: 'secondary', sound: 'pistol', zoom: 0.85, recoil: 0.026, auto: false, range: 45 },
  smg: { name: 'SMG', slot: 'primary', sound: 'smg', zoom: 0.8, recoil: 0.011, auto: true, range: 32 },
  ar: { name: 'Assault Rifle', slot: 'primary', sound: 'ar', zoom: 0.72, recoil: 0.015, auto: true, range: 60 },
  dmr: { name: 'Marksman Rifle', slot: 'primary', sound: 'dmr', zoom: 0.5, recoil: 0.034, auto: false, range: 95 },
  sniper: { name: 'Sniper', slot: 'primary', sound: 'sniper', zoom: 0.33, recoil: 0.08, auto: false, range: 140 },
  shotgun: { name: 'Shotgun', slot: 'primary', sound: 'shotgun', zoom: 0.85, recoil: 0.06, auto: false, range: 18 },
  lmg: { name: 'Machine Gun', slot: 'primary', sound: 'lmg', zoom: 0.78, recoil: 0.013, auto: true, range: 56 },
  blaster: { name: 'Blaster', slot: 'primary', sound: 'blaster', zoom: 0.85, recoil: 0.014, auto: true, range: 40 },
  heavy: { name: 'Heavy', slot: 'primary', sound: 'minigun', zoom: 0.85, recoil: 0.006, auto: true, range: 50 },
};

// [id, name, cls, rarity, level, stats, desc]
const DEFS = [
  // Pistols (secondary).
  ['pistol_pip', 'Pipsqueak', 'pistol', 'common', 1, { damage: 4, cooldown: 5, mag: 12, reserve: 72, reloadTicks: 24, spread: 0.02, tracer: 0xffe9a8, mat: 'iron' },
    'Small, snappy and always reliable.'],
  ['pistol_hornet', 'Hornet', 'pistol', 'rare', 5, { damage: 3, cooldown: 3, mag: 20, reserve: 100, reloadTicks: 26, spread: 0.026, auto: true, range: 38, recoil: 0.014, tracer: 0xffd21f, mat: 'gold' },
    'Full-auto sidearm that stings fast.'],
  ['pistol_ironclad', 'Ironclad Six', 'pistol', 'epic', 12, { damage: 10, cooldown: 12, mag: 6, reserve: 42, reloadTicks: 40, spread: 0.008, range: 60, knock: 0.25, recoil: 0.05, tracer: 0xc8a8ff, mat: 'iron' },
    'Six heavy rounds. Make every one count.'],
  ['pistol_sunburst', 'Sunburst', 'pistol', 'legendary', 19, { damage: 13, cooldown: 14, mag: 7, reserve: 42, reloadTicks: 36, spread: 0.01, range: 60, knock: 0.35, recoil: 0.06, tracer: 0xffa21a, mat: 'fire' },
    'Golden hand cannon with a blazing muzzle.'],
  // SMGs.
  ['smg_buzz', 'Buzzsaw', 'smg', 'common', 2, { damage: 2.5, cooldown: 2, mag: 30, reserve: 150, reloadTicks: 30, spread: 0.045, range: 30, tracer: 0xffe9a8, mat: 'iron' },
    'Sprays a storm of lead up close.'],
  ['smg_viper', 'Neon Viper', 'smg', 'rare', 7, { damage: 3, cooldown: 2, mag: 32, reserve: 160, reloadTicks: 30, spread: 0.035, range: 34, tracer: 0x5aff8a, mat: 'goo' },
    'Suppressed and quick on the draw.'],
  ['smg_stingray', 'Stingray', 'smg', 'epic', 13, { damage: 3.2, cooldown: 2, mag: 50, reserve: 200, reloadTicks: 46, spread: 0.04, range: 32, tracer: 0x3affea, mat: 'diamond' },
    'Drum-fed SMG that just keeps going.'],
  ['smg_hypernova', 'Hypernova', 'smg', 'legendary', 21, { damage: 1.8, cooldown: 1, mag: 60, reserve: 240, reloadTicks: 50, spread: 0.05, range: 30, recoil: 0.008, tracer: 0xff9a2a, mat: 'fire' },
    'Twenty rounds a second from a glowing core.'],
  // Assault rifles.
  ['ar_trailblazer', 'Trailblazer', 'ar', 'common', 3, { damage: 3.5, cooldown: 3, mag: 30, reserve: 150, reloadTicks: 34, spread: 0.022, range: 55, tracer: 0xffe9a8, mat: 'iron' },
    'A tough all-rounder in woodland camo.'],
  ['ar_bulldog', 'Tumbleweed', 'ar', 'rare', 8, { damage: 5.5, cooldown: 4, mag: 25, reserve: 125, reloadTicks: 30, spread: 0.018, range: 60, tracer: 0xffe9a8, mat: 'iron' },
    'Compact bullpup that hits hard.'],
  ['ar_tempest', 'Tempest', 'ar', 'epic', 14, { damage: 4.2, cooldown: 3, mag: 32, reserve: 160, reloadTicks: 32, spread: 0.017, range: 62, tracer: 0x3affff, mat: 'diamond' },
    'Steady, accurate and charged with style.'],
  ['ar_aurora', 'Aurora', 'ar', 'legendary', 20, { damage: 4.6, cooldown: 3, mag: 35, reserve: 175, reloadTicks: 32, spread: 0.015, range: 65, tracer: 0xffd27a, mat: 'gold' },
    'Gold-plated rifle with a pin-point dot.'],
  ['ar_prism', 'Prism', 'ar', 'mythic', 28, { damage: 5, cooldown: 3, mag: 40, reserve: 200, reloadTicks: 30, spread: 0.012, range: 70, tracer: 0xff6ae8, mat: 'diamond' },
    'Crystal-powered rainbow rifle.'],
  // Marksman rifles.
  ['dmr_longhorn', 'Longhorn', 'dmr', 'rare', 10, { damage: 9, cooldown: 7, mag: 12, reserve: 60, reloadTicks: 40, spread: 0.006, range: 90, tracer: 0xffd08a, mat: 'wood' },
    'Classic walnut marksman rifle.'],
  ['dmr_peregrine', 'Peregrine', 'dmr', 'legendary', 23, { damage: 11, cooldown: 6, mag: 16, reserve: 80, reloadTicks: 38, spread: 0.005, range: 100, tracer: 0xffd27a, mat: 'gold' },
    'Fast follow-up shots at long range.'],
  // Snipers.
  ['sniper_nightjar', 'Nightjar', 'sniper', 'epic', 16, { damage: 22, cooldown: 30, mag: 5, reserve: 30, reloadTicks: 50, spread: 0.0015, range: 140, knock: 0.3, tracer: 0xc87aff, mat: 'diamond' },
    'Bolt-action hunter of the night.'],
  ['sniper_starpiercer', 'Starpiercer', 'sniper', 'mythic', 30, { damage: 30, cooldown: 34, mag: 4, reserve: 24, reloadTicks: 56, spread: 0.001, range: 160, knock: 0.5, zoom: 0.3, recoil: 0.09, tracer: 0x5affff, mat: 'diamond' },
    'A rail rifle that fires starlight.'],
  // Shotguns.
  ['sg_barnstormer', 'Barnstormer', 'shotgun', 'common', 4, { damage: 2.2, pellets: 8, cooldown: 15, mag: 6, reserve: 36, reloadTicks: 44, spread: 0.12, range: 18, tracer: 0xffe9a8, mat: 'wood' },
    'Pump-action farmhouse favourite.'],
  ['sg_twinfang', 'Twin Fang', 'shotgun', 'rare', 6, { damage: 2.6, pellets: 9, cooldown: 8, mag: 2, reserve: 24, reloadTicks: 30, spread: 0.14, range: 15, knock: 0.5, recoil: 0.08, tracer: 0xbfd4ff, mat: 'iron' },
    'Two barrels, two big bites.'],
  ['sg_thunderclap', 'Thunderclap', 'shotgun', 'epic', 15, { damage: 2, pellets: 6, cooldown: 7, mag: 10, reserve: 40, reloadTicks: 50, spread: 0.13, auto: true, range: 16, recoil: 0.045, tracer: 0xffe11a, mat: 'gold' },
    'Full-auto shotgun with a drum of thunder.'],
  // Machine guns.
  ['lmg_bricklayer', 'Bricklayer', 'lmg', 'rare', 11, { damage: 3.5, cooldown: 3, mag: 80, reserve: 240, reloadTicks: 70, spread: 0.045, range: 55, tracer: 0xffb03a, mat: 'fire' },
    'Lays down a wall of bullets.'],
  ['lmg_avalanche', 'Avalanche', 'lmg', 'legendary', 25, { damage: 3.4, cooldown: 2, mag: 100, reserve: 300, reloadTicks: 80, spread: 0.05, range: 58, knock: 0.1, tracer: 0xbff4ff, mat: 'diamond' },
    'An unstoppable flurry from a frozen drum.'],
  // Classic ids (kept working for every mode).
  ['blaster', 'Goo Blaster', 'blaster', 'common', 1, { damage: 3, cooldown: 4, mag: 30, reserve: 90, reloadTicks: 30, spread: 0.025, range: 40, tracer: 0x7cff6a, mat: 'blaster' },
    'Squirts sticky goo bolts.'],
  ['rifle', 'Block Rifle', 'ar', 'common', 1, { damage: 3.5, cooldown: 3, mag: 30, reserve: 90, reloadTicks: 34, spread: 0.02, range: 60, tracer: 0x7cf7ff, mat: 'iron' },
    'The trusty starter rifle.'],
  ['shotgun', 'Boom Shotgun', 'shotgun', 'rare', 3, { damage: 2.5, pellets: 7, cooldown: 16, mag: 6, reserve: 18, reloadTicks: 40, spread: 0.11, range: 18, tracer: 0xffe9a8, mat: 'wood' },
    'Big boom, short range.'],
  ['sniper', 'Laser Sniper', 'sniper', 'rare', 6, { damage: 17, cooldown: 30, mag: 5, reserve: 15, reloadTicks: 50, spread: 0.002, range: 120, tracer: 0x7cf7ff, mat: 'diamond' },
    'Green-chassis bolt rifle with a laser scope.'],
  ['heavy_blaster', 'Heavy Blaster', 'blaster', 'rare', 8, { damage: 7, cooldown: 8, mag: 14, reserve: 42, reloadTicks: 40, spread: 0.03, auto: false, range: 40, knock: 0.35, recoil: 0.04, tracer: 0x7cff6a, mat: 'goo' },
    'Lobs fat globs of goo that shove targets back.'],
  ['minigun', 'LAST STAND MINIGUN', 'heavy', 'mythic', 1, { damage: 4, cooldown: 1, mag: 300, reserve: 900, reloadTicks: 50, spread: 0.06, range: 50, knock: 0.25, tracer: 0xffb03a, mat: 'fire' },
    'Only for the last survivor standing.', true],
];

// Variants: new guns that reuse a base gun's 3D model with their own colour
// scheme (hue shift in degrees, saturation) and their own stats.
// [id, name, cls, rarity, level, stats, desc, baseModel, hue, sat]
const VARIANTS = [
  ['pistol_frostbite', 'Frostbite', 'pistol', 'rare', 4, { damage: 5, cooldown: 6, mag: 10, reserve: 60, reloadTicks: 24, spread: 0.016, range: 48, tracer: 0x9fe8ff, mat: 'diamond' }, 'Ice-blue sidearm with a crisp, accurate shot.', 'pistol_pip', 190, 1.3],
  ['pistol_viperfang', 'Viperfang', 'pistol', 'epic', 10, { damage: 3.5, cooldown: 3, mag: 18, reserve: 90, reloadTicks: 24, spread: 0.022, auto: true, range: 36, tracer: 0x5aff8a, mat: 'goo' }, 'Venom-green auto pistol.', 'pistol_hornet', 95, 1.2],
  ['pistol_regal', 'Regal Magnum', 'pistol', 'mythic', 26, { damage: 15, cooldown: 15, mag: 6, reserve: 36, reloadTicks: 38, spread: 0.008, range: 70, knock: 0.4, tracer: 0xd88aff, mat: 'fire' }, 'Royal purple hand cannon.', 'pistol_ironclad', 270, 1.4],
  ['smg_ember', 'Ember Rush', 'smg', 'rare', 6, { damage: 2.8, cooldown: 2, mag: 34, reserve: 170, reloadTicks: 28, spread: 0.04, range: 30, tracer: 0xff8a3a, mat: 'fire' }, 'Hot-orange bullet hose.', 'smg_buzz', 25, 1.4],
  ['smg_glacier', 'Glacier', 'smg', 'epic', 13, { damage: 3.2, cooldown: 2, mag: 30, reserve: 150, reloadTicks: 26, spread: 0.03, range: 36, tracer: 0x9fe8ff, mat: 'diamond' }, 'Steady, cold and accurate for an SMG.', 'smg_stingray', 180, 1.2],
  ['smg_phantom', 'Phantom', 'smg', 'legendary', 20, { damage: 3.6, cooldown: 2, mag: 36, reserve: 180, reloadTicks: 26, spread: 0.032, range: 38, tracer: 0xc8a8ff, mat: 'goo' }, 'Ghostly violet, nearly silent.', 'smg_viper', 230, 0.9],
  ['ar_jungle', 'Jungle Runner', 'ar', 'common', 3, { damage: 3.6, cooldown: 3, mag: 30, reserve: 120, reloadTicks: 32, spread: 0.022, range: 55, tracer: 0xc8ff7a, mat: 'iron' }, 'Camo-green all-rounder.', 'ar_trailblazer', 80, 1.1],
  ['ar_crimson', 'Crimson Tide', 'ar', 'rare', 9, { damage: 4.2, cooldown: 3, mag: 30, reserve: 120, reloadTicks: 32, spread: 0.02, range: 58, tracer: 0xff5a6a, mat: 'fire' }, 'Deep red rifle that hits a bit harder.', 'ar_tempest', 330, 1.3],
  ['ar_solar', 'Solar Flare', 'ar', 'epic', 15, { damage: 4.6, cooldown: 3, mag: 28, reserve: 112, reloadTicks: 30, spread: 0.018, range: 60, tracer: 0xffd23f, mat: 'gold' }, 'Golden rifle with a blazing tracer.', 'ar_aurora', 45, 1.5],
  ['ar_abyss', 'Abyss', 'ar', 'legendary', 22, { damage: 5, cooldown: 3, mag: 32, reserve: 128, reloadTicks: 30, spread: 0.016, range: 62, tracer: 0x5a8aff, mat: 'diamond' }, 'Midnight-blue precision rifle.', 'ar_prism', 210, 1.1],
  ['ar_toxin', 'Toxin', 'ar', 'epic', 17, { damage: 4.4, cooldown: 3, mag: 30, reserve: 120, reloadTicks: 32, spread: 0.02, range: 56, tracer: 0x9cff3a, mat: 'goo' }, 'Radioactive green bullpup.', 'ar_bulldog', 100, 1.5],
  ['dmr_sandstorm', 'Sandstorm', 'dmr', 'rare', 11, { damage: 9, cooldown: 9, mag: 10, reserve: 40, reloadTicks: 38, spread: 0.008, range: 80, tracer: 0xffd8a0, mat: 'gold' }, 'Desert marksman rifle.', 'dmr_longhorn', 35, 0.8],
  ['dmr_glint', 'Glint', 'dmr', 'legendary', 23, { damage: 11, cooldown: 9, mag: 10, reserve: 40, reloadTicks: 36, spread: 0.006, range: 90, tracer: 0x7cf7ff, mat: 'diamond' }, 'Polished cyan marksman rifle.', 'dmr_peregrine', 170, 1.3],
  ['sniper_ruby', 'Ruby Lance', 'sniper', 'epic', 16, { damage: 18, cooldown: 30, mag: 5, reserve: 15, reloadTicks: 48, spread: 0.002, range: 130, tracer: 0xff4a6a, mat: 'fire' }, 'Red-hot bolt-action sniper.', 'sniper_nightjar', 340, 1.4],
  ['sniper_void', 'Voidcaller', 'sniper', 'mythic', 28, { damage: 21, cooldown: 32, mag: 4, reserve: 12, reloadTicks: 50, spread: 0.0015, range: 140, tracer: 0xb06bff, mat: 'goo' }, 'One shot, one very purple message.', 'sniper_starpiercer', 260, 1.2],
  ['sg_bramble', 'Bramble', 'shotgun', 'common', 4, { damage: 2.4, cooldown: 14, mag: 6, reserve: 30, reloadTicks: 40, spread: 0.11, pellets: 8, range: 16, tracer: 0xc8ff7a, mat: 'iron' }, 'Leafy green pump shotgun.', 'sg_barnstormer', 90, 1.1],
  ['sg_inferno', 'Inferno', 'shotgun', 'legendary', 21, { damage: 3, cooldown: 12, mag: 6, reserve: 30, reloadTicks: 36, spread: 0.1, pellets: 9, range: 18, tracer: 0xff8a3a, mat: 'fire' }, 'Flame-orange double barrel.', 'sg_twinfang', 20, 1.5],
  ['lmg_tundra', 'Tundra', 'lmg', 'epic', 18, { damage: 3.8, cooldown: 2, mag: 80, reserve: 240, reloadTicks: 60, spread: 0.04, range: 50, tracer: 0xdff4ff, mat: 'diamond' }, 'Snow-white belt-fed machine gun.', 'lmg_bricklayer', 200, 0.5],
  ['lmg_magma', 'Magma Belt', 'lmg', 'legendary', 25, { damage: 4.2, cooldown: 2, mag: 90, reserve: 270, reloadTicks: 60, spread: 0.042, range: 52, tracer: 0xff6a2a, mat: 'fire' }, 'Glowing lava-red LMG.', 'lmg_avalanche', 15, 1.6],
  ['blaster_berry', 'Berry Blaster', 'blaster', 'common', 2, { damage: 3.2, cooldown: 5, mag: 20, reserve: 80, reloadTicks: 30, spread: 0.03, range: 34, tracer: 0xff7ad9, mat: 'goo' }, 'Pink goo splatter gun.', 'blaster', 300, 1.3],
];
for (const [id, name, cls, rarity, level, stats, desc, model, hue, sat] of VARIANTS) DEFS.push([id, name, cls, rarity, level, { ...stats, model, hue, sat }, desc]);

export const GUN_STATS = {};
export const GUNS = [];
// Class reference damage: guns that hit harder than their class kick harder.
const REF_DMG = { pistol: 5, smg: 3, ar: 4, dmr: 9, sniper: 17, shotgun: 2.5, lmg: 4, blaster: 3, heavy: 4 };
for (const [id, name, cls, rarity, level, stats, desc, special] of DEFS) {
  const c = GUN_CLASSES[cls];
  const heavy = Math.min(1.6, Math.max(0.75, Math.sqrt((stats.damage ?? REF_DMG[cls]) / REF_DMG[cls])));
  GUN_STATS[id] = {
    name, cls, rarity, unlock: level,
    slot: c.slot, sound: c.sound, zoom: c.zoom, recoil: +(c.recoil * heavy).toFixed(4), auto: c.auto, range: c.range,
    ...stats,
  };
  GUNS.push({ id, name, rarity, level, slot: special ? 'special' : c.slot, cls, price: special ? 0 : RARITY_PRICE[rarity], desc, ...(special ? { special: true } : {}), ...(stats.model ? { model: stats.model, hue: stats.hue, sat: stats.sat } : {}) });
}

export const gunById = (id) => GUNS.find((g) => g.id === id) ?? null;
// Guns a player of `level` can unlock (excludes specials like the minigun).
export const gunsForLevel = (level) => GUNS.filter((g) => !g.special && g.level <= level);

// 0..1 stat bars for shop cards: damage (per trigger pull), fire rate, range,
// accuracy, mobility (inverse of size), magazine.
export function gunBars(id) {
  const s = GUN_STATS[id];
  if (!s) return null;
  const clamp = (v) => Math.max(0.05, Math.min(1, v));
  const perShot = s.damage * (s.pellets ?? 1);
  return {
    damage: clamp(perShot / 30),
    rate: clamp(20 / s.cooldown / 20),
    range: clamp(s.range / 160),
    accuracy: clamp(1 - s.spread / 0.14),
    mobility: clamp({ pistol: 1, smg: 0.85, blaster: 0.8, shotgun: 0.65, ar: 0.65, dmr: 0.5, lmg: 0.35, sniper: 0.35, heavy: 0.2 }[s.cls] ?? 0.6),
    mag: clamp(s.mag / 100),
  };
}
