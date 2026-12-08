// BED WARS: teams start on their own floating islands, each with a bed, a
// forge (Silver and Gold) and two traders (Item Shop, Team Upgrades). Crystal
// islands make Diamonds (team upgrades), the middle makes Emeralds (the best
// gear). While your bed stands you respawn after 5 seconds; once it is broken
// your next death is final. Last team standing wins.
//
// Runs on the shared runtime: the host simulates generators, purchases,
// projectiles (arrows, fireballs, blink orbs, TNT), builders (instant bridge,
// pop-up tower), traps and bots; every machine draws beds, traders and
// generators from the map (generate() runs everywhere) plus fx events.
import * as THREE from 'three';
import { ICON } from '../ui/icons.js';
import { B, BLOCKS } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';
import { breakTicks } from '../engine/game/rules.js';
import { findPath } from '../game/nav.js';
import { esc } from '../game/hud.js';
import { TPS, TEAMS } from '../game/runtime.js';
import { createAvatar } from '../cosmetics/avatar.js';
import { glowSprite, lambert, makeLabel, pixelTexture, box, blockMaterial, faceIcon } from '../engine/render/models.js';
import { blockGeometry } from '../engine/world/mesher.js';
import { buildBedwarsMap, TOP, BW_MAPS, BW_MAPS_4, BW_MAPS_8 } from './maps/bedwars.js';
import { packData, unpackData } from '../game/migrate.js';   // host migration

const MIN = 60 * TPS;
const RESPAWN = 5 * TPS;
const TRADE_RANGE = 6;
const ARROW_SPEED = 2.6, ARROW_G = 0.05, ARROW_DRAG = 0.99;
const BOW_CD = 14;
const BOT_BOW_WOBBLE = { easy: 0.09, normal: 0.055, hard: 0.035, insane: 0.022 };
const BRIDGE_SPEED = { easy: 0.45, normal: 0.6, hard: 0.72, insane: 0.8 };

// Generators (the original Bed Wars numbers): seconds per item and how many may pile up.
const GEN = {
  silver: { every: 2.0, cap: 48 },
  coin: { every: 6.0, cap: 120, amount: 10 },       // coins drop 10 at a time
  gold: { tiers: [12, 9, 6], cap: 8 },
  diamond: { tiers: [65, 50, 35], cap: 2 },
  baseGold: { every: 10, cap: 8, item: 'gold' },     // Gold Generator upgrade
  baseDiamond: { every: 10, cap: 4, item: 'diamond' }, // Diamond Generator upgrade
};
const FORGE_MULT = [1, 1.5, 2, 2.5, 3];

const TIMELINE = [
  { at: 6 * MIN, name: 'Gold II', run: (g) => setTier(g, 'gold', 2) },
  { at: 12 * MIN, name: 'Diamond II', run: (g) => setTier(g, 'diamond', 2) },
  { at: 18 * MIN, name: 'Gold III', run: (g) => setTier(g, 'gold', 3) },
  { at: 24 * MIN, name: 'Diamond III', run: (g) => setTier(g, 'diamond', 3) },
  { at: 30 * MIN, name: 'Beds Crumble', run: (g) => destroyAllBeds(g) },
  { at: 40 * MIN, name: 'Game Over', run: (g) => endByTime(g) },
];

const CUR = {
  silver: { name: 'Silver', color: '#e3e9f3', rar: 'common' },
  coin: { name: 'Coins', color: '#ffd23f', rar: 'rare' },
  gold: { name: 'Gold', color: '#ffb02e', rar: 'rare' },
  diamond: { name: 'Diamond', color: '#5ff0ff', rar: 'legendary' },
};
const CURRENCIES = ['silver', 'coin', 'gold', 'diamond'];
const ARMOR_TIERS = ['leather', 'chain', 'iron', 'diamond'];
const PICKS = ['wood_pickaxe', 'iron_pickaxe', 'gold_pickaxe', 'diamond_pickaxe'];
const AXES = ['wood_axe', 'stone_axe', 'iron_axe', 'diamond_axe'];
const PICK_COST = [['silver', 10], ['silver', 10], ['gold', 2], ['gold', 4]];
const AXE_COST = [['silver', 10], ['silver', 10], ['gold', 2], ['gold', 4]];
const SWORD_TIER = { wood_sword: 0, stone_sword: 1, iron_sword: 2, diamond_sword: 3 };

// give: { block, n } | { item, n } | { armor: tier } | { tool } | { shears }
// The original Bed Wars shop: same items and prices.
const OFFERS = {
  fluff: { name: 'Fluff', give: { block: 'fluff', n: 16 }, cost: ['silver', 4], desc: 'Cheap, fast to place and break. Great for bridging.' },
  clay: { name: 'Clay Tile', give: { block: 'clay', n: 16 }, cost: ['silver', 12], desc: 'Sturdier blocks. Needs a pickaxe to break quickly.' },
  prism: { name: 'Prism Glass', give: { block: B.PRISM, n: 4 }, cost: ['gold', 2], desc: 'Blast-proof glass. Explosions can\u2019t break it.' },
  moon: { name: 'Moonstone', give: { block: B.MOON, n: 8 }, cost: ['gold', 3], desc: 'Strong stone that stops fireballs.' },
  ladder: { name: 'Ladder', give: { block: B.LADDER, n: 8 }, cost: ['silver', 4], desc: 'Climb walls. Place it on the side of a block.' },
  timber: { name: 'Timber', give: { block: B.TIMBER, n: 16 }, cost: ['gold', 3], desc: 'Good bed defence. Breaks fast with an axe.' },
  voidstone: { name: 'Voidstone', give: { block: B.VOID, n: 4 }, cost: ['diamond', 4], desc: 'Nearly unbreakable. Needs a diamond pickaxe.' },
  stone_sword: { give: { item: 'stone_sword' }, cost: ['silver', 10], desc: 'Replaces your wooden sword.' },
  iron_sword: { give: { item: 'iron_sword' }, cost: ['gold', 3], desc: 'Replaces your current sword.' },
  diamond_sword: { give: { item: 'diamond_sword' }, cost: ['diamond', 4], desc: 'The strongest sword.' },
  kb_stick: { give: { item: 'kb_stick' }, cost: ['gold', 3], desc: 'Knockback II. Send them flying off the edge!' },
  arrows: { name: 'Arrows x8', give: { item: 'arrow', n: 8 }, cost: ['silver', 4], desc: 'Ammo for your bow.' },
  bow: { give: { item: 'bow' }, cost: ['gold', 4], desc: 'Hold right click to draw, let go to shoot.' },
  bow_power: { name: 'Power Bow', give: { item: 'bow_power' }, cost: ['gold', 8], desc: 'Power I: arrows hit 50% harder.' },
  bow_punch: { name: 'Punch Bow', give: { item: 'bow_punch' }, cost: ['diamond', 3], desc: 'Power I and Punch I: hard hits that knock back.' },
  fireball: { give: { item: 'fireball' }, cost: ['silver', 40], desc: 'Explodes on impact: breaks blocks and launches players.' },
  tnt: { name: 'TNT', give: { block: B.TNT, n: 1 }, cost: ['gold', 4], desc: 'Lights itself when placed. Blows up most blocks.' },
  blink: { give: { item: 'ender_pearl' }, cost: ['diamond', 4], desc: 'Teleports you where it lands.' },
  bridge_egg: { give: { item: 'bridge_egg' }, cost: ['diamond', 2], desc: 'Place it at an edge: a 24-block Fluff bridge with railings builds itself.' },
  popup_tower: { give: { item: 'popup_tower' }, cost: ['silver', 24], desc: 'Place it on the ground: a 4x4 Fluff tower with a ladder builds itself.' },
  magic_milk: { give: { item: 'magic_milk' }, cost: ['gold', 3], desc: 'Enemy traps ignore you for 30 seconds.' },
  speed_potion: { give: { item: 'speed_potion' }, cost: ['diamond', 1], desc: 'Speed II for 45 seconds.' },
  jump_potion: { give: { item: 'jump_potion' }, cost: ['diamond', 1], desc: 'Jump Boost V for 45 seconds.' },
  invis_potion: { give: { item: 'invis_potion' }, cost: ['diamond', 2], desc: 'Invisible for 30 seconds (armor too).' },
  chain_armor: { name: 'Chain Armor', give: { armor: 1 }, cost: ['silver', 48], desc: 'Permanent full chain armor.' },
  iron_armor: { name: 'Iron Armor', give: { armor: 2 }, cost: ['gold', 18], desc: 'Permanent full iron armor.' },
  diamond_armor: { name: 'Diamond Armor', give: { armor: 3 }, cost: ['diamond', 18], desc: 'Permanent full diamond armor.' },
  pickaxe: { give: { tool: 'pickaxe' }, desc: 'Upgrades one tier each purchase. Drops a tier when you die.' },
  axe: { give: { tool: 'axe' }, desc: 'Upgrades one tier each purchase. Drops a tier when you die.' },
  shears: { give: { shears: true }, cost: ['silver', 20], desc: 'Permanent. Cuts Fluff very fast.' },
  steak: { name: 'Steak x2', give: { item: 'steak', n: 2 }, cost: ['silver', 4], desc: 'Fills 4 hunger shanks.' },
  apple: { name: 'Apple x3', give: { item: 'apple', n: 3 }, cost: ['silver', 3], desc: 'A quick snack.' },
  golden_apple: { give: { item: 'golden_apple' }, cost: ['gold', 2], desc: 'Heals you and gives 2 extra hearts.' },
};

// Single armor pieces, a bit dearer than the full set per piece.
const PIECE_NAMES = ['helmet', 'chestplate', 'leggings', 'boots'];
const PIECE_COST = { 1: ['silver', [14, 18, 16, 10]], 2: ['gold', [5, 7, 6, 4]], 3: ['diamond', [5, 7, 6, 4]] };
for (const tier of [1, 2, 3]) PIECE_NAMES.forEach((pc, i) => {
  const [cur, prices] = PIECE_COST[tier];
  OFFERS[`${ARMOR_TIERS[tier]}_${pc}`] = { give: { part: i, tier }, cost: [cur, prices[i]], desc: `Permanent ${ARMOR_TIERS[tier]} ${pc}. Kept when you respawn.` };
});

const CATEGORIES = [
  { id: 'quick', title: 'Quick Buy', offers: ['fluff', 'stone_sword', 'chain_armor', 'pickaxe', 'timber', 'iron_sword', 'iron_armor', 'shears', 'moon', 'golden_apple', 'fireball', 'tnt', 'bow', 'arrows', 'steak', 'axe'] },
  { id: 'blocks', title: 'Blocks', offers: ['fluff', 'clay', 'prism', 'moon', 'ladder', 'timber', 'voidstone'] },
  { id: 'melee', title: 'Melee', offers: ['stone_sword', 'iron_sword', 'diamond_sword', 'kb_stick'] },
  { id: 'armor', title: 'Armor', offers: ['chain_armor', 'iron_armor', 'diamond_armor', ...[1, 2, 3].flatMap((t) => PIECE_NAMES.map((pc) => `${ARMOR_TIERS[t]}_${pc}`))] },
  { id: 'tools', title: 'Tools', offers: ['pickaxe', 'axe', 'shears'] },
  { id: 'ranged', title: 'Ranged', offers: ['arrows', 'bow', 'bow_power', 'bow_punch'] },
  { id: 'utility', title: 'Utility', offers: ['fireball', 'tnt', 'blink', 'bridge_egg', 'popup_tower', 'golden_apple', 'magic_milk'] },
  { id: 'potions', title: 'Potions', offers: ['speed_potion', 'jump_potion', 'invis_potion'] },
  { id: 'food', title: 'Food', offers: ['steak', 'apple', 'golden_apple'] },
];

