// Survival systems shared by Survival World and Dino Survival:
//  - recipes (hand + crafting table), crafting tables open the craft panel
//  - furnaces and campfires: 3-slot containers (input, fuel, result) that
//    smelt over time on the host and push live progress to whoever looks
//  - chests that spill when broken, bedrolls (respawn point, sleep through
//    the night when every player is in bed)
//  - torches/lamps light the dark (real point lights) and caves go dark
//  - day/night clock, saplings that grow into trees, leaves that drop
//    apples and saplings, ores that drop raw chunks, bows you draw and loose
//  - players' inventories, positions and beds saved between sessions
import * as THREE from 'three';
import { getItem, stackSize } from '../../engine/game/items.js';
import { B, BLOCKS, placeVariant, pairMate } from '../../engine/world/blocks.js';
import { play } from '../../engine/audio.js';
import { tree } from '../../game/worldgen.js';
import { LIGHT_BLOCKS, shootArrow, skyExposed } from '../../game/mobs.js';
import { SB, isBed } from './items.js';
import { spruce } from './terrain.js';
import { ALL_LOGS, BASE_RECIPES, BUILD_SMELT, LOGS, PL } from './crafting.js';
import { openFurnaceUI, openGrid, openLoom, stationWatch } from './stations.js';
export { LOGS };

