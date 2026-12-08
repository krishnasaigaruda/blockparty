// Guns by rank for the kit modes (War and Capture the Flag), the same way
// Infection does it: every gun has the level that unlocks it (guns.js), a
// player only gets guns their level allows, and a bot gets guns that match
// its own level. In the kit picker (B) the guns a player can't use yet are
// locked and show the level they need.
import { GUNS } from '../engine/game/guns.js';
import { getItem } from '../engine/game/items.js';
import { getProfile } from '../profile.js';
import { iconURL } from '../game/hud.js';

// Your own level comes from your profile; everyone else's from their actor
// (players send it when they join, bots get one from their skill).
export const lvlOf = (g, a) => (a === g.me ? getProfile().level ?? 1 : a?.level ?? 1);
export const gunLevel = (id) => GUNS.find((x) => x.id === id)?.level ?? 1;
export const byLevel = (list) => [...list].sort((p, q) => gunLevel(p) - gunLevel(q));

// The guns of a list that `lvl` has unlocked (never empty: the first one
// always counts as unlocked).
export function unlocked(list, lvl) {
  const ok = list.filter((id) => gunLevel(id) <= lvl);
  return ok.length ? ok : list.slice(0, 1);
}

// The gun for this life: the player's own pick when their level allows it,
// otherwise one of the three best guns they have unlocked (people take them
// in turn, life by life; bots pick one at random).
export function rankGun(g, a, list, life, pref) {
  if (!list.length) return null;
  const ok = unlocked(list, lvlOf(g, a));
  if (pref && ok.includes(pref)) return pref;
  const top = ok.slice(-3);
  if (!a?.human) return top[Math.floor(Math.random() * top.length)];
  return top[((life ?? 1) - 1 + top.length * 99) % top.length];
}

// Can `a` use this gun? A message for the player when not.
export function gunLock(g, a, id) {
  const need = gunLevel(id);
  if (need <= lvlOf(g, a)) return '';
  return `Reach level ${need} to unlock ${GUNS.find((x) => x.id === id)?.name ?? getItem(id)?.name ?? id}`;
}

// Shop cards for guns. `level` makes the in-game menu lock the card and show
// the level needed; `tag` is the small label under an unlocked card.
export function gunCards(list, selected, tag) {
  return list.map((id) => {
    const d = GUNS.find((x) => x.id === id);
    const it = getItem(id);
    return {
      id, name: d?.name ?? it?.name ?? id, icon: iconURL(id), rarity: d?.rarity ?? 'common', level: d?.level ?? 1, owned: true,
      selected: selected === id, tag: typeof tag === "function" ? tag(id) : tag, desc: d?.desc ?? '',
      verb: 'PICK', doneText: 'PICKED',
    };
  });
}