// Team upgrades, bought with Coins (from your forge). cost[i] = price of level i + 1.
const UPGRADES = [
  { id: 'sharp', name: 'Sharpened Swords', icon: 'iron_sword', cost: [160], desc: 'Your team\u2019s swords deal +1 damage.' },
  { id: 'prot', name: 'Reinforced Armor', icon: 'iron_chestplate', cost: [80, 160, 320, 640], desc: 'Protection on your team\u2019s armor: 4% less damage per tier.' },
  { id: 'haste', name: 'Maniac Miner', icon: 'gold_pickaxe', cost: [80, 160], desc: 'Haste for your team: +20% mining speed per tier.' },
  { id: 'forge', name: 'Forge', icon: 'silver', cost: [80, 160, 240, 320], tiers: ['Silver Forge: +50% resources', 'Golden Forge: +100% resources', 'Blazing Forge: +150% resources', 'Molten Forge: +200% resources'] },
  { id: 'goldgen', name: 'Gold Generator', icon: 'gold', cost: [200], desc: 'Your base also makes 1 Gold every 10 seconds.' },
  { id: 'diagen', name: 'Diamond Generator', icon: 'diamond', cost: [500], desc: 'Your base also makes 1 Diamond every 10 seconds.' },
  { id: 'heal', name: 'Heal Pool', icon: 'golden_apple', cost: [40], desc: 'Regeneration for your team near your base.' },
];
const TRAPS = [
  { id: 'snare', name: 'It\u2019s a Trap!', icon: 'invis_potion', desc: 'The intruder gets Blindness and Slowness for 8 seconds.' },
  { id: 'rally', name: 'Counter-Offensive', icon: 'speed_potion', desc: 'Your team near the base gets Speed and Jump Boost for 15 seconds.' },
  { id: 'alarm', name: 'Alarm Trap', icon: 'bow', desc: 'Reveals invisible intruders and warns your team.' },
  { id: 'dull', name: 'Miner Fatigue Trap', icon: 'iron_pickaxe', desc: 'The intruder mines much slower for 10 seconds.' },
];
const TRAP_COSTS = [40, 80, 160];
const MAX_TRAPS = 3;
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const fmt = (ticks) => { const s = Math.max(0, Math.ceil(ticks / TPS)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const teamName = (t) => TEAMS[t]?.name ?? 'Team';
const teamCss = (t) => TEAMS[t]?.css ?? '#fff';
const ckey = (x, y, z) => `${x},${y},${z}`;

function setBlock(g, x, y, z, id, placed = false) { g.world.set(x, y, z, id, placed); g.broadcastBlock(x, y, z); }
function players(g) { return [...g.actors.values()].filter((a) => a.kind !== 'mob'); }
function members(g, team) { return players(g).filter((a) => a.team === team); }
const isOut = (a) => !!a.data.bwp?.out || (a.spectator && !a.alive);
function island(g, team) { return g.map.teams?.find((t) => t.team === team) ?? null; }

// Team state: the host owns it; clients get copies through 'bw_sync' fx.
function teamState(g, team) {
  if (g.data?.teams) return g.data.teams.find((t) => t.team === team) ?? null;
  return g.bwC?.teams?.find((t) => t.team === team) ?? null;
}
function syncTeams(g) {
  const d = g.data;
  g.fxAll({ k: 'bw_sync', teams: d.teams.map((t) => ({ team: t.team, bed: t.bed, out: t.out, up: { ...t.up }, traps: [...t.traps] })) });
}

function bedTeamAt(g, x, y, z) {
  for (const t of g.map.teams ?? []) for (const c of [t.bed.head, t.bed.foot]) if (c[0] === x && c[1] === z && y === TOP + 1) return t.team;
  return -1;
}
function bedAlive(g, team) { const t = teamState(g, team); return !!t?.bed; }

function nearTrader(g, a) {
  const isl = island(g, a.team);
  if (!isl || !a.alive) return false;
  const p = a.body.pos;
  return [isl.shop, isl.upgrades].some((s) => Math.hypot(s.x - p.x, s.z - p.z) < TRADE_RANGE && Math.abs(s.y - p.y) < 3);
}

// Armor tier of each piece (helmet, chestplate, leggings, boots).
function partTiers(bp) { const p = bp?.parts ?? [0, 0, 0, 0]; return p.map((x) => Math.max(x, bp?.armor ?? 0)); }
function armorSet(bpOrTier) {
  const t = typeof bpOrTier === 'number' ? [bpOrTier, bpOrTier, bpOrTier, bpOrTier] : partTiers(bpOrTier);
  return PIECE_NAMES.map((pc, i) => ({ id: `${ARMOR_TIERS[t[i]] ?? 'leather'}_${pc}`, count: 1 }));
}

// Gear a player owns: the host tracks it, clients read their own bag.
function gearOf(g, a) {
  if (g.role !== 'client' && a.data.bwp) return a.data.bwp;
  const inv = a.inv;
  const parts = [0, 1, 2, 3].map((i) => Math.max(0, ARMOR_TIERS.indexOf(String(inv?.armor?.[i]?.id ?? 'leather').split('_')[0])));
  const armor = Math.min(...parts);
  const ids = new Set((inv?.slots ?? []).filter(Boolean).map((s) => s.id));
  let pick = -1, axe = -1;
  PICKS.forEach((id, i) => { if (ids.has(id)) pick = Math.max(pick, i); });
  AXES.forEach((id, i) => { if (ids.has(id)) axe = Math.max(axe, i); });
  return { armor, parts, pick, axe, shears: ids.has('shears') };
}
function swordTier(a) { let t = -1; for (const s of a.inv?.slots ?? []) if (s && SWORD_TIER[s.id] !== undefined) t = Math.max(t, SWORD_TIER[s.id]); return t; }

// What an offer means for this player right now.
function resolveOffer(g, a, key) {
  const o = OFFERS[key];
  if (!o) return null;
  const gv = o.give;
  const gear = gearOf(g, a);
  const out = { key, desc: o.desc, cost: o.cost, n: gv.n ?? 1, status: 'ok', name: o.name };
  if (gv.block !== undefined) {
    const id = gv.block === 'fluff' ? B.FLUFF + Math.max(0, a.team) : gv.block === 'clay' ? B.CLAY + Math.max(0, a.team) : gv.block;
    out.item = `block:${id}`;
  } else if (gv.item) out.item = gv.item;
  else if (gv.gun) out.item = gv.gun;
  else if (gv.armor) {
    out.icon = `${ARMOR_TIERS[gv.armor]}_chestplate`;
    if (partTiers(gear).every((t) => t >= gv.armor)) out.status = 'owned';
  } else if (gv.part !== undefined) {
    out.item = `${ARMOR_TIERS[gv.tier]}_${PIECE_NAMES[gv.part]}`;
    if (partTiers(gear)[gv.part] >= gv.tier) out.status = 'owned';
  } else if (gv.tool) {
    const list = gv.tool === 'pickaxe' ? PICKS : AXES;
    const costs = gv.tool === 'pickaxe' ? PICK_COST : AXE_COST;
    const cur = gv.tool === 'pickaxe' ? gear.pick : gear.axe;
    const next = Math.min(cur + 1, list.length - 1);
    out.item = list[next];
    out.cost = costs[next];
    if (cur >= list.length - 1) out.status = 'maxed';
  } else if (gv.shears) {
    out.item = 'shears';
    if (gear.shears) out.status = 'owned';
  }
  if (gv.item && SWORD_TIER[gv.item] !== undefined && swordTier(a) >= SWORD_TIER[gv.item]) out.status = 'owned';
  out.icon ??= out.item;
  out.name ??= getItem(out.item)?.name ?? key;
  return out;
}

function resolveUpgrade(g, team, id) {
  const u = UPGRADES.find((x) => x.id === id);
  const st = teamState(g, team);
  const lvl = st?.up?.[id] ?? 0;
  const maxed = lvl >= u.cost.length;
  return { ...u, level: lvl, maxed, price: maxed ? null : u.cost[lvl], label: u.cost.length > 1 ? `${u.name} ${ROMAN[Math.min(lvl, u.cost.length - 1)]}` : u.name, next: u.tiers ? u.tiers[Math.min(lvl, u.tiers.length - 1)] : u.desc };
}

// Can `a` buy shop id (offer key, 'up:<id>' or 'trap:<id>')? Returns null or a reason.
function buyProblem(g, a, id, anywhere = false) {
  if (!a.alive || a.spectator) return 'You can shop once you respawn';
  if (g.data && g.data.phase !== 'play') return 'The shop is closed';
  if (!anywhere && !nearTrader(g, a)) return 'Walk back to a trader on your island to buy';
  if (id.startsWith('up:')) {
    const u = resolveUpgrade(g, a.team, id.slice(3));
    if (u.maxed) return 'Already maxed';
    if (a.inv.count('coin') < u.price) return `Not enough Coins (${u.price} needed)`;
    return null;
  }
  if (id.startsWith('trap:')) {
    const st = teamState(g, a.team);
    const q = st?.traps ?? [];
    if (q.length >= MAX_TRAPS) return 'Your trap queue is full';
    if (a.inv.count('coin') < TRAP_COSTS[q.length]) return `Not enough Coins (${TRAP_COSTS[q.length]} needed)`;
    return null;
  }
  const o = resolveOffer(g, a, id);
  if (!o) return 'Unknown item';
  if (o.status === 'owned') return 'You already have this';
  if (o.status === 'maxed') return 'Already the best tier';
  const [cur, n] = o.cost;
  if (a.inv.count(cur) < n) return `Not enough ${CUR[cur].name} (${n} needed)`;
  const gv = OFFERS[id].give;
  if ((gv.block !== undefined || (gv.item && SWORD_TIER[gv.item] === undefined)) && !a.inv.canFit(o.item, o.n)) return 'Your inventory is full';
  return null;
}

function invChanged(g, a) {
  if (a.peer) g.sendInv(a);
  else a.inv.touch();
  if (a === g.me) g.hud.setHotbar(a.inv);
}

// Host: buy. Returns { ok, msg }.
function buy(g, a, id) {
  const why = buyProblem(g, a, id);
  if (why) return { ok: false, msg: why };
  const d = g.data;
  const bp = a.data.bwp;
  if (id.startsWith('up:')) {
    const u = resolveUpgrade(g, a.team, id.slice(3));
    a.inv.remove('coin', u.price);
    const st = teamState(g, a.team);
    st.up[u.id] = u.level + 1;
    invChanged(g, a);
    syncTeams(g);
    for (const m of members(g, a.team)) if (m.human) g.tell(m, `<b style="color:${teamCss(a.team)}">${esc(a.name)}</b> bought <b>${esc(resolveUpgrade(g, a.team, u.id).label.replace(/ [IV]+$/, ''))} ${ROMAN[u.level]}</b>`);
    return { ok: true, msg: `${u.name} ${ROMAN[u.level]} for your team` };
  }
  if (id.startsWith('trap:')) {
    const st = teamState(g, a.team);
    const tr = TRAPS.find((t) => t.id === id.slice(5));
    if (!tr) return { ok: false, msg: 'Unknown trap' };
    a.inv.remove('coin', TRAP_COSTS[st.traps.length]);
    st.traps.push(tr.id);
    invChanged(g, a);
    syncTeams(g);
    return { ok: true, msg: `${tr.name} set` };
  }
  const o = resolveOffer(g, a, id);
  const gv = OFFERS[id].give;
  a.inv.remove(o.cost[0], o.cost[1]);
  if (gv.armor || gv.part !== undefined) {
    const t = partTiers(bp);
    if (gv.armor) for (let i = 0; i < 4; i++) t[i] = Math.max(t[i], gv.armor);
    else t[gv.part] = Math.max(t[gv.part], gv.tier);
    bp.parts = t;
    bp.armor = Math.min(...t);
    a.inv.armor = armorSet(bp);
  } else if (gv.tool) {
    const list = gv.tool === 'pickaxe' ? PICKS : AXES;
    const key = gv.tool === 'pickaxe' ? 'pick' : 'axe';
    bp[key] = Math.min(list.length - 1, bp[key] + 1);
    const next = list[bp[key]];
    if (!a.inv.replace((s, it) => it?.kind === gv.tool, { id: next, count: 1 })) a.inv.add(next);
  } else if (gv.shears) {
    bp.shears = true;
    a.inv.add('shears');
  } else if (gv.gun) {
    if (!a.inv.slots.some((s) => s?.id === gv.gun)) a.inv.add(gv.gun);
    const it = getItem(gv.gun);
    a.ammo[gv.gun] = it.mag;
    a.reserve ??= {};
    a.reserve[gv.gun] = it.reserve ?? it.mag * 3;
    if (a.peer) g.sendTo(a, { t: 'bw_ammo', id: gv.gun });
  } else if (gv.item && SWORD_TIER[gv.item] !== undefined) {
    if (!a.inv.replace((s) => SWORD_TIER[s.id] !== undefined, { id: gv.item, count: 1 })) a.inv.add(gv.item);
  } else {
    a.inv.add(o.item, o.n);
  }
  invChanged(g, a);
  d.bought = (d.bought ?? 0) + 1;
  return { ok: true, msg: `Bought ${o.name}` };
}

// ------------------------------------------------------------ the shop menu (B / right-click a trader)

function priceTag(cur, n) { return `<b style="color:${CUR[cur].color}">${n} ${CUR[cur].name.toUpperCase()}</b>`; }

function shopMenu(g, a) {
  if (!a || a.team < 0) return null;
  const near = nearTrader(g, a);
  const wallet = CURRENCIES.map((c) => `<b style="color:${CUR[c].color}">${a.inv.count(c)}</b> ${CUR[c].name}`).join(' · ');
  const note = `${near ? '' : '<b style="color:#ff6b5a">Walk back to a trader on your island to buy.</b> '}You have ${wallet}`;
  const offerItem = (key) => {
    const o = resolveOffer(g, a, key);
    if (!o) return null;
    const done = o.status !== 'ok';
    const [cur, n] = o.cost ?? ['silver', 0];
    return {
      id: key, name: o.n > 1 ? `${o.name} x${o.n}` : o.name, icon: o.icon, rarity: CUR[cur]?.rar ?? 'common', level: 0, owned: true,
      selected: done, poor: !done && a.inv.count(cur) < n,   // shown red until you can pay for it
      tag: done ? (o.status === 'maxed' ? 'MAXED' : 'OWNED') : priceTag(cur, n),
      desc: `${o.desc}${done ? '' : ` Costs ${n} ${CUR[cur].name}.`}`, verb: 'BUY', doneText: o.status === 'maxed' ? 'MAXED' : 'OWNED',
    };
  };
  const tabs = CATEGORIES.map((c) => ({ id: c.id, title: c.title, note, items: c.offers.map(offerItem).filter(Boolean) }));
  const st = teamState(g, a.team);
  const traps = st?.traps ?? [];
  const ups = UPGRADES.map((u0) => {
    const u = resolveUpgrade(g, a.team, u0.id);
    return {
      id: `up:${u.id}`, name: u.label, icon: u.icon, rarity: 'legendary', level: 0, owned: true, selected: false, poor: !u.maxed && a.inv.count('coin') < u.price,
      tag: u.maxed ? 'MAXED' : priceTag('coin', u.price), desc: u.maxed ? `${u.name}: maxed out.` : `${u.next}. Costs ${u.price} Coins.`,
      verb: 'BUY', doneText: 'MAXED',
      stats: u.cost.length > 1 ? [{ label: 'Level', value: u.level / u.cost.length, text: `${u.level} / ${u.cost.length}` }] : undefined,
    };
  });
  const trapItems = TRAPS.map((t) => ({
    id: `trap:${t.id}`, name: t.name, icon: t.icon, rarity: 'epic', level: 0, owned: true, selected: false, poor: traps.length < MAX_TRAPS && a.inv.count('coin') < TRAP_COSTS[traps.length],
    tag: traps.length >= MAX_TRAPS ? 'QUEUE FULL' : priceTag('coin', TRAP_COSTS[traps.length]),
    desc: `${t.desc} Traps go off one at a time, in the order you buy them.`, verb: 'SET TRAP', doneText: 'SET',
  }));
  const queue = traps.length ? traps.map((id) => TRAPS.find((t) => t.id === id)?.name).join(', ') : 'empty';
  tabs.push({ id: 'upgrades', title: 'Team Upgrades', note: `${note} · Traps queued: <b>${queue}</b>`, items: [...ups, ...trapItems] });
  return {
    title: 'Bed Wars Shop',
    tabs,
    select(game, actor, tab, id) {
      if (game.role === 'client') {
        const why = buyProblem(game, actor, id);
        if (why) return { ok: false, msg: why };
        game.net.send({ t: 'act', kind: 'bw_buy', id });
        return 'Bought!';
      }
      const r = buy(game, actor, id);
      return r.ok ? r.msg : { ok: false, msg: r.msg };
    },
  };
}

function openTrader(g, kind) {
  const ui = g.ingame;
  if (!ui || !g.me?.alive) return;
  ui.tab = 'shop';
  ui.sub.shop = kind === 'upgrades' ? 'upgrades' : 'quick';
  ui.openMenu();
}

// ------------------------------------------------------------ game flow (host)

function starterKit(g, a) {
  const bp = a.data.bwp;
  const slots = [{ id: 'wood_sword', count: 1 }];
  if (bp.pick >= 0) slots.push({ id: PICKS[bp.pick], count: 1 });
  if (bp.axe >= 0) slots.push({ id: AXES[bp.axe], count: 1 });
  if (bp.shears) slots.push({ id: 'shears', count: 1 });
  g.setInventory(a, slots, armorSet(bp));
  a.ammo = {};
  a.reserve = {};
}

function setTier(g, kind, tier) {
  const d = g.data;
  d.tier[kind] = tier;
  for (const gen of d.gens) if (gen.kind === kind) gen.timer = Math.min(gen.timer, GEN[kind].tiers[tier - 1] * TPS);
  g.title(null, `${kind === 'diamond' ? 'DIAMOND' : 'GOLD'} ${ROMAN[tier - 1]}`, `${kind === 'diamond' ? 'Diamond' : 'Gold'} generators are faster now`, 2.5, CUR[kind].color);
  g.sound('levelup');
}

function destroyAllBeds(g) {
  for (const t of g.data.teams) if (t.bed) breakBed(g, t.team, null, true);
  g.title(null, 'BEDS CRUMBLE', 'Every bed is gone: no more respawns', 3, '#ff6b5a');
  g.sound('roar');
}

function breakBed(g, team, by, quiet = false) {
  const d = g.data;
  const st = teamState(g, team);
  if (!st?.bed) return;
  st.bed = false;
  const isl = island(g, team);
  for (const c of [isl.bed.head, isl.bed.foot]) if (g.world.get(c[0], TOP + 1, c[1]) === B.BED) setBlock(g, c[0], TOP + 1, c[1], B.AIR);
  const cx = (isl.bed.head[0] + isl.bed.foot[0]) / 2 + 0.5, cz = (isl.bed.head[1] + isl.bed.foot[1]) / 2 + 0.5;
  const rgb = [(TEAMS[team].hex >> 16) & 255, (TEAMS[team].hex >> 8) & 255, TEAMS[team].hex & 255];
  g.fxAll({ k: 'burst', x: cx, y: TOP + 1.5, z: cz, rgb, n: 40, o: { spread: 0.9, speed: 4 } });
  g.fxAll({ k: 'sound', name: 'bed', at: { x: cx, y: TOP + 1, z: cz }, r: 60 });
  syncTeams(g);
  if (quiet) return;
  if (by) {
    by.data.bwp.beds++;
    by.score += 20;
    g.fxAll({ k: 'callout', html: `<b style="color:${teamCss(team)}">${teamName(team).toUpperCase()} BED</b> <i>broken by</i> <b style="color:${teamCss(by.team)}">${esc(by.name)}</b>` });
    g.systemChat(`<b>BED DESTROYED</b> <b style="color:${teamCss(team)}">${teamName(team)}</b> bed was broken by <b style="color:${teamCss(by.team)}">${esc(by.name)}</b>`);
  } else g.systemChat(`<b style="color:${teamCss(team)}">${teamName(team)}</b> bed is gone`);
  for (const m of members(g, team)) if (m.human) { g.title(m, 'BED DESTROYED', 'You will not respawn anymore', 3, '#ff6b5a'); }
  if (by?.human) g.title(by, 'BED BROKEN!', `${teamName(team)} can no longer respawn`, 2, teamCss(team));
  g.sound('roar');
  if (!members(g, team).some((m) => !isOut(m))) teamOut(g, team);
}

function teamOut(g, team) {
  const st = teamState(g, team);
  if (!st || st.out) return;
  st.out = true;
  if (st.bed) { st.bed = false; const isl = island(g, team); for (const c of [isl.bed.head, isl.bed.foot]) if (g.world.get(c[0], TOP + 1, c[1]) === B.BED) setBlock(g, c[0], TOP + 1, c[1], B.AIR); }
  if (g.data.started) g.fxAll({ k: 'callout', html: `<b style="color:${teamCss(team)}">${teamName(team).toUpperCase()} TEAM</b> <i>has been eliminated</i>` });
  syncTeams(g);
}

function checkWin(g) {
  const d = g.data;
  if (d.phase !== 'play') return;
  const alive = d.teams.filter((t) => !t.out);
  if (alive.length <= 1) finish(g, alive[0]?.team ?? null);
}

function endByTime(g) {
  const d = g.data;
  const ranked = d.teams.filter((t) => !t.out).map((t) => {
    const ms = members(g, t.team);
    return { team: t.team, alive: ms.filter((m) => !isOut(m)).length, finals: ms.reduce((n, m) => n + (m.data.bwp?.finals ?? 0), 0) };
  }).sort((p, q) => q.alive - p.alive || q.finals - p.finals);
  const tie = ranked.length > 1 && ranked[0].alive === ranked[1].alive && ranked[0].finals === ranked[1].finals;
  finish(g, ranked.length && !tie ? ranked[0].team : null, 'time');
}

function finish(g, team, why = 'last') {
  const d = g.data;
  if (d.phase === 'over') return;
  d.phase = 'over';
  const winners = team == null ? [] : members(g, team);
  for (const w of winners) w.score += 30;
  if (team != null) g.fxAll({ k: 'callout', html: `<b style="color:${teamCss(team)}">${teamName(team).toUpperCase()} TEAM</b> <i>wins Bed Wars!</i>` });
  g.end({
    winners,
    winTitle: 'VICTORY!',
    loseTitle: team == null ? 'DRAW' : `${teamName(team).toUpperCase()} WINS`,
    text: team == null ? 'Nobody won this one' : why === 'time' ? 'Most players left when time ran out' : 'Last team standing',
  });
}

// Generator piles: more items join the drop already sitting there.
function genDrop(g, item, pos, cap) {
  let have = 0, pile = null;
  for (const dr of g.drops.values()) {
    if (dr.item !== item || Math.abs(dr.x - pos.x) > 1.6 || Math.abs(dr.z - pos.z) > 1.6 || Math.abs(dr.y - pos.y) > 2) continue;
    have += dr.count;
    if (!pile && Math.abs(dr.x - pos.x) < 0.5 && Math.abs(dr.z - pos.z) < 0.5) pile = dr;
  }
  if (have >= cap) return;
  if (pile) { pile.count++; return; }
  g.spawnDrop(item, 1, pos.x, pos.y + 0.3, pos.z, { vx: 0, vy: 0, vz: 0, delay: 0 });
}

function gensTick(g) {
  const d = g.data;
  for (const gen of d.gens) {
    if (--gen.timer > 0) continue;
    if (gen.kind === 'forge') {
      const st = teamState(g, gen.team);
      const spec = GEN[gen.item];
      if (gen.item === 'baseGold' || gen.item === 'baseDiamond') {
        gen.timer = spec.every * TPS;
        const owned = gen.item === 'baseGold' ? st?.up.goldgen : st?.up.diagen;
        if (owned) genDrop(g, spec.item, gen.pos, spec.cap);
        continue;
      }
      const k = FORGE_MULT[st?.up.forge ?? 0];
      gen.timer = Math.max(4, Math.round(spec.every * TPS * (0.85 + Math.random() * 0.3) / k));
      if (!members(g, gen.team).some((m) => !isOut(m))) continue;
      for (let i = 0; i < (spec.amount ?? 1); i++) genDrop(g, gen.item, gen.pos, spec.cap);
    } else {
      gen.timer = GEN[gen.kind].tiers[d.tier[gen.kind] - 1] * TPS;
      genDrop(g, gen.kind, gen.pos, GEN[gen.kind].cap);
    }
  }
}

// Speed / slow / dull effects with an end time (host).
function effect(g, a, kind, ticks) {
  const e = a.data.bwe ??= {};
  e[kind] = g.tickN + ticks;
  if (kind === 'slow' || kind === 'rush') { a.speedMul = kind === 'slow' ? 0.55 : 1.35; g.syncMe(a); }
  if (kind === 'dull' && a.human) g.fxAll({ k: 'bw_eff', to: a.id, eff: 'dull', sec: ticks / TPS });
}
function effectsTick(g, a) {
  const e = a.data.bwe;
  if (!e) return;
  for (const k of ['slow', 'rush']) if (e[k] && g.tickN >= e[k]) { delete e[k]; a.speedMul = 1; g.syncMe(a); }
  if (e.dull && g.tickN >= e.dull) delete e.dull;
}

function trapsTick(g) {
  const d = g.data;
  if (g.tickN % 5) return;
  for (const st of d.teams) {
    if (!st.traps.length || st.trapCd > g.tickN) continue;
    const isl = island(g, st.team);
    const intruder = players(g).find((p) => p.alive && !p.spectator && p.team !== st.team && Math.hypot(p.body.pos.x - isl.cx, p.body.pos.z - isl.cz) < 10 && Math.abs(p.body.pos.y - TOP) < 8);
    if (!intruder) continue;
    const trap = st.traps.shift();
    st.trapCd = g.tickN + 20 * TPS;
    const tr = TRAPS.find((t) => t.id === trap);
    if (trap === 'snare') effect(g, intruder, 'slow', 8 * TPS);
    if (trap === 'dull') effect(g, intruder, 'dull', 10 * TPS);
    if (trap === 'rally') for (const m of members(g, st.team)) if (m.alive && Math.hypot(m.body.pos.x - isl.cx, m.body.pos.z - isl.cz) < 18) effect(g, m, 'rush', 12 * TPS);
    for (const m of members(g, st.team)) if (m.human) g.title(m, trap === 'alarm' ? 'ALARM!' : 'TRAP TRIGGERED', `${tr.name}: ${intruder.name} is on your island`, 2.5, '#ff6b5a');
    if (intruder.human) g.title(intruder, 'TRAP!', `You set off ${tr.name}`, 2, '#ffb03f');
    g.fxAll({ k: 'sound', name: 'tick', at: { x: isl.cx, y: TOP + 1, z: isl.cz }, r: 30 });
    syncTeams(g);
  }
}

function healTick(g) {
  if (g.tickN % 40) return;
  for (const st of g.data.teams) {
    if (!st.up.heal) continue;
    const isl = island(g, st.team);
    for (const m of members(g, st.team)) if (m.alive && m.hp < m.maxHp && Math.hypot(m.body.pos.x - isl.cx, m.body.pos.z - isl.cz) < 12 && Math.abs(m.body.pos.y - TOP) < 6) g.heal(m, 1);
  }
}

// ------------------------------------------------------------ projectiles, explosions, builders (host)

function bowShot(it, charge) {
  const full = charge >= 0.999;
  return { dmg: Math.round(((5 + (it?.power ?? 0) * 1.5) * (0.3 + 0.7 * charge) + (full ? 1 : 0)) * 2) / 2, punch: it?.punch ?? 0, speed: 0.35 + 0.65 * charge, crit: full };
}

const SHOT = {
  arrow: { g: ARROW_G, drag: ARROW_DRAG, speed: ARROW_SPEED, life: 200 },
  fireball: { g: 0, drag: 1, speed: 1.0, life: 110 },
  pearl: { g: 0.04, drag: 0.99, speed: 1.5, life: 200 },
};

function launch(g, a, yaw, pitch, kind, o = {}) {
  const d = g.data;
  const dir = { x: -Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
  const sp = SHOT[kind].speed * (o.speed ?? 1);
  const p = a.body.pos;
  const pr = { id: ++d.seq, kind, by: a.id, team: a.team, x: p.x + dir.x * 0.5, y: p.y + 1.5 + dir.y * 0.5, z: p.z + dir.z * 0.5, vx: dir.x * sp, vy: dir.y * sp, vz: dir.z * sp, dmg: o.dmg ?? 5, punch: o.punch ?? 0, crit: !!o.crit, age: 0 };
  d.shots.push(pr);
  g.fxAll({ k: 'bw_shot', id: pr.id, kind, x: +pr.x.toFixed(3), y: +pr.y.toFixed(3), z: +pr.z.toFixed(3), vx: +pr.vx.toFixed(4), vy: +pr.vy.toFixed(4), vz: +pr.vz.toFixed(4) });
  g.sound(kind === 'arrow' ? 'bow' : 'throw', { x: p.x, y: p.y, z: p.z });
}

function shotsTick(g) {
  const d = g.data;
  for (let i = d.shots.length - 1; i >= 0; i--) {
    const s = d.shots[i];
    const S = SHOT[s.kind];
    s.age++;
    let done = null, victim = null;
    const by = g.actors.get(s.by);
    for (let k = 0; k < 4 && !done; k++) {
      const nx = s.x + s.vx / 4, ny = s.y + s.vy / 4, nz = s.z + s.vz / 4;
      for (const t of g.actors.values()) {
        if (!t.alive || t.spectator || (t.id === s.by && s.age < 8)) continue;
        if (s.kind !== 'fireball' && t.team === s.team) continue;
        const b = t.body, p = b.pos;
        if (nx > p.x - b.hw - 0.15 && nx < p.x + b.hw + 0.15 && nz > p.z - b.hw - 0.15 && nz < p.z + b.hw + 0.15 && ny > p.y - 0.1 && ny < p.y + b.h + 0.1) { done = 'hit'; victim = t; break; }
      }
      if (done) break;
      const bl = BLOCKS[g.world.get(Math.floor(nx), Math.floor(ny), Math.floor(nz))];
      if (bl.solid) { done = 'land'; break; }
      s.x = nx; s.y = ny; s.z = nz;
    }
    s.vx *= S.drag; s.vz *= S.drag; s.vy = s.vy * S.drag - S.g;
    if (!done && (s.y < g.map.voidY - 10 || s.age > S.life)) done = s.kind === 'fireball' && s.age > S.life ? 'land' : 'gone';
    if (!done) continue;
    d.shots.splice(i, 1);
    if (s.kind === 'arrow' && victim && by && g.isEnemy(by, victim)) {
      const dmg = g.mode.onHit ? g.mode.onHit(g, by, victim, s.dmg, { arrow: true }) : s.dmg;
      if (dmg) {
        const v = Math.hypot(s.vx, s.vz) || 1;
        g.damage(victim, dmg, 'arrow', by);
        g.knock(victim, s.vx / v, s.vz / v, 0.3 + s.punch * 0.7, s.punch * 0.1);
        g.fxAll({ k: 'hit', x: victim.body.pos.x, y: victim.body.pos.y + 1.2, z: victim.body.pos.z, crit: s.crit, dmg, by: by.id, target: victim.id });
        if (by.human) g.sound('ding', by.body.pos);
      }
    } else if (s.kind === 'fireball' && done !== 'gone') {
      explode(g, s.x, s.y, s.z, 'fireball', by);
    } else if (s.kind === 'pearl' && done !== 'gone' && by && by.alive && !by.spectator) {
      const x = s.x - s.vx * 0.15, z = s.z - s.vz * 0.15;
      let y = Math.floor(s.y);
      while (g.world.solidAt(Math.floor(x), y, Math.floor(z)) && y < g.map.buildLimit + 4) y++;
      g.teleport(by, x, y + 0.01, z);
      by.body.vel.x = by.body.vel.y = by.body.vel.z = 0;
      by.body.fallDistance = 0;
      g.fxAll({ k: 'burst', x, y: y + 1, z, rgb: [90, 230, 200], n: 22, o: { spread: 0.5, speed: 3 } });
      g.sound('whoosh', { x, y, z });
      g.damage(by, 2, 'pearl');
    }
    g.fxAll({ k: 'bw_stop', id: s.id, stick: done === 'land' && s.kind === 'arrow', x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2) });
  }
  // Lit TNT.
  for (let i = d.tnts.length - 1; i >= 0; i--) {
    const t = d.tnts[i];
    if (--t.fuse > 0) continue;
    d.tnts.splice(i, 1);
    g.fxAll({ k: 'bw_tnt_end', id: t.id });
    explode(g, t.x + 0.5, t.y + 0.5, t.z + 0.5, 'tnt', g.actors.get(t.by));
  }
}

// Breaks placed blocks (never map blocks or beds) and launches players.
function explode(g, x, y, z, kind, owner) {
  const w = g.world;
  const R = kind === 'tnt' ? 3.6 : 2.4;
  const maxBlast = kind === 'tnt' ? 1 : 0;
  const r = Math.ceil(R);
  for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy + dz * dz > R * R) continue;
    const bx = Math.floor(x) + dx, by = Math.floor(y) + dy, bz = Math.floor(z) + dz;
    const id = w.get(bx, by, bz);
    if (!id || id === B.BED || !w.isPlaced(bx, by, bz) || BLOCKS[id].blast > maxBlast) continue;
    setBlock(g, bx, by, bz, B.AIR);
  }
  g.fxAll({ k: 'boom', x, y, z });
  const D = R * 1.8;
  const maxDmg = kind === 'tnt' ? 8 : 4;
  const power = kind === 'tnt' ? 1.4 : 1.15;
  for (const t of g.actors.values()) {
    if (!t.alive || t.spectator) continue;
    const px = t.body.pos.x - x, py = t.body.pos.y + 0.9 - y, pz = t.body.pos.z - z;
    const dd = Math.hypot(px, py, pz);
    if (dd > D) continue;
    const f = 1 - dd / D;
    if (owner && t !== owner && t.team === owner.team) continue;
    g.damage(t, maxDmg * f * (t === owner ? 0.4 : 1), 'blast', owner && t !== owner ? owner : null);
    const n = Math.hypot(px, pz) || 1;
    g.knock(t, px / n, pz / n, power * f, 0.2 * f);
  }
}