export const bi = (id) => `block:${id}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LEAVES = new Set([B.OAK_LEAF, B.LEAF, B.LEAF_AUTUMN, B.JUNGLE_LEAF]);

// ------------------------------------------------------------ recipes

const T = B.CRAFTING;
const P = bi(B.PLANKS);
export { BASE_RECIPES };

// The craft list for this player: planks only for logs you carry, things you
// can make right now first.
export function recipeList(game, extra = []) {
  const inv = game?.me?.inv;
  let list = [...BASE_RECIPES, ...extra];
  if (!inv) return list;
  const haveLog = LOGS.some((l) => inv.count(bi(l)) > 0);
  list = list.filter((r) => !r.log || inv.count(bi(r.log)) > 0 || (!haveLog && r.log === B.OAK_LOG));
  const near = game.nearBlock?.(T) ?? false;
  const can = (r) => r.in.every(([id, n]) => inv.count(id) >= n) && (!r.station || near);
  return list.map((r, i) => ({ r, i, c: can(r) })).sort((a, b) => (b.c - a.c) || (a.i - b.i)).map((x) => x.r);
}

// Crafting needs the table when a recipe says so (the runtime's craft does
// not check stations).
export function guardCrafting(game) {
  const orig = game.craft.bind(game);
  game.craft = (recipe, times = 1) => {
    if (recipe.station && !game.nearBlock(recipe.station)) { play('deny'); game.hud.showTip?.('Stand next to a <b>Crafting Table</b> for that', 2.5); return; }
    orig(recipe, times);
  };
}

// ------------------------------------------------------------ smelting

export const SMELT = {
  raw_iron: 'iron_ingot', raw_gold: 'gold_ingot', raw_copper: 'copper_ingot', [bi(B.COPPER_ORE)]: 'copper_ingot', raw_meat: 'steak', raw_bird: 'roast_bird', raw_dino: 'dino_meat', raw_fish: 'cooked_fish',
  [bi(B.IRON_ORE)]: 'iron_ingot', [bi(B.GOLD_ORE)]: 'gold_ingot',
  [bi(B.SAND)]: bi(B.GLASS), [bi(B.COBBLE)]: bi(B.STONE), [bi(B.STONE)]: bi(B.POLISHED), [bi(B.MUD)]: bi(B.TERRACOTTA),
  [bi(B.RED_SAND)]: bi(B.GLASS), [bi(B.POLISHED)]: bi(B.SMOOTH_STONE), [bi(B.SANDSTONE)]: bi(B.SMOOTH_SANDSTONE), [bi(B.DARK_STONE)]: bi(B.POLISHED_DARK), raw_salmon: 'cooked_salmon', potato: 'baked_potato',
  ...Object.fromEntries(ALL_LOGS.map((l) => [bi(l), 'charcoal'])),
};
Object.assign(SMELT, BUILD_SMELT);
const FOOD = new Set(['raw_meat', 'raw_bird', 'raw_dino', 'raw_fish', 'raw_salmon']);
const SMELT_T = 120, CAMP_T = 200, BREW_T = 240;
// Brewing: ingredient (top slot) + a water bottle (bottom slot) -> potion.
export const BREW = {
  melon_slice: 'heal_potion', berries: 'regen_potion', bone: 'strength_potion', raw_meat: 'strength_potion',
  coal: 'fire_potion', charcoal: 'fire_potion', carrot: 'night_potion', apple: 'speed_potion',
  raw_bird: 'jump_potion', [bi(B.MUSHROOM)]: 'invis_potion', snowball: 'slow_potion', pufferfish: 'poison_potion',
};
const ovenT = (kind) => (kind === 'campfire' ? CAMP_T : kind === 'brew' ? BREW_T : SMELT_T);
export const FUEL = {
  coal: SMELT_T * 2, charcoal: SMELT_T * 2, [P]: SMELT_T * 1.5, stick: SMELT_T / 2, [bi(B.CRAFTING)]: SMELT_T * 1.5,
  [bi(B.CHEST_SMALL)]: SMELT_T * 1.5, [bi(B.FENCE)]: SMELT_T * 1.5, [bi(B.SAPLING)]: SMELT_T / 2,
  wood_pickaxe: SMELT_T, wood_axe: SMELT_T, wood_shovel: SMELT_T, wood_sword: SMELT_T,
  ...Object.fromEntries(ALL_LOGS.map((l) => [bi(l), SMELT_T * 1.5])), ...Object.fromEntries(PL.map((p) => [p, SMELT_T * 1.5])),
};

const keyXYZ = (key) => key.split(',').map(Number);
// What kind of container sits at key: furnace / campfire / chest (or null).
export function ovenKind(game, key) {
  const [x, y, z] = keyXYZ(key);
  const id = game.world.get(x, y, z);
  return id === B.FURNACE || id === SB.STOVE ? 'furnace' : id === SB.CAMPFIRE ? 'campfire' : id === SB.BREWING ? 'brew' : null;
}
function containerKind(game, key) {
  const k = ovenKind(game, key);
  if (k) return k;
  const [x, y, z] = keyXYZ(key);
  const id = game.world.get(x, y, z);
  return id === B.CHEST_SMALL || id === SB.PRIVATE_CHEST || id === SB.TRADER ? 'chest' : null;
}
const viewersOf = (game, key) => { const v = game.data.ovenViews; if (!v.has(key)) v.set(key, new Set()); return v.get(key); };
const ovenState = (game, key) => (game.data.ovenSt[key] ??= { burn: 0, max: 0, prog: 0 });

function ovenInfo(game, key) {
  const kind = containerKind(game, key);
  if (kind === 'chest') return { kind };
  const st = ovenState(game, key);
  return { kind, prog: st.prog / ovenT(kind), burn: st.max ? st.burn / st.max : 0 };
}

// Right click on a furnace, campfire or chest (local player). The host keeps
// the slots and pushes every change to everyone looking at that container.
export function openContainer(game, x, y, z) {
  const key = game.chestKey(x, y, z);
  if (game.role === 'client') { game.net.send({ t: 'act', kind: 'oven', key }); return; }
  hostOpenContainer(game, game.me, key);
}
export const openOven = openContainer;

function hostOpenContainer(game, a, key) {
  const kind = containerKind(game, key);
  if (!kind) return;
  const slots = game.chestSlots(key);
  if (kind !== 'chest') game.data.ovens.add(key);
  viewersOf(game, key).add(a.id);
  const info = ovenInfo(game, key);
  game.data.viewSig.set(key, sigOf(slots, info));
  if (a === game.me) showContainerUI(game, key, slots, info);
  else game.sendTo(a, { t: 'oven', key, slots, ...info, open: true });
}

const smelts = (kind) => (id) => (kind === 'brew' ? !!BREW[id] : !!SMELT[id] && (kind === 'furnace' || FOOD.has(id)));

function showContainerUI(game, key, slots, info) {
  game.data.viewKey = key;
  const send = (s) => {
    if (game.role === 'client') {
      game.net.send({ t: 'chest', key, slots: s });
      // Echoes of our own older states are ignored for a moment; then ask for
      // the latest so changes by others in that window still arrive.
      game.data.sentAt = performance.now();
      clearTimeout(game.data.peekT);
      game.data.peekT = setTimeout(() => { if (game.data.viewKey === key && !game.disposed) game.net.send({ t: 'act', kind: 'ovenPeek', key }); }, 450);
    }
    else { game.chests.set(key, s); if (info.kind !== 'chest') game.data.ovens.add(key); }
  };
  const onClose = () => {
    game.data.viewKey = null;
    if (game.role === 'client') game.net.send({ t: 'act', kind: 'ovenClose', key });
    else viewersOf(game, key).delete(game.me.id);
  };
  if (info.kind === 'chest') {
    play('click');
    game.input.unlock();
    game.ui = 'inv';
    game.hud.resume.classList.add('hidden');
    const side = { kind: 'chest', title: 'Chest', slots, key, onChange: () => send(side.slots), onClose };
    game.invUI.show(side);
    return;
  }
  const o = { kind: info.kind, slots, info, smelts: smelts(info.kind), fuel: (id) => (info.kind === 'brew' ? id === 'water_bottle' : !!FUEL[id]), onClose, onChange: () => send(game.invUI.side.slots) };
  openFurnaceUI(game, key, o);
}

function refreshContainerUI(game, key, slots, info) {
  const ui = game.invUI;
  if (!ui.open || game.data.viewKey !== key || ui.side?.key !== key) return;
  ui.side.slots = slots;
  ui.side.info = info;
  ui.render();
}

const sigOf = (slots, info) => `${JSON.stringify(slots)}|${Math.round((info.prog ?? 0) * 50)}|${Math.round((info.burn ?? 0) * 30)}`;

function pushContainer(game, key) {
  const slots = game.chests.get(key);
  if (!slots) return;
  const info = ovenInfo(game, key);
  game.data.viewSig.set(key, sigOf(slots, info));
  const vs = viewersOf(game, key);
  for (const id of vs) {
    const a = game.actors.get(id);
    if (!a) { vs.delete(id); continue; }
    if (a === game.me) refreshContainerUI(game, key, slots, info);
    else game.sendTo(a, { t: 'oven', key, slots, ...info });
  }
}

// Host: containers someone is looking at push changes made by anyone.
function watchContainers(game) {
  if (game.tickN % 4 !== 0) return;
  for (const [key, vs] of game.data.ovenViews) {
    if (!vs.size) continue;
    if (!containerKind(game, key)) { vs.clear(); continue; }
    const slots = game.chests.get(key);
    if (slots && sigOf(slots, ovenInfo(game, key)) !== game.data.viewSig.get(key)) pushContainer(game, key);
  }
}

// Host, every tick.
function tickOvens(game) {
  for (const key of game.data.ovens) {
    const kind = ovenKind(game, key);
    if (!kind) { game.data.ovens.delete(key); delete game.data.ovenSt[key]; continue; }
    const slots = game.chests.get(key);
    if (!slots) continue;
    const st = ovenState(game, key);
    let changed = false;
    const inp = slots[0], out = slots[2];
    const res = inp && smelts(kind)(inp.id) ? (kind === 'brew' ? BREW[inp.id] : SMELT[inp.id]) : null;
    const room = !!res && (!out || (out.id === res && out.count < stackSize(res)));
    if (kind === 'brew') {
      // Needs a water bottle; each potion uses one ingredient and one bottle.
      const bottle = slots[1]?.id === 'water_bottle';
      if (room && bottle) {
        if (++st.prog >= BREW_T) {
          st.prog = 0;
          inp.count--; if (inp.count <= 0) slots[0] = null;
          slots[1].count--; if (slots[1].count <= 0) slots[1] = null;
          if (out) out.count++; else slots[2] = { id: res, count: 1 };
          changed = true;
        }
        st.burn = st.max = 1;
      } else { st.burn = 0; if (st.prog > 0) st.prog = Math.max(0, st.prog - 2); }
      if (changed && game.data.ovenViews.get(key)?.size) pushContainer(game, key);
      continue;
    }
    if (kind === 'campfire') { st.burn = st.max = 1; }
    else {
      if (st.burn > 0) st.burn--;
      if (room && st.burn <= 0) {
        const f = slots[1], v = f && FUEL[f.id];
        if (v) { st.burn = st.max = v; f.count--; if (f.count <= 0) slots[1] = null; changed = true; }
      }
    }
    if (room && st.burn > 0) {
      if (++st.prog >= ovenT(kind)) {
        st.prog = 0;
        inp.count--; if (inp.count <= 0) slots[0] = null;
        if (out) out.count++; else slots[2] = { id: res, count: 1 };
        changed = true;
      }
    } else if (st.prog > 0) { st.prog = Math.max(0, st.prog - 2); }
    const lit = kind === 'campfire' || st.burn > 0;
    if (lit && kind !== 'campfire' && (game.tickN + key.length * 7) % 14 === 0) {   // campfires smoke on their own (render/flames.js)
      const [x, y, z] = keyXYZ(key);
      game.fxAll({ k: 'smoke', x: x + 0.5, y: y + (kind === 'campfire' ? 0.6 : 1.05), z: z + 0.5, fire: kind === 'campfire' });
    }
    if (changed && game.data.ovenViews.get(key)?.size) pushContainer(game, key);
  }
  watchContainers(game);
}

// ------------------------------------------------------------ beds

export function bedSpawn(game, a) {
  const s = a.data.spawn;
  if (!s) return null;
  if (s.bed) {
    const [x, y, z] = s.bed;
    if (!isBed(game.world.get(x, y, z))) { a.data.spawn = null; game.tell(a, 'Your bed was missing, so you woke up at the world spawn'); return null; }
  }
  return { x: s.x, y: s.y, z: s.z, yaw: s.yaw ?? 0 };
}

// Host: a player used a bed (either half of a two-block bed works: you
// sleep on, and respawn at, its head).
export function useBed(game, a, x, y, z) {
  const id = game.world.get(x, y, z);
  if (!isBed(id)) return;
  if (BLOCKS[id].pair?.foot) { const h = pairMate(game.world, x, y, z, id); if (h) [x, y, z] = h; }
  const fresh = !a.data.spawn?.bed || a.data.spawn.bed.join() !== [x, y, z].join();
  a.data.spawn = { x: x + 0.5, y: y + 0.6, z: z + 0.5, bed: [x, y, z] };
  if (game.data.noSleep) { game.title(a, '', fresh ? 'Respawn point set · you will wake up here' : 'This is your respawn point', 2.5); return; }
  if (!game.isNight()) { game.title(a, '', fresh ? 'Respawn point set · you can only sleep at night' : 'You can only sleep at night', 2.5); return; }
  for (const m of game.actors.values()) {
    if (m.mob && m.alive && game.isEnemy(m, a) && Math.hypot(m.body.pos.x - x, m.body.pos.y - y, m.body.pos.z - z) < 8) {
      game.title(a, '', 'You may not rest now, there are monsters nearby', 2.5, '#ff8a6a');
      return;
    }
  }
  a.data.sleepAt = game.tickN;
  a.data.bedAt = { x: x + 0.5, y: y + 0.6, z: z + 0.5 };
  game.teleport(a, x + 0.5, y + 0.6, z + 0.5);
  const humans = [...game.actors.values()].filter((h) => h.human && h.alive && !h.spectator);
  const asleep = humans.filter((h) => h.data.sleepAt && game.tickN - h.data.sleepAt < 200 && h.data.bedAt && Math.hypot(h.body.pos.x - h.data.bedAt.x, h.body.pos.z - h.data.bedAt.z) < 1.5);
  if (asleep.length >= humans.length) {
    game.data.skipNightAt = game.tickN + 40;
    game.title(null, 'Zzz', 'Sleeping through the night...', 2, '#9fb8ff');
  } else {
    game.action(null, `<b>${asleep.length}/${humans.length}</b> players are in bed · everyone must sleep to skip the night`, 3);
  }
}

// ------------------------------------------------------------ clock

export const dayLight = (f) => 0.18 + 0.82 * Math.pow(clamp(Math.sin((f - 0.25) * Math.PI * 2) * 0.5 + 0.5, 0, 1), 0.7);
export const isNightAt = (f) => f < 0.22 || f > 0.78;

// Host: advance the clock. cfg: { dayTicks, nightTicks }. Returns
// { dawn, dusk } when those moments passed this tick. Days count at dawn.
export function tickClock(game, cfg) {
  const d = game.data;
  const old = d.tod;
  const night = isNightAt(old);
  let t = old + (night ? 0.44 / cfg.nightTicks : 0.56 / cfg.dayTicks);
  if (t >= 1) t -= 1;
  let dawn = false, dusk = false;
  if (d.skipNightAt && game.tickN >= d.skipNightAt) {
    d.skipNightAt = 0;
    if (isNightAt(old)) {
      t = 0.225;
      dawn = true;
      for (const a of game.actors.values()) { a.data.sleepAt = 0; }
      game.title(null, 'Good morning', `Day ${d.day + 1}`, 2.5, '#ffe9a0');
    }
  }
  if (!dawn && old < 0.22 && t >= 0.22) dawn = true;
  if (old < 0.78 && t >= 0.78) dusk = true;
  if (dawn) d.day++;
  d.tod = t;
  game.setTime(t);
  return { dawn, dusk };
}

export function clockText(tod) {
  const mins = Math.floor((((tod % 1) + 1) % 1) * 24 * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(Math.floor((mins % 60) / 10) * 10).padStart(2, '0')}`;
}
export function phaseName(tod) {
  if (tod >= 0.2 && tod < 0.3) return 'Dawn';
  if (tod >= 0.3 && tod < 0.72) return 'Day';
  if (tod >= 0.72 && tod < 0.8) return 'Dusk';
  return 'Night';
}
// Small sun / moon badge for the HUD (inline SVG, no emoji).
export function skyIcon(tod) {
  if (isNightAt(tod)) return '<svg viewBox="0 0 24 24" width="22" height="22" style="vertical-align:-5px"><path d="M15.5 3a9 9 0 1 0 5.5 15.5A8 8 0 0 1 15.5 3z" fill="#dfe6ff" stroke="#0c0826" stroke-width="2"/></svg>';
  const rays = [...Array(8)].map((_, i) => { const a = (i * Math.PI) / 4; return `<line x1="${12 + Math.cos(a) * 7.5}" y1="${12 + Math.sin(a) * 7.5}" x2="${12 + Math.cos(a) * 10.5}" y2="${12 + Math.sin(a) * 10.5}" stroke="#ffd23f" stroke-width="2.4" stroke-linecap="round"/>`; }).join('');
  return `<svg viewBox="0 0 24 24" width="22" height="22" style="vertical-align:-5px">${rays}<circle cx="12" cy="12" r="5.5" fill="#ffd23f" stroke="#0c0826" stroke-width="2"/></svg>`;
}

