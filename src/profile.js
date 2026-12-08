// The player's saved profile: name, money, level, owned cosmetics, pets,
// stats per mode and saved worlds. Everything lives in localStorage.
// It also keeps the Bedwars game's settings in sync (name + look).
import { BACKS, BOOTS, CAPES, FACES, HANDS, HATS, SHOULDERS, SKINS, TRAILS, ZOMBIES } from './cosmetics/catalog.js';
import { PETS, RARITY } from './cosmetics/pets.js';
import { EARN, currentEvent, localDay } from './events.js';

const KEY = 'blockparty-profile';
const BEDWARS_KEY = 'blockwars-settings';

const ADJ = ['Swift', 'Lucky', 'Bouncy', 'Crafty', 'Sneaky', 'Mighty', 'Fluffy', 'Turbo', 'Pixel', 'Cosmic', 'Sunny', 'Brave'];
const NOUN = ['Fox', 'Builder', 'Miner', 'Panda', 'Knight', 'Dragon', 'Cactus', 'Ninja', 'Golem', 'Otter', 'Comet', 'Waffle'];
export const randomName = () => ADJ[Math.floor(Math.random() * ADJ.length)] + NOUN[Math.floor(Math.random() * NOUN.length)] + Math.floor(Math.random() * 90 + 10);

const DEFAULTS = () => ({
  name: randomName(),
  coins: 1500,
  gems: 5,
  xp: 0,
  level: 1,
  look: {},                       // wardrobe choices (hair, skin, ...)
  owned: { skins: ['default'], hats: ['none'], faces: ['none'], backs: ['none'], shoulders: ['none'], hands: ['none'], boots: ['none'], capes: ['none'], trails: ['none'], zombies: ['classic'] },
  equipped: { skin: 'default', hat: 'none', face: 'none', back: 'none', shoulder: 'none', hands: 'none', boots: 'none', cape: 'none', trail: 'none', zombie: 'classic', pet: null },
  pets: [],                       // [{ uid, kind, golden }]
  stats: {},                      // { modeId: { played, wins, kills, best } }
  daily: { last: '', streak: 0 },
  settings: { sensitivity: 1, fov: 75, volume: 0.6, music: 0.4, difficulty: 'normal', bobbing: true, bwMode: 'solo' },
  saves: {},                      // small per-mode saves (oneblock progress etc.)
  created: Date.now(),
});

let profile = null;
const listeners = new Set();

export function getProfile() {
  if (profile) return profile;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { saved = {}; }
  const d = DEFAULTS();
  profile = { ...d, ...saved, owned: { ...d.owned, ...(saved.owned ?? {}) }, equipped: { ...d.equipped, ...(saved.equipped ?? {}) }, settings: { ...d.settings, ...(saved.settings ?? {}) } };
  // Everyone starts with a free pup.
  profile.owned.zombies ??= ['classic'];
  profile.owned.emotes ??= ['wave'];
  profile.owned.guns ??= ['blaster', 'rifle'];
  profile.equipped.emotes ??= ['wave', null, null, null, null, null, null, null];
  profile.equipped.gun ??= 'rifle';
  profile.equipped.zclass ??= 'runner';
  profile.equipped.zombie ??= 'classic';
  if (!profile.starterPet) {
    profile.starterPet = true;
    const pet = { uid: 'starter', kind: 'dog', golden: false };
    profile.pets.push(pet);
    if (!profile.equipped.pet) profile.equipped.pet = pet.uid;
    save();
  }
  if (!saved.name) save();
  return profile;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* storage full or blocked */ }
  syncBedwars();
  for (const fn of listeners) fn(profile);
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// The look a PlayerModel gets: wardrobe choices + the equipped skin's outfit.
export function fullLook(p = getProfile()) {
  const skin = SKINS.find((s) => s.id === p.equipped.skin) ?? SKINS[0];
  return { ...(skin.look ?? {}), ...p.look, outfit: skin.outfit };
}