// Instant Bridge / Pop-up Tower: cells laid a few per tick, bottom first.
function snapDir(yaw) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
}
function bridgeCells(team, sx, sy, sz, fx, fz, L = 22) {
  const rx = -fz, rz = fx;
  const fluff = B.FLUFF + team;
  const cells = [];
  for (let u = 0; u < L; u++) {
    const at = (v) => [sx + fx * u + rx * v, sz + fz * u + rz * v];
    for (const v of [0, -1, 1]) { const [x, z] = at(v); cells.push([x, sy, z, fluff]); }
    for (const v of [-2, 2]) {
      const [x, z] = at(v);
      cells.push([x, sy, z, fluff]);
      cells.push([x, sy + 1, z, fluff]);
      if (u % 4 === 3) cells.push([x, sy + 2, z, fluff]);
    }
  }
  return cells;
}
function towerCells(team, ax, y0, az, fx, fz) {
  const rx = -fz, rz = fx;
  const at = (u, v) => [ax + fx * (u - 1) + rx * v, az + fz * (u - 1) + rz * v];
  const wall = B.FLUFF + team;
  const ladder = B.LADDER + (fx === 1 ? 1 : fx === -1 ? 0 : fz === 1 ? 3 : 2);
  const cells = [];
  const H = 7;
  for (let y = 0; y <= H + 1; y++) {
    for (let u = 1; u <= 4; u++) for (let v = -1; v <= 2; v++) {
      const edge = u === 1 || u === 4 || v === -1 || v === 2;
      const corner = (u === 1 || u === 4) && (v === -1 || v === 2);
      const [x, z] = at(u, v);
      if (edge) {
        if (y < H) {
          const door = u === 1 && v === 0 && y <= 1;
          const win = (v === -1 || v === 2) && (u === 2 || u === 3) && y === 3;
          if (!door && !win) cells.push([x, y0 + y, z, wall]);
        } else if (y === H) cells.push([x, y0 + y, z, wall]);
        else if (corner || (u + v) % 2 === 0) cells.push([x, y0 + y, z, wall]);
      } else if (y === H - 1 && !(u === 3 && v === 0)) cells.push([x, y0 + y, z, wall]);
    }
    if (y < H) { const [x, z] = at(3, 0); cells.push([x, y0 + y, z, ladder]); }
  }
  return cells;
}
function inNoBuild(g, x, y, z) {
  for (const [x0, y0, z0, x1, y1, z1] of g.map.noBuild ?? []) if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1) return true;
  return false;
}
function cellFree(g, x, y, z) {
  if (!g.world.inBounds(x, y, z) || g.world.get(x, y, z) !== B.AIR || y > g.map.buildLimit || inNoBuild(g, x, y, z)) return false;
  for (const t of g.actors.values()) {
    if (!t.alive || t.spectator) continue;
    const p = t.body.pos;
    if (x + 1 > p.x - t.body.hw && x < p.x + t.body.hw && z + 1 > p.z - t.body.hw && z < p.z + t.body.hw && y + 1 > p.y && y < p.y + t.body.h) return false;
  }
  return true;
}
function deploy(g, a, kind, yaw) {
  const [fx, fz] = snapDir(yaw);
  const p = a.body.pos;
  const bx = Math.floor(p.x), bz = Math.floor(p.z), by = Math.floor(p.y + 0.01);
  if (kind === 'bridge') g.data.builds.push({ cells: bridgeCells(a.team, bx + fx, by - 1, bz + fz, fx, fz), i: 0, rate: 8 });
  else g.data.builds.push({ cells: towerCells(a.team, bx + fx, by, bz + fz, fx, fz), i: 0, rate: 5 });
  g.sound('whoosh', { x: p.x, y: p.y, z: p.z });
}
function buildsTick(g) {
  const d = g.data;
  for (const job of d.builds) {
    for (let n = 0; n < job.rate && job.i < job.cells.length; job.i++) {
      const [x, y, z, id] = job.cells[job.i];
      if (cellFree(g, x, y, z)) { setBlock(g, x, y, z, id, true); n++; }
    }
  }
  d.builds = d.builds.filter((j) => j.i < j.cells.length);
}