// ------------------------------------------------------------ plants

function tickSaplings(game) {
  if (game.tickN % 40 !== 0) return;
  const w = game.world;
  for (const [key, at] of game.data.saplings) {
    if (game.tickN < at) continue;
    game.data.saplings.delete(key);
    const [x, y, z] = keyXYZ(key);
    if (w.get(x, y, z) !== B.SAPLING) continue;
    const soil = w.get(x, y - 1, z);
    if (![B.TURF, B.LOAM, B.SNOW, B.MUD, B.MOSS].includes(soil)) continue;
    let room = true;
    for (let k = 1; k <= 6 && room; k++) if (BLOCKS[w.get(x, y + k, z)].solid) room = false;
    if (!room) { game.data.saplings.set(key, game.tickN + 1200); continue; }
    const list = [];
    const pw = { get: (X, Y, Z) => (X === x && Y === y && Z === z ? 0 : w.get(X, Y, Z)), put: (X, Y, Z, id) => { if (!w.inBounds(X, Y, Z)) return; w.set(X, Y, Z, id); list.push(X, Y, Z, id); } };
    w.set(x, y, z, B.AIR);
    const r = Math.random;
    if (soil === B.SNOW) spruce(pw, x, y, z, r);
    else if (game.mode.id === 'dino') tree(pw, x, y, z, r, { log: B.JUNGLE_LOG, leaf: B.JUNGLE_LEAF, h: 5 + Math.floor(r() * 4) });
    else tree(pw, x, y, z, r, r() < 0.3 ? { log: B.LOG, leaf: B.LEAF } : {});
    list.push(x, y, z, w.get(x, y, z));
    game.fxAll({ k: 'blocks', list });
    game.fxAll({ k: 'burst', x: x + 0.5, y: y + 1, z: z + 0.5, rgb: [120, 220, 90], n: 16, o: { spread: 0.8, speed: 2 } });
  }
}