export function cosmetics(p = getProfile()) {
  return {
    hat: p.equipped.hat !== 'none' ? p.equipped.hat : null,
    face: p.equipped.face && p.equipped.face !== 'none' ? p.equipped.face : null,
    back: p.equipped.back && p.equipped.back !== 'none' ? p.equipped.back : null,
    shoulder: p.equipped.shoulder && p.equipped.shoulder !== 'none' ? p.equipped.shoulder : null,
    hands: p.equipped.hands && p.equipped.hands !== 'none' ? p.equipped.hands : null,
    boots: p.equipped.boots && p.equipped.boots !== 'none' ? p.equipped.boots : null,
    cape: CAPES.find((c) => c.id === p.equipped.cape && c.id !== 'none') ?? null,
    trail: TRAILS.find((t) => t.id === p.equipped.trail && t.id !== 'none') ?? null,
    pet: p.pets.find((x) => x.uid === p.equipped.pet) ?? null,
  };
}

// Bedwars reads its own settings; keep the name and wardrobe in step.
function syncBedwars() {
  try {
    const bw = JSON.parse(localStorage.getItem(BEDWARS_KEY) || '{}');
    bw.name = profile.name;
    bw.look = { ...profile.look };
    localStorage.setItem(BEDWARS_KEY, JSON.stringify(bw));
  } catch { /* ignore */ }
}

// ------------------------------------------------------------ money & levels

export const xpForLevel = (lv) => 200 + (lv - 1) * 150;

export function addCoins(n) { const p = getProfile(); p.coins = Math.max(0, Math.round(p.coins + n)); save(); }
export function addGems(n) { const p = getProfile(); p.gems = Math.max(0, Math.round(p.gems + n)); save(); }

export function spend(price, currency = 'coins') {
  const p = getProfile();
  if (p[currency] < price) return false;
  p[currency] -= price;
  save();
  return true;
}

// Pet bonus multiplies coin rewards.
export function petBonus(p = getProfile()) {
  const pet = p.pets.find((x) => x.uid === p.equipped.pet);
  if (!pet) return 0;
  const r = RARITY[PETS[pet.kind]?.rarity]?.bonus ?? 0;
  return pet.golden ? r * 2 : r;
}

// Rewards after a game. Returns what was given (for the results screen).
export function reward(modeId, { won = false, kills = 0, score = 0, coins = 0, xp = 0, seconds = 0 } = {}) {
  const p = getProfile();
  const s = (p.stats[modeId] ??= { played: 0, wins: 0, kills: 0, best: null });
  s.played++;
  if (won) s.wins++;
  s.kills += kills;
  const base = coins || (25 + kills * 10 + (won ? 100 : 0) + Math.round(score));
  const bonus = Math.round(base * petBonus(p));
  const gainXp = xp || (40 + kills * 8 + (won ? 80 : 0));
  p.coins += base + bonus;
  p.xp += gainXp;
  const levels = [];
  // Party Bucks (the VIP currency) are rare: a game only now and then drops
  // 1 or 2 (a bit likelier when you win); every 10th level gives 1. The main
  // source is the daily reward (see dailyStatus); each seasonal event's
  // first daily gift adds one more (see claimEventGift).
  let gems = Math.random() < (won ? 0.05 : 0.015) ? (Math.random() < 0.3 ? 2 : 1) : 0;
  while (p.xp >= xpForLevel(p.level)) {
    p.xp -= xpForLevel(p.level);
    p.level++;
    levels.push(p.level);
    if (p.level % 10 === 0) gems++;
  }
  p.gems += gems;
  // Seasonal event: a small extra chance of a Party Buck for a win (capped per day).
  let evBuck = 0;
  if (won && currentEvent()) {
    const d = eventDay(p);
    if (d.win < EARN.winBucksPerDay && Math.random() < EARN.winChance) { d.win++; evBuck = 1; p.gems += 1; }
  }
  save();
  return { coins: base, bonus, xp: gainXp, gems: gems + evBuck, levels, evBuck };
}

