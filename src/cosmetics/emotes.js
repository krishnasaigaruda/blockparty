// Emotes (owned by the in-game UI package): bought in the B menu (EMOTES tab)
// or any shop that lists them, played from the Q wheel. The animation for each
// id lives in src/game/actor.js (EMOTE_POSES); this file is the catalogue.
//   { id, name, price, currency?, rarity, dur (seconds), loop?, fx?, thumbT?, desc }
//   Prices are already in the economy's scale (coins x3; Party Bucks, stored as
//   'gems', are rare so they cost 3-16), so rescalePrices() must not touch them.
//   loop: keeps playing until the player moves (capped at `dur`).
//   fx: particles while playing ('confetti' | 'sparkle' | 'notes' | 'hearts' | 'feathers' | 'sweat').
//   thumbT: time (s) of the pose used for the card picture.
import { getProfile, save, spend } from '../profile.js';

export const EMOTES = [
  { id: 'wave', name: 'Hello There', price: 0, rarity: 'common', dur: 2.2, thumbT: 0.55, desc: 'A big friendly wave.' },
  { id: 'cheer', name: 'Woo-hoo!', price: 0, rarity: 'common', dur: 2.4, fx: 'confetti', thumbT: 0.5, desc: 'Both arms up, little hops.' },
  { id: 'clap', name: 'Applause', price: 0, rarity: 'common', dur: 2.4, thumbT: 0.3, desc: 'Clap for a great play.' },
  { id: 'point', name: 'Over There!', price: 0, rarity: 'common', dur: 2.0, thumbT: 0.6, desc: 'Point the way.' },
  { id: 'salute', name: 'Yes Captain', price: 750, rarity: 'common', dur: 2.2, thumbT: 0.8, desc: 'A crisp salute.' },
  { id: 'bow', name: 'Take a Bow', price: 900, rarity: 'common', dur: 2.4, thumbT: 1.0, desc: 'Thank you, thank you.' },
  { id: 'shrug', name: 'Who Knows', price: 1050, rarity: 'common', dur: 2.0, thumbT: 0.7, desc: 'No idea. None.' },
  { id: 'facepalm', name: 'Oh No...', price: 1200, rarity: 'common', dur: 2.6, thumbT: 1.0, desc: 'When a teammate misses.' },
  { id: 'laugh', name: 'Giggle Fit', price: 1350, rarity: 'common', dur: 2.8, thumbT: 0.9, desc: 'Laugh it up.' },
  { id: 'think', name: 'Hmmm', price: 1800, rarity: 'rare', dur: 3.0, thumbT: 1.1, desc: 'Deep in thought.' },
  { id: 'flex', name: 'Block Muscles', price: 2250, rarity: 'rare', dur: 2.8, fx: 'sparkle', thumbT: 0.9, desc: 'Show off those pixels.' },
  { id: 'sit', name: 'Comfy Seat', price: 2400, rarity: 'rare', dur: 30, loop: true, thumbT: 1.2, desc: 'Sit down for a rest. Move to stand up.' },
  { id: 'jacks', name: 'Star Jumps', price: 2700, rarity: 'rare', dur: 5, loop: true, fx: 'sweat', thumbT: 0.18, desc: 'Warm up before the round.' },
  { id: 'spin', name: 'Twirl', price: 3000, rarity: 'rare', dur: 1.8, fx: 'sparkle', thumbT: 0.7, desc: 'A double spin.' },
  { id: 'headbang', name: 'Air Guitar', price: 3900, rarity: 'epic', dur: 8, loop: true, fx: 'notes', thumbT: 0.4, desc: 'Shred an invisible solo.' },
  { id: 'bop', name: 'Block Bop', price: 4200, rarity: 'epic', dur: 8, loop: true, fx: 'notes', thumbT: 0.25, desc: 'Side to side to the beat.' },
  { id: 'robot', name: 'Robo Groove', price: 4500, rarity: 'epic', dur: 8, loop: true, fx: 'notes', thumbT: 0.6, desc: 'Beep. Boop. Dance.' },
  { id: 'chicken', name: 'Funky Chicken', price: 5100, rarity: 'epic', dur: 8, loop: true, fx: 'feathers', thumbT: 0.15, desc: 'Flap and peck.' },
  { id: 'pushups', name: 'Push-up Pro', price: 4, currency: 'gems', rarity: 'legendary', dur: 8, loop: true, fx: 'sweat', thumbT: 0.1, desc: 'Ten more. Easy.' },
  { id: 'noodle', name: 'Noodle Arms', price: 5, currency: 'gems', rarity: 'legendary', dur: 8, loop: true, fx: 'notes', thumbT: 0.35, desc: 'No bones, just vibes.' },
  { id: 'shuffle', name: 'Cube Shuffle', price: 6, currency: 'gems', rarity: 'legendary', dur: 8, loop: true, fx: 'notes', thumbT: 0.2, desc: 'Fast feet, faster beat.' },
  { id: 'hearts', name: 'Love You All', price: 7, currency: 'gems', rarity: 'legendary', dur: 2.8, fx: 'hearts', thumbT: 1.0, desc: 'Spread some love.' },
  { id: 'supernova', name: 'Supernova', price: 10, currency: 'gems', rarity: 'mythic', dur: 3.2, fx: 'confetti', thumbT: 2.2, desc: 'Leap, spin and burst like a star.' },
];