// ------------------------------------------------------------ drops

// mode.dropOf: ores give raw chunks, gravel flint, leaves apples/saplings.
export function survivalDrop(game, id) {
  switch (id) {
    case B.IRON_ORE: return 'raw_iron';
    case B.GOLD_ORE: return 'raw_gold';
    case B.GRAVEL: return Math.random() < 0.15 ? 'flint' : bi(B.GRAVEL);
    case B.COBWEB: return 'silk';
    case B.SNOW: return bi(B.LOAM);
    case B.FERN: return Math.random() < 0.5 ? bi(B.FERN) : null;
    case B.TALL_GRASS: return Math.random() < 0.08 ? 'stick' : null;
    default:
      if (LEAVES.has(id)) { const k = Math.random(); return k < 0.05 ? 'apple' : k < 0.11 ? bi(B.SAPLING) : null; }
      return null;   // the block's own drop
  }
}

// ------------------------------------------------------------ bows

// mode.onUse for bows: players start drawing (loosed on release), bots shoot.
// Right-click water with a glass bottle: fill it.
export function fillBottle(game, a, it) {
  if (it?.id !== 'glass_bottle') return false;
  const e = game.eye(), d = game.lookDir();
  const hit = game.world.raycast(e.x, e.y, e.z, d.x, d.y, d.z, 4.5);
  if (!hit || hit.id !== B.WATER) return false;
  a.inv.removeAt(a.inv.selected, 1);
  const left = a.inv.add('water_bottle', 1);
  if (left > 0) game.dropItem?.(a, 'water_bottle', 1);
  play('splash');
  return true;
}

export function useBow(game, a) {
  if (a.isBot) {
    if ((a.data.bowCd ?? 0) > game.tickN || !a.inv.remove('arrow', 1)) return true;
    a.data.bowCd = game.tickN + 22;
    shootArrow(game, a, { speed: 2.3, dmg: 5, spread: 0.02 });
    return true;
  }
  if (a !== game.me) return false;
  if (a.inv.count('arrow') <= 0) { game.hud.showTip?.('You need <b>arrows</b> (stick + flint at a table)', 2.5); play('deny'); return true; }
  a.data.drawStart = game.tickN;
  a.data.draw = { t: game.tickN, item: a.inv.heldId(), slot: a.inv.selected };   // drives the hand's draw pose (camera.js)
  return true;
}

function bowTick(game) {
  const me = game.me, st = me?.data;
  if (st?.drawStart == null) return;
  const it = getItem(me.inv.heldId());
  const power = Math.min(1, (game.tickN - st.drawStart) / 20);
  if (game.input?.mouse.right && it?.kind === 'bow' && me.alive && !game.ui) {
    const n = Math.round(power * 10);
    game.hud.showAction(`<span style="letter-spacing:-1px">${'<b style="color:#ffd23f">|</b>'.repeat(n)}${'<b style="color:#555">|</b>'.repeat(10 - n)}</span> ${power >= 1 ? 'FULL DRAW' : 'drawing'}`, 0.3);
    return;
  }
  st.drawStart = null;
  st.draw = null;
  if (it?.kind !== 'bow' || power < 0.15 || !me.alive) return;
  if (!me.inv.remove('arrow', 1)) return;
  const o = { yaw: me.yaw, pitch: me.pitch, speed: 0.9 + power * 1.8, dmg: 1.5 + power * 5 * (1 + (it.power ?? 0) * 0.25), spread: 0.004 + (1 - power) * 0.03 };
  if (game.role === 'client') game.net.send({ t: 'act', kind: 'bow', ...o });
  else shootArrow(game, me, o);
}

// ------------------------------------------------------------ ambience (every machine)

// Real warm lights on the nearest torches/lamps/campfires, and caves that get
// dark the way they should (the sky light only reaches the surface).
function installAmbience(game) {
  const S = { lights: [], spots: [], scanT: 0, caveK: 1, under: false, group: new THREE.Group() };
  game.scene.add(S.group);
  for (let i = 0; i < 6; i++) {
    const l = new THREE.PointLight(0xffa850, 0, 13, 1.6);
    l.position.set(0, -500, 0);
    S.group.add(l);
    S.lights.push(l);
  }
  game.survAmb = S;
  game.frameHooks.push((dt) => ambienceFrame(game, S, dt));
}