// Local player's bow: hold right-click to draw, let go to shoot. Also scales
// mining time for Quick Hands / Dull Pick (every machine, own player only).
function localTick(g) {
  const me = g.me;
  if (!me) return;
  const L = g.local?.breaking;
  if (L && !L.bwAdj) {
    L.bwAdj = true;
    let k = 1 + 0.2 * (teamState(g, me.team)?.up.haste ?? 0);
    if ((g.bwC?.dullUntil ?? 0) > performance.now()) k *= 0.35;
    L.need = Math.max(0, Math.ceil(L.need / k));
  }
  const dr = me.data.draw;
  if (!dr) return;
  const it = getItem(me.inv.heldId());
  if (!me.alive || me.spectator || g.state === 'ended' || !it || it.id !== dr.item || me.inv.selected !== dr.slot || me.inv.count('arrow') <= 0) { me.data.draw = null; return; }
  const held = g.tickN - dr.t;
  const charge = Math.min(1, held / 20);
  if (g.input?.mouse.right && !g.ui) {
    const full = charge >= 1;
    g.hud.showAction?.(`<span style="display:inline-flex;align-items:center;gap:8px"><b style="color:${full ? '#ffd23f' : '#fff'}">${full ? 'FULL DRAW' : 'DRAWING'}</b><span style="display:inline-block;width:110px;height:9px;border-radius:5px;background:rgba(0,0,0,.45);box-shadow:0 0 0 2px rgba(12,8,38,.8);overflow:hidden"><i style="display:block;height:100%;width:${Math.round(charge * 100)}%;background:${full ? '#ffd23f' : '#e9f3ff'}"></i></span></span>`, 0.2);
    return;
  }
  me.data.draw = null;
  if (held < 3) return;
  me.data.useAt = g.tickN;
  me.inv.remove('arrow', 1);
  me.swing = 1;
  g.hud.showAction?.('', 0.01);
  if (g.role === 'client') g.net.send({ t: 'act', kind: 'bw_use', what: 'bow', item: it.id, yaw: me.yaw, pitch: me.pitch, charge: +charge.toFixed(2) });
  else if (g.data?.phase === 'play') launch(g, me, me.yaw, me.pitch, 'arrow', bowShot(it, charge));
}

// ------------------------------------------------------------ visuals (every machine)

const BED_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" style="vertical-align:-4px"><path d="M2.5 18.5v-10h2.6v4.4h13.6a2.8 2.8 0 0 1 2.8 2.8v2.8h-2.6v-2.1H5.1v2.1z" fill="#fff" stroke="#0c0826" stroke-width="1.6" stroke-linejoin="round"/><rect x="6" y="9.6" width="5" height="3" rx="1.2" fill="#fff" stroke="#0c0826" stroke-width="1.4"/></svg>';

// A chunky four-poster bed in the team color with a floating marker gem.
function bedModel(team) {
  const g = new THREE.Group();
  const hex = TEAMS[team].hex;
  const col = new THREE.Color(hex);
  const light = col.clone().lerp(new THREE.Color(0xffffff), 0.45).getHex();
  const dark = col.clone().lerp(new THREE.Color(0x000000), 0.35).getHex();
  const quiltTex = pixelTexture(16, 16, (ctx) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const diamond = (Math.abs((x % 8) - 3.5) + Math.abs((y % 8) - 3.5)) < 2.2;
      ctx.fillStyle = `#${(diamond ? light : (x + y) % 5 === 0 ? dark : hex).toString(16).padStart(6, '0')}`;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  const quilt = new THREE.MeshLambertMaterial({ map: quiltTex });
  const wood = lambert(0x6b4226), woodLight = lambert(0x9a6a3c), cream = lambert(0xfff1d6), white = lambert(0xffffff), knob = lambert(hex, 0.25);
  g.add(box(1.0, 0.16, 2.0, wood, 0, 0.12, 0));
  for (const [x, z, h] of [[-0.43, -0.93, 0.95], [0.43, -0.93, 0.95], [-0.43, 0.93, 0.62], [0.43, 0.93, 0.62]]) {
    g.add(box(0.14, h, 0.14, woodLight, x, h / 2, z));
    g.add(box(0.2, 0.12, 0.2, knob, x, h + 0.04, z));
  }
  g.add(box(0.86, 0.42, 0.08, woodLight, 0, 0.5, -0.94));
  g.add(box(0.5, 0.14, 0.09, knob, 0, 0.6, -0.94));
  g.add(box(0.9, 0.14, 1.86, cream, 0, 0.27, 0));
  g.add(box(0.96, 0.12, 1.25, quilt, 0, 0.38, 0.3));
  g.add(box(0.97, 0.13, 0.16, lambert(light), 0, 0.385, -0.3));
  g.add(box(0.62, 0.17, 0.36, white, 0, 0.42, -0.62));
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.5, flatShading: true }));
  gem.position.y = 1.7;
  g.add(gem);
  const glow = glowSprite(hex, 1.4);
  glow.position.y = 1.7;
  g.add(glow);
  g.userData.update = (t) => { gem.rotation.y = t * 1.6; gem.position.y = 1.7 + Math.sin(t * 2) * 0.1; glow.position.y = gem.position.y; };
  return g;
}

// Floating generator gem with a timer label.
function genModel(kind) {
  const g = new THREE.Group();
  const em = kind === 'gold';
  const color = em ? 0xffb02e : 0x5ff0ff;
  const mat = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.45, flatShading: true });
  const gem = new THREE.Group();
  if (em) {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.7, 6), mat);
    const tipA = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.3, 6), mat); tipA.position.y = 0.5;
    const tipB = tipA.clone(); tipB.rotation.x = Math.PI; tipB.position.y = -0.5;
    gem.add(core, tipA, tipB);
  } else {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), mat);
    m.scale.set(1, 1.3, 1);
    gem.add(m);
  }
  gem.position.y = 1.6;
  g.add(gem);
  const ringMat = lambert(color, 0.6);
  const rings = [0, 1].map((i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.55 + i * 0.18, 0.04, 6, 24), ringMat); r.position.y = 1.6; g.add(r); return r; });
  const glow = glowSprite(color, 2.4);
  glow.position.y = 1.6;
  g.add(glow);
  const name = em ? 'Emerald' : 'Diamond';
  const tone = em ? '#7dffb0' : '#8ff7ff';
  const lines = (tier, sec) => [
    { text: `Tier ${ROMAN[Math.max(0, tier - 1)]}`, color: '#ffe26a', size: 24 },
    { text: name, color: tone, size: 36 },
    { text: sec == null ? ' ' : `Next in ${sec}s`, color: '#ffffff', size: 22, weight: 600 },
  ];
  const label = makeLabel(lines(1, null), { background: 'rgba(16,12,40,0.35)', scale: 0.9 });
  label.sprite.position.y = 3.0;
  g.add(label.sprite);
  let last = '';
  g.userData.setInfo = (tier, sec) => { const k = `${tier}|${sec}`; if (k !== last) { last = k; label.set(lines(tier, sec)); } };
  g.userData.update = (t) => {
    gem.rotation.y = t * 1.3;
    gem.position.y = 1.6 + Math.sin(t * 1.8) * 0.12;
    glow.position.y = gem.position.y;
    rings[0].rotation.set(Math.PI / 2 + Math.sin(t) * 0.3, t * 0.8, 0);
    rings[1].rotation.set(Math.PI / 2 - Math.sin(t * 0.8) * 0.4, -t * 0.6, 0);
  };
  return g;
}

// Traders use our own character model with a fixed look.
const TRADER_LOOK = {
  shop: { name: 'Trader', look: { skin: '#e8b48a', hairStyle: 'bald', beard: 'full', hair: '#e8e2d4', eyeStyle: 'happy', mouth: 'grin', shirt: 'overalls', color: '#3fae5a', accent: '#ffd23f', pants: '#5a3a22', shoeStyle: 'boots', belt: '#3a2a1a', necklace: '#ffd23f' }, hat: 'cowboy', title: 'ITEM SHOP', tone: '#8dffb0' },
  upgrades: { name: 'Smith', look: { skin: '#c98a5e', hairStyle: 'mohawk', hair: '#ff8a2a', beard: 'goatee', eyeStyle: 'sleepy', mouth: 'smirk', shirt: 'tank', color: '#3f7bff', accent: '#ffffff', pants: '#1f1f28', gloves: '#5a3a22', shoeStyle: 'boots', wristband: '#ffd23f' }, hat: 'headphones', title: 'TEAM UPGRADES', tone: '#a9c4ff' },
};
function traderModel(kind) {
  const L = TRADER_LOOK[kind];
  const m = createAvatar({ name: L.name, look: L.look, team: -1, hat: L.hat, showName: false });
  const label = makeLabel([{ text: L.title, color: L.tone, size: 30 }, { text: 'Right-click or B', color: '#ffe26a', size: 20 }], { scale: 0.75 });
  label.sprite.position.y = 2.55;
  m.root.add(label.sprite);
  m.setHeld?.(kind === 'shop' ? 'golden_apple' : 'iron_pickaxe');
  return m;
}

function blockMesh(id) {
  const m = new THREE.Mesh(blockGeometry(id), blockMaterial());
  return m;
}

const arrowGeo = { shaft: new THREE.BoxGeometry(0.05, 0.05, 0.62), tip: new THREE.BoxGeometry(0.09, 0.09, 0.12), fl: new THREE.BoxGeometry(0.16, 0.02, 0.14) };
const arrowMat = { shaft: new THREE.MeshLambertMaterial({ color: 0x8a5a2b }), tip: new THREE.MeshLambertMaterial({ color: 0xd6dde6 }), fl: new THREE.MeshLambertMaterial({ color: 0xf4f0e8 }) };
function shotMesh(kind) {
  const grp = new THREE.Group();
  if (kind === 'pearl') {
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshLambertMaterial({ color: 0x2fd6b4, emissive: 0x0f5c55 })));
    return grp;
  }
  if (kind === 'fireball') {
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), new THREE.MeshLambertMaterial({ color: 0xff8a2a, emissive: 0xff5a00, emissiveIntensity: 0.7 })));
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26), new THREE.MeshBasicMaterial({ color: 0xfff0a0 })));
    grp.add(glowSprite(0xff8a2a, 1.6));
    return grp;
  }
  const shaft = new THREE.Mesh(arrowGeo.shaft, arrowMat.shaft);
  const tip = new THREE.Mesh(arrowGeo.tip, arrowMat.tip); tip.position.z = 0.33;
  const f1 = new THREE.Mesh(arrowGeo.fl, arrowMat.fl); f1.position.z = -0.26;
  const f2 = f1.clone(); f2.rotation.z = Math.PI / 2;
  grp.add(shaft, tip, f1, f2);
  return grp;
}

function vis(g) {
  if (g.bwV) return g.bwV;
  if (!g.fx || !g.map?.teams) return null;
  const V = g.bwV = { beds: [], traders: [], gens: [], shots: new Map(), tnts: new Map(), group: new THREE.Group(), t: 0 };
  g.fx.add(V.group);
  for (const t of g.map.teams) {
    const m = bedModel(t.team);
    const [hx, hz] = t.bed.head, [fx, fz] = t.bed.foot;
    m.position.set((hx + fx) / 2 + 0.5, TOP + 1, (hz + fz) / 2 + 0.5);
    m.rotation.y = Math.atan2(-(fx - hx), -(fz - hz)) + Math.PI;
    V.group.add(m);
    V.beds.push({ team: t.team, m, cell: t.bed.head });
    for (const kind of ['shop', 'upgrades']) {
      const s = t[kind];
      const npc = traderModel(kind);
      npc.root.position.set(s.x, s.y, s.z);
      npc.root.rotation.y = s.yaw;
      V.group.add(npc.root);
      V.traders.push({ npc, s, yaw: s.yaw });
    }
    const fg = glowSprite(0xff9a3c, 3.0);
    fg.position.set(t.forge.x - t.dx * 2, TOP + 1.6, t.forge.z - t.dz * 2);
    V.group.add(fg);
    V.forgeGlow = (V.forgeGlow ?? []).concat(fg);
  }
  for (const [kind, list] of [['gold', g.map.diamonds], ['diamond', g.map.emeralds]]) for (const p of list) {
    const m = genModel(kind);
    m.position.set(p.x, p.y - 1, p.z);
    V.group.add(m);
    V.gens.push({ kind, m });
  }
  return V;
}