for (const e of EMOTES) e.priceScaled = true;   // see rescalePrices() in catalog.js
const BY_ID = new Map(EMOTES.map((e) => [e.id, e]));
export const emoteById = (id) => BY_ID.get(id) ?? null;
export const WHEEL_SLOTS = 8;

export function ownsEmote(id, p = getProfile()) {
  const e = BY_ID.get(id);
  return !!e && (e.price === 0 || (p.owned.emotes ?? []).includes(id));
}

export function ownedEmotes(p = getProfile()) { return EMOTES.filter((e) => ownsEmote(e.id, p)); }

// The 8 wheel slots as shown: equipped ids, with empty slots filled by other
// owned emotes so a new player's wheel is never mostly empty.
export function wheelEmotes(p = getProfile()) {
  const eq = (p.equipped.emotes ?? []).slice(0, WHEEL_SLOTS);
  while (eq.length < WHEEL_SLOTS) eq.push(null);
  const out = eq.map((id) => (id && ownsEmote(id, p) ? id : null));
  const spare = ownedEmotes(p).map((e) => e.id).filter((id) => !out.includes(id));
  for (let i = 0; i < WHEEL_SLOTS; i++) if (!out[i] && spare.length) out[i] = spare.shift();
  return out;
}

// Put an owned emote in a wheel slot (swaps if it is already elsewhere).
export function equipEmote(id, slot) {
  const p = getProfile();
  if (!ownsEmote(id, p) || slot < 0 || slot >= WHEEL_SLOTS) return false;
  const cur = wheelEmotes(p);
  const at = cur.indexOf(id);
  if (at >= 0 && at !== slot) cur[at] = cur[slot];
  cur[slot] = id;
  p.equipped.emotes = cur;
  save();
  return true;
}

// Buy with coins or Party Bucks ('gems'). Returns true when owned afterwards.
export function buyEmote(id) {
  const e = BY_ID.get(id);
  if (!e) return false;
  const p = getProfile();
  if (ownsEmote(id, p)) return true;
  if (!spend(e.price, e.currency ?? 'coins')) return false;
  p.owned.emotes = [...(p.owned.emotes ?? []), id];
  // Drop it into the first slot that only held a filler.
  const eq = (p.equipped.emotes ?? []).slice(0, WHEEL_SLOTS);
  while (eq.length < WHEEL_SLOTS) eq.push(null);
  const free = eq.indexOf(null);
  if (free >= 0) eq[free] = id;
  p.equipped.emotes = eq;
  save();
  return true;
}

// Prices doubled (user request): every paid emote costs 2x.
const PRICE_X2 = true;
for (const em of EMOTES) if (em.price > 0 && !em.priceDoubled) { em.price *= 2; em.priceDoubled = true; }