function ambienceFrame(game, S, dt) {
  const w = game.world, cam = game.renderer.camera.position;
  if (!w || !game.me) return;
  if ((S.scanT -= dt) <= 0) {
    S.scanT = 0.45;
    const H = game.map?.terrain?.height?.(cam.x, cam.z) ?? 0;
    S.under = cam.y < H - 2 && !skyExposed(w, cam.x, cam.y - 1.6, cam.z);
    const X = Math.floor(cam.x), Y = Math.floor(cam.y), Z = Math.floor(cam.z), spots = [];
    for (let dy = -8; dy <= 8; dy++) for (let dz = -18; dz <= 18; dz++) for (let dx = -18; dx <= 18; dx++) {
      const id = w.get(X + dx, Y + dy, Z + dz);
      if (id && LIGHT_BLOCKS.has(id) && id !== B.LAVA) spots.push({ x: X + dx, y: Y + dy, z: Z + dz, d: dx * dx + dy * dy * 2 + dz * dz, big: id === B.LAMP || id === B.LANTERN || id === SB.CAMPFIRE });
    }
    spots.sort((a, b) => a.d - b.d);
    S.spots = spots.slice(0, S.lights.length);
  }
  S.caveK += ((S.under ? 0.28 : 1) - S.caveK) * Math.min(1, dt * 1.2);
  const light = dayLight(game.timeOfDay ?? 0.5) * S.caveK;
  const r = game.renderer;
  r.setDaylight(light);
  // The renderer keeps a bright sky-light floor; nights and caves need it lower
  // so torches matter (reset by setDaylight(1) when the game ends).
  const dim = 0.3 + 0.7 * clamp((light - 0.05) / 0.55, 0, 1);
  r.hemi.intensity *= dim;
  const dark = clamp((1 - light) / 0.85, 0, 1);
  const t = performance.now() / 1000;
  for (let i = 0; i < S.lights.length; i++) {
    const L = S.lights[i], sp = S.spots[i];
    if (!sp || dark < 0.08) { L.intensity = 0; continue; }
    L.position.set(sp.x + 0.5, sp.y + 0.7, sp.z + 0.5);
    const flick = 0.92 + Math.sin(t * 9 + i * 2.3) * 0.04 + Math.sin(t * 23 + i) * 0.03;
    L.distance = sp.big ? 18 : 13;
    L.intensity = (sp.big ? 34 : 22) * dark * flick;
  }
}

// ------------------------------------------------------------ install / per tick

// Call from generate(): state, hooks and visuals on every machine.
// opts.recipes: extra grid recipes for this mode.
export function installSurvival(game, opts = {}) {
  game.data = {
    ...(game.data ?? {}), ovens: new Set(), ovenSt: {}, ovenViews: new Map(), viewSig: new Map(), saplings: new Map(), players: {}, tod: 0.3, day: 1, viewKey: null,
    recipes: [...BASE_RECIPES, ...(opts.recipes ?? [])],
  };
  guardCrafting(game);
  installAmbience(game);
  game.tickHooks.push(() => bowTick(game));
  // E opens your inventory with the 2x2 crafting grid.
  const baseOpen = game.openInventory.bind(game);
  // /gamemode creative: the all-blocks panel instead of the crafting grid.
  game.openInventory = () => { if (game.state === 'ended') return; if (game.me?.data?.creative && game.creativePalette) baseOpen(); else openGrid(game, 2); };
  game.frameHooks.push(() => stationWatch(game));
  game.frameHooks.push(() => { try { privateGridFrame(game); } catch (e) { /* visual only */ } });
}

export function disposeSurvival(game) {
  const S = game.survAmb;
  if (S) { game.scene.remove(S.group); S.lights.forEach((l) => l.dispose?.()); game.survAmb = null; }
}

// Host per tick.
export function tickSurvival(game) {
  tickOvens(game);
  tickSaplings(game);
  // Mummy slowness wears off.
  if (game.tickN % 10 === 0) for (const a of game.actors.values()) {
    if (a.data.slowUntil && game.tickN >= a.data.slowUntil) { a.data.slowUntil = 0; a.speedMul = 1; game.syncMe(a); }
  }
}

// mode.onPlace (host and the placing client).
export function survivalPlace(game, a, x, y, z, id) {
  fixFacing(game, a, x, y, z, id);
  if (game.role === 'client') return;
  if (id === B.SAPLING) game.data.saplings.set(`${x},${y},${z}`, game.tickN + 1800 + Math.floor(Math.random() * 3000));
}

// Stairs climb away from you, chairs face you, ladders hang on the wall you
// look at (placing machine and host).
function fixFacing(game, a, x, y, z, id) {
  const b = BLOCKS[id];
  if (!b) return;
  let v = id;
  if (b.facing >= 0) v = placeVariant(id, a.yaw);
  else if (id === B.LADDER) {
    const lx = -Math.sin(a.yaw), lz = -Math.cos(a.yaw);
    v = B.LADDER + (Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 1 : 0) : (lz > 0 ? 3 : 2));
  }
  if (v === id || game.world.get(x, y, z) !== id) return;
  game.world.set(x, y, z, v, true);
  if (game.role === 'host') game.net?.broadcast({ t: 'blk', x, y, z, id: v, placed: true });
}

// mode.onBreak (host): containers spill, torches on top fall.
export function survivalBreak(game, a, x, y, z, id) {
  const key = `${x},${y},${z}`;
  if (id === B.CHEST_SMALL || id === B.FURNACE || id === SB.CAMPFIRE || id === B.CHEST) spill(game, key, x, y, z);
  if (game.world.get(x, y + 1, z) === SB.TORCH && game.breakBlock(a, x, y + 1, z, true, { remote: true })) game.spawnDrop(bi(SB.TORCH), 1, x + 0.5, y + 1.2, z + 0.5, { scatter: true });
}

export function spill(game, key, x, y, z) {
  const slots = game.chests.get(key);
  if (slots) for (const s of slots) if (s) game.spawnDrop(s.id, s.count, x + 0.5, y + 0.6, z + 0.5, { scatter: true });
  game.chests.delete(key);
  game.data.ovens.delete(key);
  delete game.data.ovenSt[key];
}

// mode.onInteract (local machine): tables, furnaces, campfires, chests, beds.
// Prompt text for the "[E] ..." hint (runtime.updateInteractHint).
export function survivalHint(game, me, t) {
  if (t.id === SB.LOOM) return 'use loom';
  if (t.id === SB.CAMPFIRE) return 'cook on campfire';
  if (t.id === SB.STOVE) return 'cook on stove';
  if (t.id === SB.BREWING) return 'brew potions';
  if (t.id === SB.PRIVATE_CHEST) return 'open private chest';
  if (t.id === SB.CLAIM) return 'private block settings';
  if (t.id === SB.TRADER) return game.data.traders?.[`${t.x},${t.y},${t.z}`] === me.name ? 'stock your machine' : 'trade';
  if (isBed(t.id)) return 'sleep';
  return null;
}