function frame(g, dt) {
  const V = vis(g);
  if (!V) return;
  V.t += dt;
  const t = V.t;
  for (const b of V.beds) {
    b.m.visible = g.world.get(b.cell[0], TOP + 1, b.cell[1]) === B.BED;
    if (b.m.visible) b.m.userData.update(t);
  }
  const me = g.me?.body.pos;
  for (const tr of V.traders) {
    tr.npc.animate(dt, { speed: 0 });
    if (me) {
      const dx = me.x - tr.s.x, dz = me.z - tr.s.z;
      const close = Math.hypot(dx, dz) < 9;
      const want = close ? yawTo(dx, dz) : tr.s.yaw;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const off = Math.max(-1.1, Math.min(1.1, wrap(want - tr.s.yaw)));
      tr.look = (tr.look ?? 0) + (off - (tr.look ?? 0)) * Math.min(1, dt * 4);
      tr.npc.head.rotation.y = tr.look;
      tr.npc.root.rotation.y = tr.s.yaw + Math.sin(t * 0.7 + tr.s.x) * 0.05;
    }
  }
  for (const fg of V.forgeGlow ?? []) fg.material.opacity = 0.55 + Math.sin(t * 4 + fg.position.x) * 0.12;
  const info = g.bwC?.gens;
  V.gens.forEach((gen, i) => {
    gen.m.userData.update(t + i);
    gen.m.userData.setInfo(info?.tier?.[gen.kind] ?? 1, info?.s?.[i] ?? null);
  });
  // Projectiles: simulated locally from the launch data.
  for (const [id, s] of V.shots) {
    if (s.stuck) { s.life -= dt; if (s.life <= 0) { V.group.remove(s.mesh); V.shots.delete(id); } continue; }
    const S = SHOT[s.kind];
    s.acc += dt * TPS;
    while (s.acc >= 1 && !s.stuck) {
      s.acc -= 1;
      for (let k = 0; k < 4; k++) {
        const nx = s.x + s.vx / 4, ny = s.y + s.vy / 4, nz = s.z + s.vz / 4;
        if (BLOCKS[g.world.get(Math.floor(nx), Math.floor(ny), Math.floor(nz))].solid) { s.stuck = true; s.life = s.kind === 'arrow' ? 3 : 0; break; }
        s.x = nx; s.y = ny; s.z = nz;
      }
      s.vx *= S.drag; s.vz *= S.drag; s.vy = s.vy * S.drag - S.g;
      if (++s.age > S.life + 20) { s.stuck = true; s.life = 0; }
    }
    s.mesh.position.set(s.x, s.y, s.z);
    if (s.kind === 'arrow') s.mesh.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
    else { s.mesh.rotation.x += dt * 7; s.mesh.rotation.y += dt * 5; }
    if (s.kind === 'fireball' && Math.random() < 0.5) g.particles?.burst(s.x, s.y, s.z, [255, 140 + Math.floor(Math.random() * 80), 40], 2, { spread: 0.15, speed: 0.6 });
  }
  for (const tn of V.tnts.values()) {
    tn.t += dt;
    const flash = Math.floor(tn.t * (tn.t > 2 ? 10 : 4)) % 2 === 0;
    tn.white.visible = flash;
    const s = 1 + Math.min(0.15, tn.t * 0.04);
    tn.mesh.scale.setScalar(s);
  }
}

function onFx(g, fx) {
  g.bwC ??= {};
  switch (fx.k) {
    case 'bw_sync': if (g.role === 'client') g.bwC.teams = fx.teams; break;
    case 'bw_gens': g.bwC.gens = { s: fx.s, tier: fx.tier }; break;
    case 'bw_eff': if (fx.to === g.myId && fx.eff === 'dull') { g.bwC.dullUntil = performance.now() + fx.sec * 1000; g.hud.showAction('<b style="color:#ffb03f">Dull Pick: you mine slower</b>', 2); } break;
    case 'bw_shot': {
      const V = vis(g);
      if (!V) return;
      const mesh = shotMesh(fx.kind);
      mesh.position.set(fx.x, fx.y, fx.z);
      V.group.add(mesh);
      V.shots.set(fx.id, { ...fx, mesh, acc: 0, age: 0, stuck: false, life: 0 });
      break;
    }
    case 'bw_stop': {
      const V = vis(g);
      const s = V?.shots.get(fx.id);
      if (!s) return;
      if (fx.stick) { s.stuck = true; s.life = Math.max(s.life, 3); s.x = fx.x; s.y = fx.y; s.z = fx.z; s.mesh.position.set(fx.x, fx.y, fx.z); }
      else { V.group.remove(s.mesh); V.shots.delete(fx.id); }
      break;
    }
    case 'bw_tnt': {
      const V = vis(g);
      if (!V) return;
      const mesh = new THREE.Group();
      const blk = blockMesh(B.TNT);
      blk.position.set(0.5, 0.5, 0.5);
      mesh.add(blk);
      const white = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.02, 1.02), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
      white.position.set(0.5, 0.5, 0.5);
      mesh.add(white);
      mesh.position.set(fx.x, fx.y, fx.z);
      V.group.add(mesh);
      V.tnts.set(fx.id, { mesh, white, t: 0 });
      g.particles?.burst(fx.x + 0.5, fx.y + 1, fx.z + 0.5, [255, 220, 120], 6, { spread: 0.2, speed: 1 });
      break;
    }
    case 'bw_tnt_end': {
      const V = vis(g);
      const tn = V?.tnts.get(fx.id);
      if (tn) { V.group.remove(tn.mesh); V.tnts.delete(fx.id); }
      break;
    }
    default: break;
  }
}

// ------------------------------------------------------------ bots
//
// Roles per team: a defender covers the bed and guards home, rushers bridge
// out and break beds, a collector farms Diamonds for team upgrades. Solo bots
// cover their bed first, then rush. Every bot earns at the forge, buys at its
// own trader (standing next to it), places blocks within reach and mines with
// the same break times as players.

function hasBlocks(a) { return a.inv?.findIndex((s, it) => it?.kind === 'block' && BLOCKS[it.block].solid && it.block !== B.TNT) >= 0; }
function blockCount(a) { let n = 0; for (const s of a.inv?.slots ?? []) { const it = getItem(s?.id); if (it?.kind === 'block' && it.block !== B.TNT && BLOCKS[it.block].solid) n += s.count; } return n; }
function homeOf(g, a) { return island(g, a.team); }
function atIsland(isl, p, r = 12) { return isl && Math.hypot(p.x - isl.cx, p.z - isl.cz) < r && p.y > TOP - 1.5 && p.y < TOP + 8; }

function reach(g, a, x, y, z, key) {
  const m = a.data.bwb;
  const c = m.reach.get(key);
  if (c && g.tickN - c.t < 40) return c;
  const path = findPath(g.world, a.body.pos, { x, y, z }, { near: 2, maxNodes: 2600, maxDrop: 3, parkour: false, partial: true });
  const last = path?.length ? path[path.length - 1] : null;
  const end = last ? { x: last[0] + 0.5, y: last[1], z: last[2] + 0.5 } : { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z };
  const ok = Math.hypot(end.x - x, end.z - z) <= 2.6 && Math.abs(end.y - y) <= 1.5;
  const r = { t: g.tickN + Math.floor(Math.random() * 10), ok, end };
  m.reach.set(key, r);
  if (m.reach.size > 24) m.reach.delete(m.reach.keys().next().value);
  return r;
}

function voidAt(w, x, y, z) {
  const bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y + 0.01);
  for (let k = 1; k <= 8; k++) if (w.solidAt(bx, by - k, bz)) return false;
  return true;
}
// A jump pad under the feet (or under a bot in the air above one).
function padBelow(w, p) {
  const x = Math.floor(p.x), z = Math.floor(p.z);
  for (let y = Math.floor(p.y + 0.01) - 1; y > p.y - 10; y--) { const id = w.get(x, y, z); if (id) return id === B.JUMP_PAD; }
  return false;
}
function nearVoid(w, p) {
  for (const [dx, dz] of [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) if (voidAt(w, p.x + dx, p.y, p.z + dz)) return true;
  return false;
}
// Shared fight code strafes and crit-jumps; on sky islands that walks bots off
// edges. Keep only moves that stay over ground.
function edgeGuard(g, a) {
  const inp = a.input, b = a.body, p = b.pos, w = g.world;
  if (!b.onGround) return;
  // Not perfect: in the middle of a fight (just hit, or knocked back) a bot
  // can lose track of the edge for a moment, like a player.
  const m = a.data.bwb;
  if (m) {
    if ((m.slipUntil ?? 0) > g.tickN) return;
    if (b.kbT > 0 && Math.random() < 0.012) { m.slipUntil = g.tickN + 10; return; }
  }
  const moving = inp.forward || inp.strafe;
  const dirYaw = a.yaw + Math.atan2(-(inp.strafe || 0), inp.forward || 0);
  const ahead = (d) => voidAt(w, p.x - Math.sin(dirYaw) * d, p.y, p.z - Math.cos(dirYaw) * d);
  if (moving && (ahead(0.7) || (inp.jump && ahead(1.8)) || (b.sprinting && ahead(1.4)))) {
    const fwdSafe = inp.forward && !voidAt(w, p.x - Math.sin(a.yaw) * Math.sign(inp.forward) * 0.9, p.y, p.z - Math.cos(a.yaw) * Math.sign(inp.forward) * 0.9);
    const sYaw = a.yaw - Math.sign(inp.strafe || 0) * Math.PI / 2;
    const strSafe = inp.strafe && !voidAt(w, p.x - Math.sin(sYaw) * 0.9, p.y, p.z - Math.cos(sYaw) * 0.9);
    if (!fwdSafe) inp.forward = 0;
    if (!strSafe) inp.strafe = 0;
    inp.jump = false; inp.sprint = false; inp.sneak = true;
  }
  if (inp.jump && !moving && Math.hypot(b.vel.x, b.vel.z) > 0.12 && ahead(1.5)) inp.jump = false;
}
function fightSafe(g, a, bot, t) { bot.fight(t, {}); edgeGuard(g, a); return { type: 'fought', target: t }; }
function shootSafe(g, a, bot, t) { bot.equipBest('gun'); bot.shootAt(t); edgeGuard(g, a); return { type: 'shot', target: t }; }

// Speed-bridging: blocks go down just ahead of the feet.
function nearestRock(g, p) {
  const list = [...(g.map.teams ?? []).map((t) => ({ x: t.cx, z: t.cz })), ...g.map.diamonds, ...(g.map.emeralds ?? []), { x: g.map.centre.x, z: g.map.centre.z }];
  return list.reduce((b, c) => (Math.hypot(c.x - p.x, c.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? c : b));
}
function bridgeStep(g, a, bot, tx, tz, noPillar = false) {
  const p = a.body.pos, m = a.data.bwb;
  bot.turnTo(yawTo(tx - p.x, tz - p.z), 0.95, 0.45);
  bot.equipBest('block');
  const held = getItem(a.inv.heldId());
  const fy = Math.floor(p.y + 0.01) - 1;
  const dx = -Math.sin(a.yaw), dz = -Math.cos(a.yaw);
  if (a.body.onGround && held?.kind === 'block') {
    for (const k of [0, 0.3, 0.6, 0.9, 1.2]) {
      const cx = Math.floor(p.x + dx * k), cz = Math.floor(p.z + dz * k);
      if (!g.world.solidAt(cx, fy, cz) && g.placeBlock(a, cx, fy, cz, held.block)) { a.swing = 1; break; }
    }
  }
  const ax = Math.floor(p.x + dx * 0.9), az = Math.floor(p.z + dz * 0.9);
  const ok = g.world.solidAt(ax, fy, az);
  if (g.world.solidAt(ax, fy + 1, az)) {
    if (!g.world.solidAt(ax, fy + 2, az) && !g.world.solidAt(ax, fy + 3, az)) { a.input.forward = 0.72; if (a.body.onGround) a.input.jump = true; }
    else if (!noPillar) pillarStep(g, a, bot);
    else { a.input.strafe = 1; a.input.forward = 0.3; }
    bot.stuck = 0; bot.lastPos = { ...p };
    return;
  }
  const fast = BRIDGE_SPEED[bot.diffName] ?? 0.5;
  a.input.forward = ok ? fast : 0;
  a.input.sneak = !ok || !a.body.onGround || fast < 0.5;
  m.bridgeAt = g.tickN;
  if (a.body.collidedH && a.body.onGround) {
    a.input.jump = true;
    if (++m.push > 25) {
      for (const yy of [fy + 1, fy + 2]) if (g.canBreak(a, ax, yy, az)) { mineAt(g, a, bot, ax, yy, az); break; }
      m.push = 0;
    }
  } else m.push = Math.max(0, m.push - 1);
  bot.stuck = 0; bot.lastPos = { ...p };
}
function pillarStep(g, a, bot) {
  const p = a.body.pos, w = g.world;
  const x = Math.floor(p.x), z = Math.floor(p.z), y = Math.floor(p.y + 0.01);
  a.pitch += (1.45 - a.pitch) * 0.4;
  bot.stuck = 0; bot.lastPos = { ...p };
  if (w.solidAt(x, y + 2, z)) { if (g.canBreak(a, x, y + 2, z)) mineAt(g, a, bot, x, y + 2, z); return; }
  bot.equipBest('block');
  const held = getItem(a.inv.heldId());
  if (a.body.onGround) a.input.jump = true;
  else if (held?.kind === 'block' && a.body.vel.y > -0.2 && !w.solidAt(x, y - 1, z) && g.placeBlock(a, x, y - 1, z, held.block)) a.swing = 1;
}

// Walk there if we can, otherwise bridge (or tower up) toward it.
function travel(g, a, bot, x, y, z, key, near = 1.5) {
  const m = a.data.bwb, p = a.body.pos;
  // Watchdog: no real progress toward this target for 12 s means give up on
  // it for a while (the caller picks something else).
  m.prog ??= new Map();
  m.giveUp ??= new Map();
  if ((m.giveUp.get(key) ?? 0) > g.tickN) return null;
  const dist = Math.hypot(x - p.x, z - p.z) + Math.abs(y - p.y);
  const pr = m.prog.get(key);
  // (A trip paused for shopping or a fight restarts its clock when resumed.)
  if (!pr || g.tickN - pr.t > 60 * TPS || g.tickN - (pr.last ?? g.tickN) > 2 * TPS) m.prog.set(key, { best: dist, t: g.tickN, last: g.tickN });
  else if (dist < pr.best - 1.5) { pr.best = dist; pr.t = g.tickN; }
  else if (g.tickN - pr.t > 12 * TPS && dist > near + 1.5) { m.giveUp.set(key, g.tickN + 20 * TPS); m.prog.delete(key); m.reach.delete(key); return null; }
  { const q = m.prog.get(key); if (q) q.last = g.tickN; }
  if (m.prog.size > 16) m.prog.delete(m.prog.keys().next().value);
  const rr = reach(g, a, x, y, z, key);
  if (rr.ok) { m.pillaring = false; return { type: 'goto', x, y, z, near, sprint: true }; }
  const climb = p.y < y - 1.5 || (m.pillaring && (p.y < y - 0.9 || !a.body.onGround) && g.tickN - m.pillarT < 3);
  // Towering up got nowhere (rock overhead): bridge out from under it first.
  if (m.pillaring && p.y > (m.pillarBest ?? -1e9) + 0.5) { m.pillarBest = p.y; m.pillarProg = g.tickN; }
  if (m.pillaring && g.tickN - (m.pillarProg ?? g.tickN) > 60) { m.escapeUntil = g.tickN + 70; m.pillaring = false; m.pillarBest = -1e9; }
  if ((m.escapeUntil ?? 0) > g.tickN && hasBlocks(a)) {
    const c = nearestRock(g, p);
    const ex = p.x + (p.x - c.x) * 4, ez = p.z + (p.z - c.z) * 4;
    if (a.body.onGround) bridgeStep(g, a, bot, ex, ez, true);
    return { type: 'escape' };
  }
  if (hasBlocks(a) && climb) { if (!m.pillaring) { m.pillarBest = p.y; m.pillarProg = g.tickN; } m.pillaring = true; m.pillarT = g.tickN; pillarStep(g, a, bot); return { type: 'pillar' }; }
  m.pillaring = false;
  if (g.tickN - (m.bridgeAt ?? -99) > 30 && Math.hypot(rr.end.x - p.x, rr.end.z - p.z) > 1.6 && Math.abs(rr.end.y - p.y) < 3 && hasBlocks(a)) return { type: 'goto', x: rr.end.x, y: rr.end.y, z: rr.end.z, near: 0.9, sprint: true };
  if (hasBlocks(a) && a.body.onGround) { bridgeStep(g, a, bot, x, z); return { type: 'bridging' }; }
  if (hasBlocks(a)) return { type: 'bridging' };
  return null;
}

// Mining with real break times and the right tool.
function equipTool(a, id) {
  const tool = BLOCKS[id].tool;
  const inv = a.inv;
  let best = -1, tier = -2;
  if (tool) for (let i = 0; i < 36; i++) { const it = getItem(inv.slots[i]?.id); if (it?.kind === tool && (it.tier ?? 0) > tier) { tier = it.tier ?? 0; best = i; } }
  if (best < 0) return;
  if (best >= 9) { const tmp = inv.slots[8]; inv.slots[8] = inv.slots[best]; inv.slots[best] = tmp; best = 8; }
  if (inv.selected !== best) { inv.selected = best; inv.touch(); }
}
function mineAt(g, a, bot, x, y, z) {
  const m = a.data.bwb;
  const id = g.world.get(x, y, z);
  if (!id || !g.canBreak(a, x, y, z)) { m.mine = null; return false; }
  const k = ckey(x, y, z);
  equipTool(a, id);
  const haste = teamState(g, a.team)?.up.haste ?? 0;
  const dull = (a.data.bwe?.dull ?? 0) > g.tickN;
  let need = breakTicks(id, a.inv.heldId());
  need = Math.ceil(need / ((1 + 0.2 * haste) * (dull ? 0.3 : 1)));
  if (!m.mine || m.mine.k !== k) m.mine = { k, done: 0 };
  bot.lookAt(x + 0.5, y + 0.45, z + 0.5, 0.5);
  a.input.forward = 0; a.input.strafe = 0;
  a.swing = Math.max(a.swing, 0.7);
  if (++m.mine.done >= need) { g.breakBlock(a, x, y, z, true); m.mine = null; a.swing = 1; return true; }
  return false;
}
const eyeOf = (a) => ({ x: a.body.pos.x, y: a.body.pos.y + 1.55, z: a.body.pos.z });
const distTo = (e, x, y, z) => Math.hypot(x + 0.5 - e.x, y + 0.5 - e.y, z + 0.5 - e.z);

// Cells around a bed (layer 1, then layer 2), ordered so every cell touches
// an earlier block when placed.
function shellCells(isl, layers) {
  const y = TOP + 1;
  const bed = [[isl.bed.head[0], y, isl.bed.head[1]], [isl.bed.foot[0], y, isl.bed.foot[1]]];
  const seen = new Set(bed.map((c) => ckey(...c)));
  const out = [];
  let prev = bed;
  for (let L = 0; L < layers; L++) {
    const ring = [];
    for (const [x, yy, z] of prev) for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
      const c = [x + dx, yy + dy, z + dz];
      const k = ckey(...c);
      if (seen.has(k) || c[1] < y) continue;
      seen.add(k);
      ring.push(c);
    }
    ring.sort((p, q) => p[1] - q[1]);
    out.push(...ring);
    prev = ring;
  }
  return out;
}
function bedCovered(g, isl, layers) { return shellCells(isl, layers).every(([x, y, z]) => g.world.get(x, y, z) !== B.AIR || inNoBuild(g, x, y, z)); }
function touchesSolid(g, x, y, z) { return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => g.world.solidAt(x + dx, y + dy, z + dz)); }