export function setBest(modeId, value, lowerIsBetter = true) {
  const p = getProfile();
  const s = (p.stats[modeId] ??= { played: 0, wins: 0, kills: 0, best: null });
  const better = s.best == null || (lowerIsBetter ? value < s.best : value > s.best);
  if (better) { s.best = value; save(); }
  return better;
}

// ------------------------------------------------------------ daily reward

// Days roll over at the player's own local midnight (not UTC: an evening
// claim in the Americas used to count as the next day).
const ymdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymdLocal(new Date());
export const localDayKey = today;
export const DAILY = [200, 300, 400, 500, 700, 900, 1500];
// The streak never ends: day 8 starts week 2, and every full week adds 100
// coins to each day (up to +2000), so long streaks keep paying more.
export const dailyCoins = (n) => DAILY[n % 7] + Math.min(2000, Math.floor(n / 7) * 100);

export function dailyStatus() {
  const p = getProfile();
  const t = today();
  // Claims saved before the local-day fix (no v) were UTC days: treat them as
  // yesterday so nobody is locked out or loses a streak by the switch.
  const legacy = p.daily.last && !p.daily.v;
  if (p.daily.last === t && !legacy) return { ready: false, streak: p.daily.streak };
  const yd = new Date(); yd.setDate(yd.getDate() - 1);
  const y = ymdLocal(yd);
  const streak = p.daily.last === y || (legacy && (p.daily.last === t || p.daily.last === y)) ? p.daily.streak : 0;
  // Party Bucks: 2 for a full week's streak (day 7), otherwise a rare 1 (rolled once per day).
  const lucky = (hashDay(t) % 100) < 8;
  return { ready: true, streak, coins: dailyCoins(streak), gems: streak % 7 === 6 ? 2 : lucky ? 1 : 0 };
}