// ------------------------------------------------------------ private blocks
// A Private Block protects the 5x5 chunks around its own chunk (80x80 blocks,
// any height): only its owner and invited players can build, break or open
// containers there. Open it to invite / remove players.
export const CLAIM_CHUNKS = 2;   // chunks each side of the block's chunk
const chunkOf = (v) => Math.floor(v / 16);
const inClaim = (c, x, z) => Math.abs(chunkOf(x) - chunkOf(c.x)) <= CLAIM_CHUNKS && Math.abs(chunkOf(z) - chunkOf(c.z)) <= CLAIM_CHUNKS;
export function claimAt(game, x, z) { return (game.data.claims ?? []).find((c) => inClaim(c, x, z)) ?? null; }
export function claimOwnerAt(game, x, z) { return claimAt(game, x, z)?.owner ?? null; }
export function claimBlocks(game, a, x, z) {
  if (!a?.human) return false;
  const c = claimAt(game, x, z);
  if (!c || c.owner === a.name || c.trust?.includes(a.name)) return false;
  if (a === game.me || a.peer) game.action?.(a, `This land is <b>${c.owner}</b>'s Private Block area`, 1.5);
  return true;
}
export function onClaimPlaced(game, a, x, y, z) {
  const d = game.data; d.claims ??= [];
  const other = claimAt(game, x, z);
  if (other && other.owner !== a.name) return;
  d.claims.push({ x, y, z, owner: a.name, trust: [] });
  game.action?.(a, 'Private Block placed: 80x80 blocks are yours. Open it to invite friends', 3);
}
// The owner opens the block: invite / remove players.
export function showPrivateMenu(game, x, y, z) {
  const c = (game.data.claims ?? []).find((k) => k.x === x && k.y === y && k.z === z);
  if (!c) return false;
  const me = game.me;
  let el = document.getElementById('trade-pop');
  if (!el) { el = document.createElement('div'); el.id = 'trade-pop'; document.body.appendChild(el); }
  const draw = () => {
    const here = [...game.actors.values()].filter((o) => o.human && o.name !== c.owner).map((o) => o.name);
    const names = [...new Set([...here, ...(c.trust ?? [])])];
    const mine = c.owner === me.name;
    el.innerHTML = `<div class="tp-card"><div class="tp-title">Private Block</div>
      <div class="tp-row"><span>Owner</span><b>${c.owner}</b></div>
      <div class="tp-row"><span>Protected area</span><b>80 x 80 blocks</b></div>
      <div class="pb-list">${names.length ? names.map((n) => `<div class="tp-row"><span>${n}</span>${mine ? `<button class="btn ${c.trust?.includes(n) ? 'btn-red' : 'btn-green'} pb-btn" data-pb="${n}">${c.trust?.includes(n) ? 'REMOVE' : 'INVITE'}</button>` : `<b>${c.trust?.includes(n) ? 'can build' : ''}</b>`}</div>`).join('') : '<p>No other players here right now. Type a name to invite someone.</p>'}</div>
      ${mine ? '<div class="pb-add"><input class="input pb-name" maxlength="16" placeholder="Player name"><button class="btn btn-blue" data-pbadd>INVITE</button></div>' : ''}
      <div class="tp-btns"><button class="btn btn-wood" data-tclose>Close</button></div></div>`;
  };
  draw();
  el.classList.add('on');
  game.input.unlock(); game.ui = 'trade';
  const close = () => { el.classList.remove('on'); game.ui = null; game.input.lock(); };
  const setTrust = (n, on) => {
    if (game.role === 'client') game.net.send({ t: 'act', kind: 'pbtrust', x, y, z, name: n, on });
    c.trust = (c.trust ?? []).filter((t) => t !== n); if (on) c.trust.push(n);
    draw();
  };
  el.onclick = (e) => {
    if (e.target.closest('[data-tclose]')) return close();
    const b = e.target.closest('[data-pb]');
    if (b) return setTrust(b.dataset.pb, !c.trust?.includes(b.dataset.pb));
    if (e.target.closest('[data-pbadd]')) { const n = el.querySelector('.pb-name')?.value.trim(); if (n) setTrust(n, true); }
  };
  el.onkeydown = (e) => e.stopPropagation();
  return true;
}
// Chunk grid of the private area: shown while holding a Private Block or
// looking at one (grid lines on the ground, gold border).
let gridMesh = null, gridKey = '';
export function privateGridFrame(game) {
  const held = game.me?.inv?.heldId() === `block:${SB.CLAIM}`;
  const t = game.target;
  let c = null;
  if (t && game.world.get(t.x, t.y, t.z) === SB.CLAIM) c = (game.data.claims ?? []).find((k) => k.x === t.x && k.y === t.y && k.z === t.z);
  if (!c && held) c = { x: Math.floor(game.me.body.pos.x), z: Math.floor(game.me.body.pos.z), y: Math.floor(game.me.body.pos.y), preview: true };
  const key = c ? `${chunkOf(c.x)},${chunkOf(c.z)},${Math.floor(game.me.body.pos.y)},${c.preview ? 1 : 0}` : '';
  if (key === gridKey) return;
  gridKey = key;
  if (gridMesh) { gridMesh.parent?.remove(gridMesh); gridMesh.geometry.dispose(); gridMesh = null; }
  if (!c) return;
  const x0 = (chunkOf(c.x) - CLAIM_CHUNKS) * 16, z0 = (chunkOf(c.z) - CLAIM_CHUNKS) * 16, N = CLAIM_CHUNKS * 2 + 1, y = Math.floor(game.me.body.pos.y) + 0.05;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    pts.push(x0 + i * 16, y, z0, x0 + i * 16, y, z0 + N * 16);
    pts.push(x0, y, z0 + i * 16, x0 + N * 16, y, z0 + i * 16);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  gridMesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: c.preview ? 0x7cf7ff : 0xffd23f, transparent: true, opacity: 0.8, depthTest: false }));
  gridMesh.renderOrder = 10;
  game.renderer.scene.add(gridMesh);
}