function coverStep(g, a, bot, isl, layers) {
  const m = a.data.bwb;
  const cells = shellCells(isl, layers);
  const skip = new Set(cells.map((c) => ckey(...c)));
  m.bad ??= new Map();
  const target = cells.find(([x, y, z]) => g.world.get(x, y, z) === B.AIR && !inNoBuild(g, x, y, z) && touchesSolid(g, x, y, z) && !((m.bad.get(ckey(x, y, z)) ?? 0) > g.tickN));
  if (!target) return null;
  const [x, y, z] = target;
  const e = eyeOf(a);
  const p = a.body.pos, hw = a.body.hw + 0.05;
  const inside = x + 1 > p.x - hw && x < p.x + hw && z + 1 > p.z - hw && z < p.z + hw && y + 1 > p.y && y < p.y + a.body.h;
  const onCover = skip.has(ckey(Math.floor(p.x), Math.floor(p.y + 0.01) - 1, Math.floor(p.z))) || p.y > TOP + 1.5;
  if (distTo(e, x, y, z) > 4.2 || inside || onCover || skip.has(ckey(Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z)))) {
    // Stand somewhere close that isn't part of the cover.
    let best = null, bd = 1e9;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const sx = x + dx, sz = z + dz, sy = TOP + 1;
      const hd = Math.hypot(dx, dz);
      if (hd < 1.5 || hd > 3.2 || skip.has(ckey(sx, sy, sz)) || skip.has(ckey(sx, sy + 1, sz))) continue;
      if (!g.world.solidAt(sx, sy - 1, sz) || g.world.solidAt(sx, sy, sz) || g.world.solidAt(sx, sy + 1, sz)) continue;
      const dd = Math.hypot(sx + 0.5 - p.x, sz + 0.5 - p.z);
      if (dd < bd) { bd = dd; best = [sx, sy, sz]; }
    }
    if (!best) return null;
    return { type: 'goto', x: best[0] + 0.5, y: best[1], z: best[2] + 0.5, near: 0.6 };
  }
  // Layers like a player builds them: the strongest blocks right on the bed
  // (blast-proof stone, timber), softer ones (wool) on the outside.
  const innerSet = new Set(shellCells(isl, 1).map((c) => ckey(...c)));
  const inner = innerSet.has(ckey(x, y, z));
  let pick = -1, ps = 0;
  for (let i = 0; i < 9; i++) {
    const it = getItem(a.inv.slots[i]?.id);
    if (it?.kind !== 'block' || !BLOCKS[it.block].solid || BLOCKS[it.block].damage || it.block === B.TNT) continue;
    const h = Number.isFinite(BLOCKS[it.block].hardness) ? BLOCKS[it.block].hardness : 50;
    const sc = inner ? h + 1 : 100 - h;
    if (pick < 0 || sc > ps) { pick = i; ps = sc; }
  }
  if (pick >= 0) { if (a.inv.selected !== pick) { a.inv.selected = pick; a.inv.touch(); } } else bot.equipBest('block');
  bot.lookAt(x + 0.5, y + 0.5, z + 0.5, 0.5);
  const held = getItem(a.inv.heldId());
  if (held?.kind === 'block' && g.tickN >= (m.placeAt ?? 0)) {
    m.placeAt = g.tickN + 5;
    if (g.placeBlock(a, x, y, z, held.block)) { a.swing = 1; m.fails = 0; }
    else if (++m.fails > 6) { m.bad.set(ckey(x, y, z), g.tickN + 15 * TPS); m.fails = 0; }
  }
  return { type: 'cover' };
}

// Break into an enemy bed: mine whatever is between our eye and the bed.
function raidStep(g, a, bot, isl) {
  const m = a.data.bwb;
  const p = a.body.pos;
  const bx = (isl.bed.head[0] + isl.bed.foot[0]) / 2 + 0.5, bz = (isl.bed.head[1] + isl.bed.foot[1]) / 2 + 0.5;
  const dist = Math.hypot(bx - p.x, bz - p.z);
  if (dist > 4.2 || Math.abs(p.y - (TOP + 1)) > 2.2) return travel(g, a, bot, bx, TOP + 1, bz, `bed${isl.team}`, 1.8);
  const e = eyeOf(a);
  const targets = [isl.bed.head, isl.bed.foot].sort((c1, c2) => Math.hypot(c1[0] + 0.5 - p.x, c1[1] + 0.5 - p.z) - Math.hypot(c2[0] + 0.5 - p.x, c2[1] + 0.5 - p.z));
  for (const [cx, cz] of targets) {
    const ty = TOP + 1.3;
    const dx = cx + 0.5 - e.x, dy = ty - e.y, dz = cz + 0.5 - e.z;
    const len = Math.hypot(dx, dy, dz);
    const hit = g.world.raycast(e.x, e.y, e.z, dx / len, dy / len, dz / len, len + 0.6);
    if (!hit) continue;
    if (distTo(e, hit.x, hit.y, hit.z) > 4.5) break;
    if (g.canBreak(a, hit.x, hit.y, hit.z)) { mineAt(g, a, bot, hit.x, hit.y, hit.z); return { type: 'mining' }; }
  }
  // Blocked by something we can't break: try the top, then circle round.
  const top = [isl.bed.head[0], TOP + 2, isl.bed.head[1]];
  if (g.canBreak(a, ...top) && distTo(e, ...top) < 4.5) { mineAt(g, a, bot, ...top); return { type: 'mining' }; }
  if (g.tickN - (m.sideAt ?? -999) > 50) { m.side = ((m.side ?? 0) + 1) % 4; m.sideAt = g.tickN; }
  const [ox, oz] = [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]][m.side];
  return { type: 'goto', x: bx + ox, y: TOP + 1, z: bz + oz, near: 0.8, sprint: false };
}

// What the bot would buy next (affordable now), or null.
function botWant(g, a, m) {
  const k = botWish(g, a, m);
  return k && !buyProblem(g, a, k, true) ? k : null;
}
function botWish(g, a, m) {
  const inv = a.inv;
  const s = inv.count('silver'), gd = inv.count('gold'), em = inv.count('diamond'), dia = inv.count('coin');
  const gear = a.data.bwp;
  const blocks = blockCount(a);
  const sw = swordTier(a);
  const st = teamState(g, a.team);
  const wantBlocks = m.role === 'defender' ? 32 : 48;
  if (blocks < wantBlocks && s >= 4 && (blocks < 16 || s >= 14)) return 'fluff';
  if (sw < 1 && s >= 10) return 'stone_sword';
  if (gear.armor < 1 && s >= 48) return 'chain_armor';
  if ((m.role === 'defender' || m.role === 'solo') && st?.bed && a.inv.count(`block:${B.MOON}`) === 0 && !m.boughtMoon && gd >= 3 && gear.armor >= 1) return 'moon';
  // Defenders turn gold into strong bed blocks.
  if ((m.role === 'defender' || m.role === 'solo') && st?.bed && inv.count(`block:${B.TIMBER}`) === 0 && !m.boughtTimber && gd >= 3 && gear.armor >= 1) return 'timber';
  if (gear.pick < 0 && s >= 10 && m.role !== 'collector') return 'pickaxe';
  if (!gear.shears && s >= 20 && m.role === 'rusher') return 'shears';
  if (sw < 2 && gd >= 3) return 'iron_sword';
  if (gear.armor < 2 && gd >= 18) return 'iron_armor';
  if (inv.count('golden_apple') < 2 && gd >= 2) return 'golden_apple';
  if (a.food < 14 && inv.count('steak') < 2 && s >= 4) return 'steak';
  if (m.archer && !inv.slots.some((x) => getItem(x?.id)?.kind === 'bow') && gd >= 4) return 'bow';
  if (m.archer && inv.slots.some((x) => getItem(x?.id)?.kind === 'bow') && inv.count('arrow') < 8 && s >= 4) return 'arrows';
  if (gear.armor < 3 && em >= 18) return 'diamond_armor';
  if (sw < 3 && em >= 4) return 'diamond_sword';
  if (m.role === 'rusher' && s >= 48 && inv.count('fireball') < 1) return 'fireball';
  if (gear.pick === 0 && s >= 10 && m.role !== 'collector') return 'pickaxe';
  if (gear.pick === 1 && s >= 10 && m.role !== 'collector') return 'pickaxe';
  const order = [['forge', 0], ['heal', 0], ['prot', 0], ['sharp', 0], ['haste', 0], ['forge', 1], ['prot', 1], ['goldgen', 0], ['forge', 2], ['prot', 2], ['haste', 1], ['forge', 3], ['diagen', 0], ['prot', 3]];
  for (const [id, lvl] of order) {
    const u = resolveUpgrade(g, a.team, id);
    if (u.level === lvl && !u.maxed && dia >= u.price) return `up:${id}`;
  }
  if (dia >= 2 && (st?.traps.length ?? 3) < 1) return 'trap:snare';
  return null;
}

function botInit(g, a) {
  const mates = members(g, a.team).sort((p, q) => (p.id < q.id ? -1 : 1));
  const i = mates.indexOf(a);
  const size = mates.length;
  const role = size <= 1 ? 'solo' : ['defender', 'rusher', 'collector', 'rusher'][i % 4];
  return { role, reach: new Map(), push: 0, mine: null, archer: Math.random() < 0.35, seed: Math.floor(Math.random() * 40), collectUntil: 0, shopAt: 0, fails: 0, campUntil: (8 + Math.random() * 12) * TPS };
}

function pickTargetTeam(g, a, m) {
  const p = a.body.pos;
  const cands = g.data.teams.filter((t) => t.team !== a.team && !t.out);
  if (!cands.length) return null;
  const withBed = cands.filter((t) => t.bed);
  const list = withBed.length ? withBed : cands;
  if (m.target != null && list.some((t) => t.team === m.target)) return m.target;
  list.sort((t1, t2) => { const i1 = island(g, t1.team), i2 = island(g, t2.team); return Math.hypot(i1.cx - p.x, i1.cz - p.z) - Math.hypot(i2.cx - p.x, i2.cz - p.z); });
  m.target = list[Math.floor(Math.random() * Math.min(2, list.length))].team;
  return m.target;
}