function hashDay(t) { let h = 2166136261; for (const ch of t + (getProfile().name ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

export function claimDaily() {
  const st = dailyStatus();
  if (!st.ready) return null;
  const p = getProfile();
  p.daily = { last: today(), streak: st.streak + 1, v: 2 };
  p.coins += st.coins;
  p.gems += st.gems;
  save();
  return st;
}

// ------------------------------------------------------------ pets

let uidSeed = Date.now() % 100000;
export function addPet(kind, golden = false) {
  const p = getProfile();
  const pet = { uid: `p${(uidSeed++).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, kind, golden };
  p.pets.push(pet);
  if (!p.equipped.pet) p.equipped.pet = pet.uid;
  save();
  return pet;
}

// Three of the same normal pet fuse into one golden pet (double bonus).
export function fusePets(kind) {
  const p = getProfile();
  const same = p.pets.filter((x) => x.kind === kind && !x.golden);
  if (same.length < 3) return null;
  const use = same.slice(0, 3).map((x) => x.uid);
  p.pets = p.pets.filter((x) => !use.includes(x.uid));
  if (use.includes(p.equipped.pet)) p.equipped.pet = null;
  return addPet(kind, true);
}

export function sellPet(uid) {
  const p = getProfile();
  const pet = p.pets.find((x) => x.uid === uid);
  if (!pet) return 0;
  const value = { common: 100, rare: 300, epic: 800, legendary: 2000, mythic: 5000 }[PETS[pet.kind].rarity] * (pet.golden ? 4 : 1);
  p.pets = p.pets.filter((x) => x.uid !== uid);
  if (p.equipped.pet === uid) p.equipped.pet = null;
  p.coins += value;
  save();
  return value;
}

export function ownedHas(cat, id) { return getProfile().owned[cat]?.includes(id); }
export function grant(cat, id) { const p = getProfile(); if (!p.owned[cat].includes(id)) p.owned[cat].push(id); save(); }

export function catalogFor(cat) { return { skins: SKINS, hats: HATS, faces: FACES, backs: BACKS, shoulders: SHOULDERS, hands: HANDS, boots: BOOTS, capes: CAPES, trails: TRAILS, zombies: ZOMBIES }[cat]; }
export const SLOT_OF = { skins: 'skin', hats: 'hat', faces: 'face', backs: 'back', shoulders: 'shoulder', hands: 'hands', boots: 'boots', capes: 'cape', trails: 'trail', zombies: 'zombie' };

// Party Bucks <-> coins exchange.
export const RATE = { buy: 6000, sell: 6000 };   // the same price both ways   // coins per Party Buck when buying / selling (buying is pricey: they're the rare currency)
export const BUY_PER_DAY = 2;                     // and only a couple a day
export function exchange(dir, n) {
  const p = getProfile();
  n = Math.max(1, Math.floor(n));
  if (dir === 'buy') {
    const t = today();
    if (p.bucksBought?.day !== t) p.bucksBought = { day: t, n: 0 };
    if (p.bucksBought.n + n > BUY_PER_DAY) return false;
    if (p.coins < n * RATE.buy) return false;
    p.coins -= n * RATE.buy; p.gems += n; p.bucksBought.n += n;
  }
  else { if (p.gems < n) return false; p.gems -= n; p.coins += n * RATE.sell; }
  save();
  return true;
}

// ------------------------------------------------------------ emotes
// owned.emotes: ids bought; equipped.emotes: the 8 slots of the Q wheel.

export function emoteSlots(p = getProfile()) {
  const w = Array.isArray(p.equipped.emotes) ? p.equipped.emotes.slice(0, 8) : [];
  while (w.length < 8) w.push(null);
  p.equipped.emotes = w;
  return w;
}

export const onWheel = (id, p = getProfile()) => emoteSlots(p).includes(id);

// Puts an owned emote on the wheel (first free slot, else the last one), or
// takes it off. Returns true when it is now on the wheel.
export function toggleWheel(id) {
  const p = getProfile();
  const w = emoteSlots(p);
  const i = w.indexOf(id);
  if (i >= 0) { w[i] = null; save(); return false; }
  const free = w.indexOf(null);
  w[free >= 0 ? free : 7] = id;
  save();
  return true;
}

export function zombieSkin(p = getProfile()) { return ZOMBIES.find((z) => z.id === p.equipped.zombie) ?? ZOMBIES[0]; }

// ------------------------------------------------------------ seasonal events
// While an event is live you can earn Party Bucks (still rare): the daily
// event gift, every EARN.picksPerBuck map collectibles (capped per day) and a
// small chance on wins (capped per day). The counters live in the profile:
//   evDay   = { day, gift, picks, pickBucks, win }   (today's progress)
//   evFound = { [eventId]: collectibles found in total }

export function eventDay(p = getProfile()) {
  const t = localDay();
  if (p.evDay?.day !== t) p.evDay = { day: t, gift: false, picks: 0, pickBucks: 0, win: 0 };
  return p.evDay;
}

// A map collectible picked up. Returns { buck: 0|1, toNext, capped, found }.
export function collectEventPickup(eventId) {
  const p = getProfile();
  const d = eventDay(p);
  p.evFound ??= {};
  p.evFound[eventId] = (p.evFound[eventId] ?? 0) + 1;
  let buck = 0;
  const capped = d.pickBucks >= EARN.pickBucksPerDay;
  if (!capped) {
    d.picks++;
    if (d.picks >= EARN.picksPerBuck) { d.picks = 0; d.pickBucks++; p.gems += 1; buck = 1; }
  }
  save();
  return { buck, toNext: EARN.picksPerBuck - d.picks, capped: d.pickBucks >= EARN.pickBucksPerDay, found: p.evFound[eventId] };
}

// The live event's daily gift: { ready, bucks, coins, ev }.
export function eventGiftStatus() {
  const ev = currentEvent();
  if (!ev) return null;
  return { ready: !eventDay().gift, bucks: EARN.giftBucks, coins: EARN.giftCoins, ev };
}

export function claimEventGift() {
  const st = eventGiftStatus();
  if (!st?.ready) return null;
  const p = getProfile();
  eventDay(p).gift = true;
  p.gems += st.bucks;
  p.coins += st.coins;
  save();
  return st;
}