export function privateChestPlaced(game, a, x, y, z) { (game.data.privChests ??= {})[`${x},${y},${z}`] = a.name; }
export function privateChestBlocks(game, a, x, y, z) {
  const owner = game.data.privChests?.[`${x},${y},${z}`];
  if (!owner || !a?.human || owner === a.name) return false;
  game.action?.(a, `<b>${owner}</b>'s private chest`, 1.5);
  return true;
}
// ------------------------------------------------------------ trading machine
// Storage (27 slots): slot 0 = the PRICE (what a buyer pays, item + count),
// slot 1 = the GOODS per trade (item + count), slots 2-26 = stock and takings.
const tkey = (x, y, z) => `${x},${y},${z}`;
const countIn = (slots, id) => slots.slice(2).reduce((n, s) => n + (s?.id === id ? s.count : 0), 0);
function takeFrom(slots, id, n) { for (let i = 2; i < slots.length && n > 0; i++) { const s = slots[i]; if (s?.id !== id) continue; const k = Math.min(n, s.count); s.count -= k; n -= k; if (s.count <= 0) slots[i] = null; } }
function putIn(slots, id, n) {
  const max = stackSize(id);
  for (let i = 2; i < slots.length && n > 0; i++) { const s = slots[i]; if (s?.id === id && s.count < max) { const k = Math.min(n, max - s.count); s.count += k; n -= k; } }
  for (let i = 2; i < slots.length && n > 0; i++) if (!slots[i]) { const k = Math.min(n, max); slots[i] = { id, count: k }; n -= k; }
  return n;
}
export function traderOffer(game, x, y, z) {
  const slots = game.chests.get(tkey(x, y, z)) ?? game.chestSlots?.(tkey(x, y, z));
  const price = slots?.[0], goods = slots?.[1];
  if (!price || !goods) return null;
  return { price, goods, stock: Math.floor(countIn(slots, goods.id) / goods.count), owner: game.data.traders?.[tkey(x, y, z)] };
}
// Host: one trade for actor a. Returns a message for the buyer.
export function traderBuy(game, a, x, y, z) {
  const key = tkey(x, y, z), slots = game.chestSlots(key);
  const price = slots[0], goods = slots[1];
  if (!price || !goods) return 'This machine has no offer set yet';
  if (countIn(slots, goods.id) < goods.count) return 'Sold out';
  if (a.inv.count(price.id) < price.count) return `You need ${price.count} ${getItem(price.id)?.name ?? price.id}`;
  if (putIn(slots.map((s) => (s ? { ...s } : null)), price.id, price.count) > 0) return 'The machine is full';
  a.inv.remove(price.id, price.count);
  putIn(slots, price.id, price.count);
  takeFrom(slots, goods.id, goods.count);
  const left = a.inv.add(goods.id, goods.count);
  if (left > 0) game.spawnDrop?.(goods.id, left, a.body.pos.x, a.body.pos.y + 1, a.body.pos.z);
  game.chests.set(key, slots);
  game.syncMe?.(a);
  return `Bought ${goods.count} ${getItem(goods.id)?.name ?? goods.id}`;
}
export function traderPlaced(game, a, x, y, z) { (game.data.traders ??= {})[tkey(x, y, z)] = a.name; game.action?.(a, 'Open it to stock it: slot 1 = price, slot 2 = what one trade gives, the rest = stock', 4); }
function showTradeMenu(game, x, y, z) {
  const o = traderOffer(game, x, y, z);
  let el = document.getElementById('trade-pop');
  if (!el) { el = document.createElement('div'); el.id = 'trade-pop'; document.body.appendChild(el); }
  const name = (s) => `${s.count}x ${getItem(s.id)?.name ?? s.id}`;
  el.innerHTML = o ? `<div class="tp-card"><div class="tp-title">${o.owner ?? 'Someone'}'s Trading Machine</div>
      <div class="tp-row"><span>You pay</span><b>${name(o.price)}</b></div><div class="tp-row"><span>You get</span><b>${name(o.goods)}</b></div>
      <div class="tp-row"><span>In stock</span><b>${o.stock} trade${o.stock === 1 ? '' : 's'}</b></div>
      <div class="tp-btns"><button class="btn btn-green" data-tbuy>BUY</button><button class="btn btn-wood" data-tclose>Close</button></div><div class="tp-msg"></div></div>`
    : `<div class="tp-card"><div class="tp-title">Trading Machine</div><p>No offer set yet.</p><div class="tp-btns"><button class="btn btn-wood" data-tclose>Close</button></div></div>`;
  el.classList.add('on');
  game.input.unlock(); game.ui = 'trade';
  const close = () => { el.classList.remove('on'); game.ui = null; game.input.lock(); };
  el.onclick = (e) => {
    if (e.target.closest('[data-tclose]')) return close();
    if (e.target.closest('[data-tbuy]')) {
      if (game.role === 'client') { game.net.send({ t: 'act', kind: 'trade', x, y, z }); setTimeout(() => showTradeMenu(game, x, y, z), 300); return; }
      const msg = traderBuy(game, game.me, x, y, z);
      showTradeMenu(game, x, y, z);
      const m = document.querySelector('#trade-pop .tp-msg'); if (m) m.textContent = msg;
    }
  };
}

export function onClaimBroken(game, x, y, z) {
  const d = game.data;
  d.claims = (d.claims ?? []).filter((c) => !(c.x === x && c.y === y && c.z === z));
}

export function survivalInteract(game, me, t) {
  if ((BLOCKS[t.id]?.chest || t.id === B.FURNACE || t.id === SB.STOVE || t.id === SB.BREWING) && claimBlocks(game, me, t.x, t.z)) return true;
  if (t.id === SB.CLAIM) { showPrivateMenu(game, t.x, t.y, t.z); return true; }
  if (t.id === SB.TRADER) {
    const owner = game.data.traders?.[`${t.x},${t.y},${t.z}`];
    if (!owner || owner === me.name) { if (!owner) traderPlaced(game, me, t.x, t.y, t.z); openContainer(game, t.x, t.y, t.z); }
    else showTradeMenu(game, t.x, t.y, t.z);
    return true;
  }
  if (t.id === SB.PRIVATE_CHEST) {
    const owner = game.data.privChests?.[`${t.x},${t.y},${t.z}`];
    if (owner && owner !== me.name) { game.action?.(me, `<b>${owner}</b>'s private chest`, 1.5); return true; }
    openContainer(game, t.x, t.y, t.z);
    return true;
  }
  if (me.input.sneak && getItem(me.inv.heldId())?.kind === 'block') return false;
  if (t.id === B.CRAFTING) { openGrid(game, 3, [t.x, t.y, t.z]); return true; }
  if (t.id === SB.LOOM) { openLoom(game, [t.x, t.y, t.z]); return true; }
  if (t.id === B.FURNACE || t.id === SB.STOVE || t.id === SB.CAMPFIRE || t.id === SB.BREWING || t.id === B.CHEST_SMALL) { openContainer(game, t.x, t.y, t.z); return true; }
  if (isBed(t.id)) {
    if (game.role === 'client') game.net.send({ t: 'act', kind: 'sleep', x: t.x, y: t.y, z: t.z });
    else useBed(game, me, t.x, t.y, t.z);
    return true;
  }
  return false;
}