function think(g, a, bot) {
  const d = g.data;
  if (!d || d.phase !== 'play') return { type: 'hold' };
  const m = a.data.bwb ??= botInit(g, a);
  const p = a.body.pos;
  const home = homeOf(g, a);
  const st = teamState(g, a.team);
  if (bot.unstick > 0 && nearVoid(g.world, p)) bot.unstick = 0;

  // Fights come first.
  const enemy = bot.nearestEnemy(32);
  const ed = enemy ? Math.hypot(enemy.body.pos.x - p.x, enemy.body.pos.z - p.z) : 1e9;
  const ep = enemy?.body.pos;
  const close = enemy && ed < 3.2 && Math.abs(ep.y - p.y) < 1.5;
  const enemyReach = enemy && (close || (ed < 16 && reach(g, a, ep.x, ep.y, ep.z, `e${enemy.id}`).ok));
  const provoked = enemy && enemy === a.lastHurtBy && g.tickN - a.lastHurtAt < 80;
  const bedP = home && { x: (home.bed.head[0] + home.bed.foot[0]) / 2 + 0.5, z: (home.bed.head[1] + home.bed.foot[1]) / 2 + 0.5 };
  const raider = st?.bed && enemy && Math.hypot(ep.x - bedP.x, ep.z - bedP.z) < 9 && Math.hypot(p.x - bedP.x, p.z - bedP.z) < 26;
  if (enemy && enemyReach && (ed < 7 || provoked || raider)) { m.mine = null; return fightSafe(g, a, bot, enemy); }
  // Hurt: eat a golden apple when nobody is right on us.
  if (a.hp < 9 && a.inv.count('golden_apple') > 0 && !(enemy && ed < 4)) {
    if (a.eating < 0 && bot.equipBest('food')) g.useItem(a, true);
    else if (a.eating >= 0) bot.equipBest('food');
    a.input.sneak = true;
    return { type: 'recover' };
  }
  const hasBow = a.inv.slots.some((s) => s && getItem(s.id)?.kind === 'bow') && a.inv.count('arrow') > 0;
  if (enemy && !enemyReach && hasBow && ed < 24 && bot.sees(enemy) && (g.tickN + m.seed) % 140 < 50) return shootSafe(g, a, bot, enemy);

  const atHome = atIsland(home, p);
  // Bouncing on a jump pad by accident: steer off it (toward our spawn, or
  // the middle when away from home).
  if (padBelow(g.world, p)) {
    const s = atHome ? home.spawn : C0(g);
    const d = Math.hypot(s.x - p.x, s.z - p.z) || 1;
    const look = { x: p.x + (s.x - p.x) / d * 4, y: p.y + 1.4, z: p.z + (s.z - p.z) / d * 4 };
    a.yaw = yawTo(look.x - p.x, look.z - p.z);
    a.input.forward = 1;
    return { type: 'hold', still: true, look };
  }
  // Up in our own base (loft, balcony, roof: jump pads bounce bots up
  // there): climb back down to the floor first, everything starts there.
  if (atHome && p.y > TOP + 4.5 && a.body.onGround && !m.pillaring) return { type: 'goto', x: home.spawn.x, y: TOP + 1, z: home.spawn.z, near: 1.2, sprint: true };
  // Shopping at our own trader.
  const want = atHome ? botWant(g, a, m) : null;
  if (want) {
    const tr = want.startsWith('up:') || want.startsWith('trap:') ? home.upgrades : home.shop;
    const sx = tr.x - Math.sin(tr.yaw) * 1.6, sz = tr.z - Math.cos(tr.yaw) * 1.6;
    if (Math.hypot(tr.x - p.x, tr.z - p.z) > 3.2) return { type: 'goto', x: sx, y: TOP + 1, z: sz, near: 0.9, sprint: true };
    bot.lookAt(tr.x, TOP + 2.4, tr.z, 0.3);
    // Shop like a player: browse a few seconds, then one buy every ~1-1.5 s.
    if (m.browseUntil == null) { m.browseUntil = g.tickN + 60 + Math.floor(Math.random() * 45); m.shopAt = m.browseUntil; }
    if (g.tickN >= m.shopAt) { m.shopAt = g.tickN + 20 + Math.floor(Math.random() * 12); { const ok = buy(g, a, want).ok; if (ok && want === 'moon') m.boughtMoon = true; if (ok && want === 'timber') m.boughtTimber = true; } }
    return { type: 'hold', still: true };
  }
  m.browseUntil = null;
  const blocks = blockCount(a);
  const silver = a.inv.count('silver');
  // Out of blocks away from home: head back.
  if (!atHome && blocks < 4 && (m.role !== 'collector' || d.t > 6 * MIN)) {
    const r = travel(g, a, bot, home.spawn.x, TOP + 1, home.spawn.z, 'home', 2);
    if (r) return r;
  }
  // Earning at the forge.
  const gear = a.data.bwp;
  const gold = a.inv.count('gold');
  const onTrip = m.midUntil && d.t < m.midUntil && blocks >= 12;
  const needMoney = atHome && !onTrip && (blocks < 16 || (m.role !== 'collector' && silver < 10 && blocks < 32 && d.t < 3 * MIN)
    || (gear.armor < 1 && silver < 24) || (m.role === 'defender' && (g.tickN + m.seed * 30) % (40 * TPS) < 12 * TPS && (gear.armor < 2 || gold < 12)));
  if (needMoney && g.tickN > m.collectUntil + 3 * TPS) m.collectUntil = g.tickN + (5 + Math.random() * 4) * TPS;
  if (atHome && g.tickN < m.collectUntil) {
    const f = home.forge;
    if (Math.hypot(f.x - p.x, f.z - p.z) > 0.6) return { type: 'goto', x: f.x, y: f.y, z: f.z, near: 0.3, sprint: true };
    return { type: 'hold', look: { x: f.x + home.dx * 6, y: TOP + 2, z: f.z + home.dz * 6 } };
  }
  let role = m.role;
  if ((role === 'defender' || role === 'collector') && !st?.bed) role = 'rusher';
  if (role === 'collector' && d.t > 7 * MIN) role = 'rusher';
  if (role === 'defender' && !d.teams.some((t) => t.team !== a.team && t.bed)) role = 'rusher';
  // Defenders with a safe bed go on Diamond runs now and then.
  if (role === 'defender' && d.t > 2 * MIN && gear.armor >= 1 && blocks >= 16 && Math.floor((d.t + m.seed * 20) / (45 * TPS)) % 2 === 1 && bedCovered(g, home, 1)) role = 'collector';
  // Cover our bed.
  if (st?.bed && (role === 'defender' || (role === 'solo' && !m.coveredOnce)) && atHome && blocks >= 4) {
    const layers = role === 'defender' ? (blocks > 40 ? 3 : blocks > 16 ? 2 : 1) : blocks > 24 ? 2 : 1;
    const r = coverStep(g, a, bot, home, layers);
    if (r) return r;
    if (role === 'solo') m.coveredOnce = true;
  }
  if (role === 'defender') {
    if (bedP) return { type: 'wander', center: { x: bedP.x - home.dx * 2, y: TOP + 1, z: bedP.z - home.dz * 2 }, radius: 3 };
  }
  if (role === 'collector') {
    const gens = g.map.diamonds;
    const gp = gens.reduce((b, x) => (Math.hypot(x.x - home.cx, x.z - home.cz) < Math.hypot(b.x - home.cx, b.z - home.cz) ? x : b));
    if (a.inv.count('gold') < 6) {
      if (Math.hypot(gp.x - p.x, gp.z - p.z) < 0.8 && Math.abs(gp.y - p.y) < 1.5) return { type: 'hold', look: { x: C0(g).x, y: TOP + 2, z: C0(g).z } };
      const r = travel(g, a, bot, gp.x, gp.y, gp.z, 'dia', 0.5);
      if (r) return r;
    }
    const r = travel(g, a, bot, home.spawn.x, TOP + 1, home.spawn.z, 'home', 2);
    if (r) return r;
  }
  // Rush: break the nearest bed, then hunt the rest.
  if (d.t < m.campUntil && role !== 'solo') return { type: 'wander', center: { x: home.spawn.x, y: TOP + 1, z: home.spawn.z }, radius: 3 };
  // Middle trips: every so often (and on a rusher's first push) go to the
  // middle island for diamonds, like players do, before heading out again.
  const ems = g.map.emeralds ?? [];
  if (ems.length && (blocks >= 14 || (m.midUntil && Math.hypot(C0(g).x - p.x, C0(g).z - p.z) < 14))) {
    if (m.midUntil == null) { m.midUntil = 0; m.nextMid = d.t + (role === 'defender' ? 1e9 : Math.random() * 50 * TPS + 1); }
    if (m.midUntil && d.t < m.midUntil && a.inv.count('diamond') < 4) {
      // Generators on their own islands: always the one closest to our base
      // (so each trip extends the same bridge). Middle ones: the closest.
      const c = C0(g), dc = Math.hypot(c.x - p.x, c.z - p.z);
      const own = ems.some((x) => Math.hypot(x.x - c.x, x.z - c.z) > 14);
      const ep2 = ems.reduce((b, x) => (own ? Math.hypot(x.x - home.cx, x.z - home.cz) < Math.hypot(b.x - home.cx, b.z - home.cz) : Math.hypot(x.x - p.x, x.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z)) ? x : b);
      if (Math.hypot(ep2.x - p.x, ep2.z - p.z) < 1 && Math.abs(ep2.y - p.y) < 1.5) return { type: 'hold', look: { x: ep2.x + 3, y: TOP + 2, z: ep2.z } };
      // Bridge straight in toward the middle (a diagonal bridge costs twice
      // the blocks), then walk across the middle island to the generator.
      if (dc > 12 && !own) {
        // Always the same line from our base, so each trip extends one bridge.
        const hd = Math.hypot(home.cx - c.x, home.cz - c.z) || 1;
        const ux = (home.cx - c.x) / hd, uz = (home.cz - c.z) / hd;
        const lx = c.x + ux * Math.max(9, Math.min(dc, hd - 8)), lz = c.z + uz * Math.max(9, Math.min(dc, hd - 8));
        if (Math.hypot(lx - p.x, lz - p.z) > 2.5 && dc > hd - 12) { const rl = travel(g, a, bot, lx, TOP + 1, lz, 'mline', 1.5); if (rl) return rl; }
        const r0 = travel(g, a, bot, c.x + ux * 9, TOP + 1, c.z + uz * 9, 'mrim', 2);
        if (r0) return r0;
      }
      const r = travel(g, a, bot, ep2.x, ep2.y, ep2.z, 'em', 0.6);
      if (r) return r;
      m.midUntil = 0;                           // can't get there: give up this trip
    } else if (m.midUntil && (d.t >= m.midUntil || a.inv.count('diamond') >= 4)) {
      m.midUntil = 0; m.nextMid = d.t + (90 + Math.random() * 90) * TPS;
    } else if (!m.midUntil && m.nextMid && d.t >= m.nextMid && role !== 'defender') {
      m.nextMid = 0; m.midUntil = d.t + 60 * TPS;
    }
  }
  const tt = pickTargetTeam(g, a, m);
  if (tt == null) return { type: 'wander', center: { x: home.cx, y: TOP + 1, z: home.cz }, radius: 4 };
  const tst = teamState(g, tt);
  if (tst?.bed && blocks >= 1) {
    const r = raidStep(g, a, bot, island(g, tt));
    if (r) return r;
  }
  if (tst?.bed && blocks < 1 && !atHome) {
    const r = travel(g, a, bot, home.spawn.x, TOP + 1, home.spawn.z, 'home', 2);
    if (r) return r;
  }
  const prey = enemy ?? bot.nearestEnemy(250) ?? players(g).find((o) => o.team === tt && o.alive && !o.spectator) ?? players(g).find((o) => o.team !== a.team && o.alive && !o.spectator);
  if (prey) {
    const pp = prey.body.pos;
    if (enemyReach && prey === enemy) return fightSafe(g, a, bot, prey);
    let r = travel(g, a, bot, pp.x, Math.max(pp.y, TOP - 4), pp.z, `p${prey.id}`, 1.5);
    if (!r) {
      // Can't get there straight: try the middle island as a stepping stone,
      // then home to restock.
      const c = C0(g);
      if (Math.hypot(c.x - p.x, c.z - p.z) > 6) r = travel(g, a, bot, c.x, TOP + 1, c.z, 'mid', 3);
      if (!r && !atHome) r = travel(g, a, bot, home.spawn.x, TOP + 1, home.spawn.z, 'home', 2);
    }
    if (r) return r;
  }
  a.input.sneak = nearVoid(g.world, p);
  return { type: 'hold', look: prey ? { x: prey.body.pos.x, y: prey.body.pos.y + 1.4, z: prey.body.pos.z } : null };
}
const C0 = (g) => g.map.centre;

// ------------------------------------------------------------ hud

function hudFor(g, a) {
  const d = g.data;
  if (!d) return null;
  const ev = TIMELINE[d.ev];
  const next = ev ? `${ev.name} <b>${fmt(ev.at - d.t)}</b>` : '<b>Overtime</b>';
  // Top bar: your placement, then one box per team with its players' faces
  // (greyed when out) and the bed status, then the next-event timer.
  const alive = d.teams.filter((t) => !t.out).length;
  const mine = d.teams.find((t) => t.team === a.team);
  const rank = mine && !mine.out ? alive : (mine?.place ?? alive + 1);
  const boxes = d.teams.map((t) => {
    const ms = members(g, t.team);
    const faces = ms.slice(0, 4).map((m) => `<img src="${faceIcon(m.name, m.look)}" class="${isOut(m) ? 'dead' : ''}">`).join('');
    const bed = t.out ? `<i class="bwb out">${ICON.close}</i>` : t.bed ? `<i class="bwb">${BED_SVG}</i>` : `<i class="bwb gone">${ms.filter((m) => !isOut(m)).length}</i>`;
    return `<div class="bwt${t.team === a.team ? ' me' : ''}${t.out ? ' out' : ''}" style="--tc:${teamCss(t.team)}"><div class="bwf n${Math.min(4, ms.length)}">${faces}</div>${bed}</div>`;
  }).join('');
  const objective = `<div class="bwbar"><div class="bwrank">#${rank}</div><div class="bwteams">${boxes}</div><div class="bwtime">${ev ? fmt(ev.at - d.t) : ICON.timer}</div></div><div class="bwnext">${next}</div>`;
  const bp = a.data.bwp ?? { finals: 0, beds: 0 };
  const rows = [
    `Next <span>${next}</span>`,
    ...d.teams.map((t) => {
      const n = members(g, t.team).filter((m) => !isOut(m)).length;
      const status = t.out ? '<b style="color:#ff6b5a">OUT</b>' : t.bed ? `<b style="color:#7cff8a">BED</b>` : `<b style="color:#ffd23f">${n} left</b>`;
      return `<span style="color:${teamCss(t.team)}"${t.team === a.team ? ' class="me"' : ''}>${teamName(t.team)}${t.team === a.team ? ' (you)' : ''}</span>${status}`;
    }),
    `Kills <b>${a.kills}</b>`,
    `Final kills <b>${bp.finals}</b>`,
    `Beds broken <b>${bp.beds}</b>`,
    `Map <b>${g.map.name}</b>`,
  ];
  return { objective, board: g.showBoard ? { title: 'BED WARS', rows } : null, rows };
}

// ------------------------------------------------------------ mode