// mode.onAction (host). Returns true when handled.
export function survivalAction(game, a, m) {
  switch (m.kind) {
    case 'oven': if (typeof m.key === 'string') hostOpenContainer(game, a, m.key); return true;
    case 'ovenClose': viewersOf(game, m.key).delete(a.id); return true;
    case 'pbtrust': { const k = (game.data.claims ?? []).find((q) => q.x === (m.x | 0) && q.y === (m.y | 0) && q.z === (m.z | 0)); if (k && k.owner === a.name && typeof m.name === 'string') { k.trust = (k.trust ?? []).filter((n) => n !== m.name); if (m.on) k.trust.push(m.name.slice(0, 16)); } return true; }
    case 'trade': { const msg = traderBuy(game, a, m.x | 0, m.y | 0, m.z | 0); game.tell?.(a, msg); return true; }
    case 'ovenPeek': {
      const slots = game.chests.get(m.key);
      if (slots && viewersOf(game, m.key).has(a.id)) game.sendTo(a, { t: 'oven', key: m.key, slots, ...ovenInfo(game, m.key) });
      return true;
    }
    case 'sleep': useBed(game, a, m.x | 0, m.y | 0, m.z | 0); return true;
    case 'bow': {
      if (getItem(a.netHeld)?.kind !== 'bow') return true;
      shootArrow(game, a, { yaw: +m.yaw || 0, pitch: +m.pitch || 0, speed: clamp(+m.speed || 1, 0.5, 2.8), dmg: clamp(+m.dmg || 1, 1, 9), spread: clamp(+m.spread || 0, 0, 0.1) });
      return true;
    }
    default: return false;
  }
}

// mode.onClientMessage. Returns true when handled.
export function survivalClientMessage(game, m) {
  if (m.t !== 'oven') return false;
  game.data ??= {};   // a client whose mode never set data up still gets the screen
  const info = { kind: m.kind, prog: m.prog, burn: m.burn };
  if (!m.open && performance.now() - (game.data.sentAt ?? 0) < 400) return true;
  if (m.open) showContainerUI(game, m.key, m.slots, info);
  else refreshContainerUI(game, m.key, m.slots, info);
  return true;
}

// fx kinds of the survival systems. Returns true when handled.
export function survivalFx(game, fx) {
  switch (fx.k) {
    case 'smoke':
      if (!game.near(fx, 40)) return true;
      game.particles?.burst(fx.x, fx.y, fx.z, [90, 90, 96], 2, { spread: 0.15, speed: 0.6, gravity: -2.2, size: 0.12, life: [0.8, 1.6] });
      if (fx.fire) game.particles?.burst(fx.x, fx.y, fx.z, [255, 170, 60], 3, { spread: 0.18, speed: 0.8, gravity: -3, size: 0.09, glow: true, life: [0.3, 0.6] });
      return true;
    case 'blocks':
      if (game.role === 'client') for (let i = 0; i < fx.list.length; i += 4) game.world.set(fx.list[i], fx.list[i + 1], fx.list[i + 2], fx.list[i + 3], true);
      return true;
    default: return false;
  }
}

// mode.onHit hook: mummies slow you down for 3 s.
export function survivalHit(game, attacker, target, dmg) {
  if (attacker.mob && attacker.def?.slows && !target.mob) {
    target.data.slowUntil = game.tickN + 60;
    target.speedMul = 0.6;
    game.syncMe(target);
  }
  return dmg;
}

// ------------------------------------------------------------ saving players

// Items sitting in your crafting grid / loom or on the cursor while the game
// saves still belong to you.
function heldElsewhere(game, a) {
  const ui = game.invUI;
  if (!ui?.open || game.me !== a) return [];
  const out = ui.cursor ? [ui.cursor] : [];
  if (ui.side?.station === 'grid' || ui.side?.station === 'loom') out.push(...ui.side.slots.filter(Boolean));
  return out;
}

export function snapshotPlayer(a, game = null) {
  const c = (s) => (s ? { ...s } : null);
  const slots = a.inv.slots.map(c);
  for (const st of game ? heldElsewhere(game, a) : []) {
    let left = st.count;
    for (let i = 0; i < slots.length && left; i++) if (slots[i]?.id === st.id && !slots[i].tint && slots[i].count < stackSize(st.id)) { const n = Math.min(left, stackSize(st.id) - slots[i].count); slots[i].count += n; left -= n; }
    for (let i = 0; i < slots.length && left; i++) if (!slots[i]) { slots[i] = { ...st, count: left }; left = 0; }
  }
  return {
    slots, armor: a.inv.armor.map(c),
    x: +a.body.pos.x.toFixed(2), y: +a.body.pos.y.toFixed(2), z: +a.body.pos.z.toFixed(2), yaw: a.yaw,
    hp: a.alive ? a.hp : a.maxHp, food: a.food, spawn: a.data.spawn ?? null,
    kills: a.data.mobKills ?? 0, deaths: a.deaths,
  };
}

export function restorePlayer(game, a, r) {
  if (!r) return false;
  game.setInventory(a, r.slots ?? [], r.armor ?? [null, null, null, null]);
  a.data.spawn = r.spawn ?? null;
  a.data.mobKills = r.kills ?? 0;
  a.deaths = r.deaths ?? 0;
  a.hp = clamp(r.hp ?? a.maxHp, 1, a.maxHp);
  a.food = clamp(r.food ?? 20, 0, 20);
  if (Number.isFinite(r.x)) game.teleport(a, r.x, r.y + 0.05, r.z, r.yaw ?? 0);
  if (a !== game.me) game.sendTo(a, { t: 'me', hp: a.hp, max: a.maxHp, food: a.food });
  return true;
}