export default {
  id: 'bedwars',
  name: 'Bed Wars',
  world: { size: [128, 80, 128], sky: 'day', fog: [90, 260] },
  players: 8,
  minPlayers: 2,
  refillBots: false,
  lobbyTime: 20,
  music: 'bedwars',
  rules: { build: true, breakAll: false, breakPlaced: true, pvp: true, fall: true, hunger: true, respawn: RESPAWN, dropOnDeath: false, keepInventory: true, armorSlots: true, hpBar: false, regen: true, lateJoin: false, killBadge: true, botParkour: false, friendlyFire: false, pets: false },

  generate(w, r, o = {}) {
    const game = o.game;
    const seed = o.seed ?? 0;
    // The modes: Solo 8x1, Doubles 8x2, Squads 4x4 (Trios was removed: an
    // old link or room asking for 3 plays Doubles).
    const forced = game?.opts?.map;
    const ts = Number(game?.opts?.teamSize);
    const size = [1, 2, 4].includes(ts) ? ts : 2;
    const pool = size <= 2 ? BW_MAPS_8 : BW_MAPS_4;
    const id = forced && BW_MAPS[forced] ? forced : pool[(seed >>> 3) % pool.length];
    const map = buildBedwarsMap(w, r, id);
    map.teamSize = size;
    this.players = map.teams.length * size;
    if (game && !game.bwHooks) {
      game.bwHooks = true;
      game.frameHooks.push((dt) => frame(game, dt));
      game.tickHooks.push(() => localTick(game));
    }
    return map;
  },

  teamName(g, team, plural) { return plural ? `${teamName(team)} Team` : teamName(team); },

  setup(g) {
    const map = g.map;
    const size = map.teamSize ?? 2;
    g.data = {
      phase: 'play', t: 0, ev: 0, seq: 0, shots: [], tnts: [], builds: [], size, started: false,
      tier: { gold: 1, diamond: 1 },
      teams: map.teams.map((t) => ({ team: t.team, bed: true, out: false, up: { sharp: 0, prot: 0, haste: 0, forge: 0, heal: 0, goldgen: 0, diagen: 0 }, traps: [], trapCd: 0 })),
      gens: [],
    };
    g.bwC = { teams: g.data.teams, gens: null };
    const d = g.data;
    for (const t of map.teams) {
      d.gens.push({ kind: 'forge', team: t.team, item: 'silver', pos: t.forge, timer: 20 });
      d.gens.push({ kind: 'forge', team: t.team, item: 'coin', pos: t.forge, timer: 3 * TPS });
      d.gens.push({ kind: 'forge', team: t.team, item: 'baseGold', pos: t.forge, timer: GEN.baseGold.every * TPS });
      d.gens.push({ kind: 'forge', team: t.team, item: 'baseDiamond', pos: t.forge, timer: GEN.baseDiamond.every * TPS });
    }
    // Map generators: the outer crystal islands make Gold, the middle makes Diamonds.
    for (const p of map.diamonds) d.gens.push({ kind: 'gold', pos: p, timer: GEN.gold.tiers[0] * TPS });
    for (const p of map.emeralds) d.gens.push({ kind: 'diamond', pos: p, timer: GEN.diamond.tiers[0] * TPS });
    for (const [x, y, z] of map.lobbyCells ?? []) if (g.world.get(x, y, z)) setBlock(g, x, y, z, B.AIR);
    // Teams: humans take the first slots (friends end up together), bots fill the rest.
    const list = players(g).sort((p, q) => Number(q.human) - Number(p.human));
    const T = map.teams.length;
    // A small room with no bots (two friends in a private room) must still have
    // two teams, or the round is "won" the moment it starts.
    const per = list.length > 1 ? Math.max(1, Math.min(size, Math.ceil(list.length / 2))) : size;
    list.forEach((a, i) => {
      const slot = i % (T * per);
      a.team = map.teams[Math.floor(slot / per) % T].team;
      a.data.bwp = { armor: 0, pick: -1, axe: -1, shears: false, beds: 0, finals: 0, out: false };
      a.data.bwb = null; a.data.bwe = null;
      a.maxHp = 20; a.hp = 20; a.alive = true; a.spectator = false; a.hidden = false; a.speedMul = 1;
      a.kills = 0; a.deaths = 0; a.score = 0;
      starterKit(g, a);
      const sp = island(g, a.team).spawn;
      g.teleport(a, sp.x + (Math.random() - 0.5) * 1.2, sp.y, sp.z + (Math.random() - 0.5) * 1.2, sp.yaw);
      a.body.canFly = false; a.body.flying = false;
      g.updateActor(a);
      if (a.human) g.title(a, `YOU ARE ${teamName(a.team).toUpperCase()}`, 'Protect your bed, break theirs. Shop at your traders (B)', 3.5, teamCss(a.team));
    });
    for (const st of d.teams) if (!members(g, st.team).length) teamOut(g, st.team);
    d.started = true;
    syncTeams(g);
    g.sound('go');
    for (const a of list) if (a.human) g.action(a, 'Stand on the forge to collect Silver and Gold · right-click a trader or press <b>B</b> to shop', 6);
  },

  // Host migration: g.data copies generically. Arrows and TNT in flight are
  // dropped (their visuals belong to the old host's numbering), the
  // client-side team copy points at the real state again and everyone gets
  // the team list once more.
  saveState(g) { return { data: packData(g, ['shots', 'tnts']) }; },
  loadState(g, s) {
    unpackData(g, s?.data);
    g.data.shots = []; g.data.tnts = [];
    g.data.builds ??= [];
    g.bwC = { ...(g.bwC ?? {}), teams: g.data.teams };
    syncTeams(g);
  },

  tick(g) {
    const d = g.data;
    if (!d || d.phase !== 'play') return;
    d.t++;
    gensTick(g);
    shotsTick(g);
    buildsTick(g);
    trapsTick(g);
    healTick(g);
    for (const a of players(g)) effectsTick(g, a);
    const ev = TIMELINE[d.ev];
    if (ev && d.t >= ev.at) { d.ev++; ev.run(g); }
    if (ev && ev.at - d.t === 60 * TPS) g.systemChat(`<b>${ev.name}</b> in 1 minute`);
    if (d.phase === 'play' && g.tickN % 10 === 0) checkWin(g);
  },

  hud: hudFor,

  isEnemy(g, a, b) { return (!g.data || g.data.phase === 'play') && a !== b && a.team !== b.team && b.alive && !b.spectator; },

  onHit(g, a, t, dmg, info = {}) {
    if (g.data?.phase !== 'play' || a.team === t.team) return false;
    if (info.melee && info.item?.kind === 'sword' && (info.item.tier ?? 0) >= 0) dmg += teamState(g, a.team)?.up.sharp ?? 0;
    // Bots are beatable: against people they miss some swings and hit a bit softer.
    if (info.melee && a.brain && t.human) {
      if (Math.random() < 0.22) return false;
      dmg *= 0.8;
    }
    return dmg;
  },

  // Bot hits push people about 2/3 as far, so they don't knock you off every time.
  meleeKnock(g, a, t) { return a.brain && t.human ? 0.65 : 1; },

  onDamage(g, t, dmg, cause) {
    if (['melee', 'arrow', 'gun', 'blast'].includes(cause)) dmg *= 1 - 0.04 * (teamState(g, t.team)?.up.prot ?? 0);
    return dmg;
  },

  onDeath(g, t, by, cause) {
    const d = g.data;
    if (!d || d.phase !== 'play' || !t.data.bwp) return { respawn: false };
    const killer = by && by !== t && by.team !== t.team ? by : null;
    // Dying on solid ground: everything you carried drops where you fell
    // (resources, blocks, bows, potions...), except the kit you always get
    // back (wooden sword, pickaxe / axe tier, shears, armour).
    const KEEP = new Set(['wood_sword', 'shears', ...PICKS, ...AXES]);
    if (cause !== 'void' && t.inv) {
      const p = t.body.pos;
      for (let i = 0; i < t.inv.slots.length; i++) {
        const s = t.inv.slots[i];
        if (!s || KEEP.has(s.id)) continue;
        g.spawnDrop(s.id, s.count, p.x, p.y + 1, p.z, { scatter: true });
        t.inv.slots[i] = null;
      }
      t.inv.touch?.();
    }
    // Knocked into the void: the killer takes your resources instead.
    if (killer && t.inv) {
      const got = [];
      for (const c of CURRENCIES) {
        const n = t.inv.count(c);
        if (!n) continue;
        t.inv.remove(c, n);
        if (killer.alive) { g.give(killer, c, n); got.push(`<b style="color:${CUR[c].color}">+${n} ${CUR[c].name}</b>`); }
      }
      if (got.length && killer.human) g.action(killer, got.join(' '), 2.5);
    }
    const bp = t.data.bwp;
    bp.pick = bp.pick > 0 ? bp.pick - 1 : bp.pick;
    bp.axe = bp.axe > 0 ? bp.axe - 1 : bp.axe;
    t.data.bwb && (t.data.bwb.mine = null);
    const final = !bedAlive(g, t.team);
    g.clearInventory(t);
    if (final) {
      bp.out = true;
      if (killer) { killer.data.bwp.finals++; killer.score += 15; }
      g.systemChat(`<b style="color:${teamCss(t.team)}">${esc(t.name)}</b> ${killer ? `was eliminated by <b style="color:${teamCss(killer.team)}">${esc(killer.name)}</b>` : 'is out'}. <b style="color:#ff6b5a">FINAL KILL!</b>`);
      if (t.human) g.title(t, 'ELIMINATED', 'Your bed is gone. Spectating', 3, '#ff6b5a');
      if (!members(g, t.team).some((m) => m !== t && !isOut(m))) teamOut(g, t.team);
      checkWin(g);
      return { respawn: false };
    }
    if (killer) killer.score += 5;
    return { respawn: RESPAWN };
  },

  spawnPoint(g, a) { const isl = island(g, a.team); return isl?.spawn ?? g.map.lobby; },
  joinSpawn(g) { return g.map.lobby; },

  onRespawn(g, a) {
    if (!a.data.bwp) return;
    starterKit(g, a);
    if (a.data.bwb) { a.data.bwb.mine = null; a.data.bwb.reach.clear(); a.data.bwb.target = null; }
  },

  onJoin(g, a) {
    if (g.data) {
      g.clearInventory(a);
      a.data.bwp = { armor: 0, pick: -1, axe: -1, shears: false, beds: 0, finals: 0, out: true };
      g.setSpectator(a, true);
      g.teleport(a, g.map.centre.x, TOP + 18, g.map.centre.z);
      syncTeams(g);
    }
  },

  onLeave(g, a) {
    const d = g.data;
    if (!d || d.phase !== 'play') return;
    if (a.data.bwp) a.data.bwp.out = true;
    if (!members(g, a.team).some((m) => m !== a && !isOut(m))) teamOut(g, a.team);
    checkWin(g);
  },

  canBuild(g, a, x, y, z) {
    if (g.data && g.data.phase !== 'play') return false;
    return !inNoBuild(g, x, y, z);
  },

  canBreak(g, a, x, y, z, id) {
    if (g.data && g.data.phase !== 'play') return false;
    if (id === B.BED) {
      const t = bedTeamAt(g, x, y, z);
      if (t === a.team) {
        if (a === g.me && performance.now() - (g.bwWarn ?? 0) > 1500) { g.bwWarn = performance.now(); g.hud.showAction('<b style="color:#ff6b5a">You can\'t break your own bed!</b>', 1.5); }
        return false;
      }
      return t >= 0;
    }
    return g.world.isPlaced(x, y, z);
  },

  onPlace(g, a, x, y, z, id) {
    if (id !== B.TNT || g.role === 'client' || !g.data) return;
    setBlock(g, x, y, z, B.AIR);
    const t = { id: ++g.data.seq, x, y, z, by: a.id, fuse: 3 * TPS };
    g.data.tnts.push(t);
    g.fxAll({ k: 'bw_tnt', id: t.id, x, y, z });
    g.sound('fuse', { x, y, z });
  },

  onBreak(g, a, x, y, z, id) {
    if (id !== B.BED || !g.data) return;
    const t = bedTeamAt(g, x, y, z);
    if (t >= 0) breakBed(g, t, a);
  },

  dropOf(g, id) { return id === B.BED || id === B.TNT ? 0 : undefined; },

  onUse(g, a, it) {
    const kinds = ['fireball', 'ender_pearl', 'bridge_egg', 'popup_tower'];
    if (it.kind !== 'bow' && !kinds.includes(it.id)) return false;
    if (g.data && g.data.phase !== 'play') return true;
    if (it.kind === 'bow' && a.inv.count('arrow') <= 0) { if (a === g.me) g.hud.showAction?.('<b>No arrows</b>', 1); return true; }
    if (it.kind === 'bow' && a === g.me) {
      if (!a.data.draw && g.tickN - (a.data.useAt ?? -99) >= 4) a.data.draw = { t: g.tickN, item: it.id, slot: a.inv.selected };
      return true;
    }
    a.data.useAt ??= -99;
    if (g.tickN - a.data.useAt < (it.kind === 'bow' ? BOW_CD + 12 : 10)) return true;
    a.data.useAt = g.tickN;
    if (it.kind === 'bow') a.inv.remove('arrow', 1);
    else a.inv.removeAt(a.inv.selected, 1);
    a.swing = 1;
    const what = it.kind === 'bow' ? 'bow' : it.id;
    if (g.role === 'client') { g.net.send({ t: 'act', kind: 'bw_use', what, item: it.id, yaw: a.yaw, pitch: a.pitch }); return true; }
    useWhat(g, a, what, it, a.yaw, a.pitch, null);
    return true;
  },

  onAction(g, a, m) {
    if (m.kind === 'bw_buy') { if (typeof m.id === 'string') buy(g, a, m.id); return; }
    if (m.kind !== 'bw_use' || g.data?.phase !== 'play' || !a.alive) return;
    a.data.useAt ??= -99;
    if (g.tickN - a.data.useAt < 5) return;
    a.data.useAt = g.tickN;
    useWhat(g, a, m.what, getItem(m.item), +m.yaw || 0, +m.pitch || 0, m.charge);
  },

  onClientMessage(g, m) {
    if (m.t !== 'bw_ammo') return;
    const it = getItem(m.id);
    if (!it) return;
    g.me.ammo[m.id] = it.mag;
    g.me.reserve ??= {};
    g.me.reserve[m.id] = it.reserve ?? it.mag * 3;
  },

  onFx,

  interactHint(g, a, hit) {
    if (hit.id !== B.BARRIER) return null;
    for (const t of g.map.teams ?? []) for (const kind of ['shop', 'upgrades']) {
      const [x, y, z] = t[kind].cell;
      if (hit.x === x && hit.z === z && (hit.y === y || hit.y === y + 1)) return t.team === a.team ? (kind === 'shop' ? 'open item shop' : 'open team upgrades') : null;
    }
    return null;
  },

  onInteract(g, a, hit) {
    if (hit.id !== B.BARRIER) return false;
    for (const t of g.map.teams ?? []) for (const kind of ['shop', 'upgrades']) {
      const [x, y, z] = t[kind].cell;
      if (hit.x === x && hit.z === z && (hit.y === y || hit.y === y + 1)) {
        if (t.team !== a.team) { g.hud.showAction(`<b>That's the ${teamName(t.team)} trader.</b> Use the one on your island`, 2); return true; }
        openTrader(g, kind);
        return true;
      }
    }
    return false;
  },

  shop: shopMenu,
  botThink: think,

  dispose(g) {
    const V = g.bwV;
    if (V) g.fx?.remove(V.group);
    g.bwV = null;
  },
};

function useWhat(g, a, what, it, yaw, pitch, charge) {
  if (what === 'bow') {
    if (a.brain) {
      const wob = BOT_BOW_WOBBLE[a.brain.diffName] ?? 0.05;
      launch(g, a, yaw + (Math.random() - 0.5) * wob * 2, pitch + (Math.random() - 0.5) * wob * 1.4, 'arrow', { ...bowShot(it, 0.8), speed: 1 });
    } else launch(g, a, yaw, pitch, 'arrow', bowShot(it, Math.max(0.15, Math.min(1, +charge || 1))));
  } else if (what === 'fireball') launch(g, a, yaw, pitch, 'fireball');
  else if (what === 'ender_pearl') launch(g, a, yaw, pitch, 'pearl');
  else if (what === 'bridge_egg') deploy(g, a, 'bridge', yaw);
  else if (what === 'popup_tower') deploy(g, a, 'tower', yaw);
}
