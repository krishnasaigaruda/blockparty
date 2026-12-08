// CAPTURE THE FLAG: Red vs Blue (up to 8v8) on one of five mirrored maps in
// ./maps/ctf (Brightwater Crossing, Vinewood Temples, Twin Crowns, Neon
// Heights, Coral Lagoon), picked from the seed or forced with opts.map. Each
// map gives its flag stands (inside a walled fort), spawn halls, lanes and
// the half line; nothing here assumes one layout.
//
// Walk over the enemy flag to take it, bring it to your own dais while your
// flag is home to score. Carriers glow, move slower and can't sprint-jump far.
// Dropped flags wait 15 s, then go home; touching your own dropped flag
// returns it at once. First to 3 captures, or the most after 8 minutes, wins
// (a tie goes to sudden-death overtime). Kits rotate every life like Team War
// (rifle / SMG / shotgun / marksman) plus a sidearm and a sword.
import * as THREE from 'three';
import { ICON } from '../ui/icons.js';
import { B } from '../engine/world/blocks.js';
import { ITEMS, getItem } from '../engine/game/items.js';
import { GUNS } from '../engine/game/guns.js';
import { esc } from '../game/hud.js';
import { TPS, TEAMS } from '../game/runtime.js';
import { glowTexture } from '../engine/render/models.js';
import CTF_MAPS from './maps/ctf/index.js';
import { pickMap } from './maps/arena.js';
import { packData, unpackData } from '../game/migrate.js';   // host migration
import { rankGun, gunCards, gunLock, lvlOf } from './rankguns.js';
import { EXTRA_KITS } from './kitlist.js';   // 36 more kits, unlocked by level   // guns by player level, like Infection

const W = 128, D = 80, H = 48;
const GY = 12;                 // field ground block (stand at GY + 1)
const BP = GY + 2;             // fort plateau block (stand at BP + 1)
const RED = 0, BLUE = 1;
const PREP = 10 * TPS;   // build time: wall your flag in with weak blocks
const BUILD_R = 9;       // blocks may only go this close to your own flag
const WALL_BLOCKS = 64;  // a full stack of weak (fast to break) blocks in every kit
const ROUND = 8 * 60 * TPS;
const OVERTIME = 3 * 60 * TPS;
const WIN = 3;
const RESPAWN = 5 * TPS;
const PROTECT = 3 * TPS;
const DROP_TIME = 15 * TPS;
const CARRIER_SPEED = 0.86;
const TEAM_NAME = ['Red', 'Blue'];
const TEAM_RGB = [[255, 96, 84], [86, 146, 255]];
const TEAM_HEX = [0xff4b4b, 0x3f7bff];

const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const other = (t) => (t === RED ? BLUE : RED);
const fmt = (ticks) => { const s = Math.max(0, Math.ceil(ticks / TPS)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const flagSvg = (color, size = 16) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" style="vertical-align:-3px"><rect x="2" y="1" width="2" height="14" rx="1" fill="#2a1a10"/><path d="M4 2h9.5l-2.6 3.2 2.6 3.3H4z" fill="${color}" stroke="#0c0826" stroke-width="1.2" stroke-linejoin="round"/></svg>`;

// ------------------------------------------------------------ kits & guns

const KITS = {
  rifleman: { name: 'Rifleman', cls: ['ar', 'lmg'], fallback: 'rifle', hp: 20, speed: 1, armor: [null, 'leather_chestplate', null, null], tag: 'AUTO RIFLE', desc: 'Steady auto rifle for any range', rarity: 'common' },
  runner: { name: 'Runner', cls: ['smg'], fallback: 'blaster', hp: 18, speed: 1.12, armor: null, tag: 'FAST + SMG', desc: 'Runs 12% faster with a buzzing SMG, made for flag runs', rarity: 'rare' },
  breacher: { name: 'Breacher', cls: ['shotgun'], fallback: 'shotgun', hp: 22, speed: 1, armor: [null, 'chain_chestplate', null, null], tag: 'SHOTGUN + ARMOR', desc: 'Shotgun and armor for clearing a fort', rarity: 'epic' },
  marksman: { name: 'Marksman', cls: ['dmr', 'sniper'], fallback: 'sniper', hp: 18, speed: 1, armor: null, tag: 'LONG RANGE', desc: 'Scoped rifle to cover the field from the walls', rarity: 'legendary' },
};
const ORDER = ['rifleman', 'runner', 'breacher', 'marksman'];
// The four first kits own the gun picks: every other kit carries the gun
// picked for the first kit of its kind (Guns tab).
const BASE = ['rifleman', 'runner', 'breacher', 'marksman'];
const BASE_OF = { rifle: 'rifleman', smg: 'runner', shotgun: 'breacher', sniper: 'marksman' };
Object.assign(KITS.rifleman, { base: 'rifle' }); Object.assign(KITS.runner, { base: 'smg' }); Object.assign(KITS.breacher, { base: 'shotgun' }); Object.assign(KITS.marksman, { base: 'sniper' });
const CLS = { rifle: [['ar', 'lmg'], 'rifle'], smg: [['smg'], 'blaster'], shotgun: [['shotgun'], 'shotgun'], sniper: [['dmr', 'sniper'], 'sniper'] };
for (const k of EXTRA_KITS) {
  const base = k.melee ? 'smg' : k.base;
  KITS[k.id] = { name: k.name, base, cls: CLS[base][0], fallback: CLS[base][1], melee: k.melee, hp: k.hp, speed: k.speed, armor: k.armor, extra: k.extra, level: k.level, tag: k.tag, desc: k.desc, rarity: k.rarity };
  ORDER.push(k.id);
}
const prefKey = (kitId) => BASE_OF[KITS[kitId]?.base] ?? 'rifleman';
const kitOpen = (g, a, id) => (KITS[id]?.level ?? 1) <= lvlOf(g, a);
const kitLockMsg = (id) => `Reach level ${KITS[id].level} to unlock the ${KITS[id].name} kit`;
const peekNext = (g, a) => { for (let n = 1; n <= ORDER.length; n++) { const id = ORDER[((a.data.kitIdx ?? 0) + n) % ORDER.length]; if (kitOpen(g, a, id)) return id; } return 'rifleman'; };
// Bots: the kinds of kit that suit their job.
const BOT_BASES = { attack: ['smg', 'rifle', 'shotgun'], defend: ['sniper', 'rifle', 'shotgun'], escort: ['rifle', 'shotgun', 'smg'] };
const MELEE = 'iron_sword';

const gunCache = new Map();
function gunsOf(classes) {
  const key = classes.join();
  if (!gunCache.has(key)) gunCache.set(key, GUNS.filter((g) => !g.special && classes.includes(g.cls) && ITEMS[g.id]?.kind === 'gun').sort((a, b) => (a.level ?? 0) - (b.level ?? 0)).map((g) => g.id));
  return gunCache.get(key);
}
// Guns by level (see rankguns.js): the player's own pick for the kit when
// their level allows it, else one of the best guns they have unlocked. Bots
// get guns that match their own level.
function gunFor(g, a, kitId, life) {
  const kit = KITS[kitId] ?? KITS.rifleman;
  const list = gunsOf(kit.cls);
  if (!list.length) return ITEMS[kit.fallback] ? kit.fallback : 'pistol_pip';
  return rankGun(g, a, list, life, a.data.gunPref?.[prefKey(kitId)]);
}
function sideFor(g, a, life) {
  const list = gunsOf(['pistol']);
  return list.length ? rankGun(g, a, list, life, a.data.gunPref?.side) : 'pistol_pip';
}
const kitOfGun = (id) => BASE.find((k) => gunsOf(KITS[k].cls).includes(id)) ?? null;

// A gun picked in the Guns or Sidearms tab (or 'rotate' to go back to the
// best unlocked ones). Locked guns are refused with the level they need.
function pickGun(g, a, tab, id) {
  const prefs = (a.data.gunPref ??= {});
  let key;
  if (id === 'rotate') {
    if (tab === 'side') prefs.side = null; else for (const k of BASE) prefs[k] = null;
    key = tab === 'side' ? 'side' : prefKey(a.data.kit);
  } else {
    key = tab === 'side' ? (gunsOf(['pistol']).includes(id) ? 'side' : null) : kitOfGun(id);
    if (!key) return false;
    const lock = gunLock(g, a, id);
    if (lock) return { ok: false, msg: lock };
    prefs[key] = id;
  }
  if (g.role === 'client') { g.net.send({ t: 'act', kind: 'ctf_gun', tab, gun: id }); return id === 'rotate' ? 'Best unlocked guns' : `${getItem(id)?.name ?? id} picked`; }
  // Swap in now when the kit in hand carries that gun.
  const sw = key === 'side' || key === prefKey(a.data.kit) ? prepKit(g, a, true) : false;
  if (typeof sw === 'string') return sw;
  const name = id === 'rotate' ? 'Best unlocked guns' : getItem(id)?.name ?? id;
  return sw ? `${name} equipped` : `${name} from your next life`;
}

// ------------------------------------------------------------ the map
// Maps live in ./maps/ctf (picked from the seed; game.opts.map forces one).
// Each gives flagHome, teamSpawns, lanes, posts, halls, bases and mid.

const FALLBACK_HOME = [{ x: 13, y: BP + 1.5, z: 40 }, { x: W - 13, y: BP + 1.5, z: 40 }];
const FH = (g) => g?.map?.flagHome ?? FALLBACK_HOME;
const MID = (g) => g?.map?.mid ?? W / 2;

// ------------------------------------------------------------ rules helpers

function players(g) { return [...g.actors.values()].filter((a) => a.kind !== 'mob'); }
const teamCount = (g, t) => players(g).filter((a) => a.team === t).length;
const live = (a) => a && a.alive && !a.spectator;
const protectedNow = (g, a) => (a.data.prot ?? 0) > g.tickN;

function inBase(g, team, p) {
  const r = g.map?.bases?.[team];
  return !!r && p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y >= r.y;
}
function inSpawnHall(g, team, p) {
  for (const r of g.map?.halls?.[team] ?? []) if (p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y >= r.y0 && p.y < r.y1) return true;
  return false;
}

function carrying(g, a) {
  const d = g.data;
  if (!d?.flags) return null;
  for (const f of d.flags) if (f.state === 'carried' && f.carrier === a.id) return f;
  return null;
}

function refreshSpeed(g, a) {
  const k = KITS[a.data.kit] ?? KITS.rifleman;
  a.speedMul = k.speed * (carrying(g, a) ? CARRIER_SPEED : 1);
  g.syncMe(a);
}

function applyKit(g, a, kitId) {
  const k = KITS[kitId] ?? KITS.rifleman;
  a.data.kit = kitId;
  a.data.life = (a.data.life ?? 0) + 1;
  const life = a.data.life;
  const slots = [{ id: gunFor(g, a, kitId, life), count: 1 }, { id: sideFor(g, a, life), count: 1 }, { id: k.melee && ITEMS[k.melee] ? k.melee : MELEE, count: 1 }, { id: 'golden_apple', count: 1 }, { id: `block:${B.FLUFF + (a.team === RED ? 0 : 1)}`, count: WALL_BLOCKS }];
  for (const e of k.extra ?? []) if (ITEMS[e.id]) slots.push({ ...e });
  const armor = (k.armor ?? [null, null, null, null]).map((id) => (id && ITEMS[id] ? { id, count: 1 } : null));
  g.setInventory(a, slots, armor);
  a.maxHp = k.hp; a.hp = k.hp;
  a.ammo = {}; a.reserve = {}; a.reload = 0; a.gunCd = 0;
  if (a.peer) g.sendTo(a, { t: 'ctf_ammo' });
  refreshSpeed(g, a);
}

// A picked kit swaps in right away, in the countdown or mid-game (same life,
// so the guns don't skip ahead, and wall blocks already used stay used).
// `gun`: a new gun was picked for the kit in hand, so swap even when the
// kit stays the same.
function prepKit(g, a, gun = false) {
  const kit = a.data.kitPref ?? (gun ? a.data.kit : null);
  const ph = g.data?.phase;
  if ((ph !== 'prep' && ph !== 'play') || !a.alive || a.spectator || !kit || (kit === a.data.kit && !gun)) return false;
  // Mid-game: once every 10 seconds, health kept as a share (no free heal), not while carrying a flag.
  const mid = ph === 'play';
  if (mid) {
    if (carrying(g, a)) return 'Drop the flag before switching kits';
    const wait = (a.data.kitSwapAt ?? -1e9) + 10 * TPS - g.tickN;
    if (wait > 0) return `Wait ${Math.ceil(wait / TPS)}s to switch kits again`;
    a.data.kitSwapAt = g.tickN;
  }
  const hpShare = a.maxHp ? a.hp / a.maxHp : 1;
  const bi = a.inv.slots.findIndex((x) => x?.id?.startsWith?.('block:'));
  const left = bi >= 0 ? a.inv.slots[bi].count : 0;
  a.data.life = Math.max(0, (a.data.life ?? 1) - 1);
  applyKit(g, a, kit);
  if (mid) { a.hp = Math.max(1, Math.round(a.maxHp * hpShare)); g.syncMe(a); }
  const nb = a.inv.slots.findIndex((x) => x?.id?.startsWith?.('block:'));
  if (nb >= 0) { if (left > 0) a.inv.slots[nb].count = left; else a.inv.slots[nb] = null; a.inv.touch(); g.sendInv(a); }   // no free wall blocks
  return true;
}

function nextKit(g, a) {
  if (a.data.kitPref && KITS[a.data.kitPref] && kitOpen(g, a, a.data.kitPref)) return a.data.kitPref;
  let id;
  if (a.human) { id = peekNext(g, a); a.data.kitIdx = ORDER.indexOf(id); }
  else {
    // Bots: any kit their level allows that suits their job.
    const bases = BOT_BASES[a.data.ctf?.role ?? 'attack'] ?? BOT_BASES.attack;
    const list = ORDER.filter((k) => kitOpen(g, a, k) && bases.includes(KITS[k].base));
    id = list[Math.floor(Math.random() * list.length)] ?? 'rifleman';
  }
  // Bots: at most two marksmen per team.
  if (!a.human && KITS[id].base === 'sniper' && players(g).filter((o) => o !== a && o.team === a.team && KITS[o.data.kit]?.base === 'sniper').length >= 2) id = 'rifleman';
  return id;
}

function spawnFor(g, a) {
  const list = g.map.teamSpawns[a.team === BLUE ? BLUE : RED];
  return list[Math.floor(Math.random() * list.length)];
}

function protect(g, a) {
  a.data.prot = g.tickN + PROTECT;
  const c = TEAM_RGB[a.team === BLUE ? BLUE : RED];
  g.fxAll({ k: 'burst', x: a.body.pos.x, y: a.body.pos.y + 1, z: a.body.pos.z, rgb: c, n: 18, o: { spread: 0.5, speed: 2 } });
}

// A visual/sound event for one player only.
function fxTo(g, a, fx) {
  if (a === g.me) g.playFx(fx);
  else if (a.peer && g.net) g.net.send(a.peer, { t: 'fx', fx });
}

function feed(g, html) { g.fxAll({ k: 'kill', html }); }
const nameHtml = (a) => `<b style="color:${TEAMS[a.team]?.css ?? '#fff'}">${esc(a.name)}</b>`;
const flagHtml = (t) => `<b style="color:${TEAMS[t].css}">${flagSvg(TEAMS[t].css, 15)} ${TEAM_NAME[t].toUpperCase()}</b>`;

// Tell each team something different (titles, sounds).
function announce(g, perTeam) {
  for (const a of players(g)) {
    if (!a.human) continue;
    const m = perTeam(a);
    if (!m) continue;
    if (m.title) fxTo(g, a, { k: 'title', to: a.id, main: m.title, sub: m.sub ?? '', sec: m.sec ?? 2.6, color: m.color ?? '#fff' });
    if (m.sound) fxTo(g, a, { k: 'sound', name: m.sound });
  }
}

// ------------------------------------------------------------ flags (host)

function newFlags(g) {
  return [RED, BLUE].map((t) => ({ team: t, state: 'home', x: FH(g)[t].x, y: FH(g)[t].y, z: FH(g)[t].z, carrier: null, dropLeft: 0 }));
}

function touching(p, f) {
  return Math.hypot(p.x - f.x, p.z - f.z) < 1.3 && p.y > f.y - 1.9 && p.y < f.y + 1.7;
}

function takeFlag(g, f, a) {
  const d = g.data;
  const was = f.state;
  f.state = 'carried'; f.carrier = a.id; f.dropLeft = 0;
  a.data.prot = 0;
  a.data.takes = (a.data.takes ?? 0) + 1;
  a.score = (a.score ?? 0) + 5;
  refreshSpeed(g, a);
  d.dirty = true;
  const enemyName = TEAM_NAME[a.team].toUpperCase();
  feed(g, `${nameHtml(a)} <i>${was === 'home' ? 'took' : 'picked up'}</i> ${flagHtml(f.team)}`);
  announce(g, (p) => {
    if (p === a) return { title: 'YOU HAVE THE FLAG!', sub: 'Bring it to your flag stand', color: TEAMS[f.team].css, sound: 'levelup' };
    if (p.team === f.team) return { title: `${enemyName} HAS YOUR FLAG!`, sub: `Stop ${esc(a.name)} before they score`, color: TEAMS[a.team].css, sound: 'deny' };
    return { title: 'WE HAVE THE FLAG!', sub: `Cover ${esc(a.name)} on the way home`, color: TEAMS[a.team].css, sound: 'ding' };
  });
  if (a.brain && Math.random() < 0.3) g.chat(a, ['got it!!', 'flag secured', 'cover me', 'running home'][Math.floor(Math.random() * 4)]);
}

function dropFlag(g, f, c, cause) {
  const d = g.data;
  f.carrier = null;
  if (c) refreshSpeed(g, c);
  let p = c?.body.pos;
  if (c && !(c.body.onGround || c.body.inWater) && c.data.ctfGround) p = c.data.ctfGround;
  if (!p || cause === 'void' || p.y < (g.map?.lowY ?? GY - 6)) { returnFlag(g, f, null); return; }
  f.state = 'dropped';
  f.x = p.x; f.y = p.y; f.z = p.z;
  f.dropLeft = DROP_TIME;
  d.dirty = true;
  feed(g, `${flagHtml(f.team)} <i>flag dropped</i>${c ? ` by ${nameHtml(c)}` : ''}`);
  g.fxAll({ k: 'callout', html: `<b style="color:${TEAMS[f.team].css}">${TEAM_NAME[f.team].toUpperCase()} FLAG</b> <i>dropped!</i>` });
  announce(g, (p2) => (p2.team === f.team ? { sound: 'pop' } : { sound: 'deny' }));
}

function returnFlag(g, f, by) {
  const d = g.data;
  const home = FH(g)[f.team];
  f.state = 'home'; f.carrier = null; f.dropLeft = 0;
  f.x = home.x; f.y = home.y; f.z = home.z;
  d.dirty = true;
  if (by) {
    by.score = (by.score ?? 0) + 10;
    by.data.returns = (by.data.returns ?? 0) + 1;
    feed(g, `${nameHtml(by)} <i>returned</i> ${flagHtml(f.team)}`);
    g.fxAll({ k: 'callout', html: `${nameHtml(by)} <i>returned the</i> <b style="color:${TEAMS[f.team].css}">${TEAM_NAME[f.team].toUpperCase()} FLAG</b>` });
  } else {
    feed(g, `${flagHtml(f.team)} <i>flag returned to base</i>`);
    g.fxAll({ k: 'callout', html: `<b style="color:${TEAMS[f.team].css}">${TEAM_NAME[f.team].toUpperCase()} FLAG</b> <i>is back home</i>` });
  }
  g.fxAll({ k: 'burst', x: home.x, y: home.y + 1.5, z: home.z, rgb: TEAM_RGB[f.team], n: 26, o: { spread: 0.7, speed: 3 } });
  announce(g, (p) => ({ sound: p.team === f.team ? 'ding' : 'pop' }));
}

function capture(g, f, a) {
  const d = g.data;
  d.score[a.team]++;
  a.score = (a.score ?? 0) + 30;
  a.data.caps = (a.data.caps ?? 0) + 1;
  returnFlagQuiet(g, f);
  refreshSpeed(g, a);
  d.dirty = true;
  const t = a.team, name = TEAM_NAME[t].toUpperCase();
  const home = FH(g)[t];
  feed(g, `${nameHtml(a)} <i>captured</i> ${flagHtml(f.team)}`);
  for (let i = 0; i < 3; i++) g.fxAll({ k: 'burst', x: home.x, y: home.y + 1 + i, z: home.z, rgb: i === 1 ? [255, 230, 120] : TEAM_RGB[t], n: 30, o: { spread: 1.2, speed: 5 } });
  announce(g, (p) => ({
    title: p.team === t ? `${name} SCORES!` : `${name} SCORES`,
    sub: `${esc(a.name)} captured the flag · Red ${d.score[RED]} - ${d.score[BLUE]} Blue`,
    color: TEAMS[t].css, sec: 3, sound: p.team === t ? 'levelup' : 'lose',
  }));
  if (a.brain && Math.random() < 0.5) g.chat(a, ['GG EZ CAP', 'scored!!', 'lets gooo', 'one more'][Math.floor(Math.random() * 4)]);
  if (d.score[t] >= WIN || d.overtime) finish(g, t);
}
function returnFlagQuiet(g, f) {
  const home = FH(g)[f.team];
  f.state = 'home'; f.carrier = null; f.dropLeft = 0;
  f.x = home.x; f.y = home.y; f.z = home.z;
}

function syncFlags(g) {
  const d = g.data;
  g.fxAll({ k: 'ctf', f: d.flags.map((f) => [f.state, +f.x.toFixed(2), +f.y.toFixed(2), +f.z.toFixed(2), f.carrier, Math.ceil(f.dropLeft / TPS)]), s: d.score });
  d.dirty = false;
}

function finish(g, winner) {
  const d = g.data;
  if (d.phase === 'over') return;
  d.phase = 'over';
  const all = players(g);
  const name = winner === RED ? 'RED' : winner === BLUE ? 'BLUE' : null;
  if (name) g.fxAll({ k: 'callout', html: `<b style="color:${TEAMS[winner].css}">${name} TEAM</b> <i>wins Capture the Flag!</i>` });
  syncFlags(g);
  g.end({
    winners: winner == null ? [] : all.filter((a) => a.team === winner),
    winTitle: 'VICTORY!',
    loseTitle: winner == null ? 'DRAW' : `${name} TEAM WINS`,
    text: `Captures: Red ${d.score[RED]} - ${d.score[BLUE]} Blue`,
  });
}

// ------------------------------------------------------------ visuals (every machine)

const viewStates = new WeakMap();
const CLOTH_W = 1.3, CLOTH_H = 0.86, POLE_H = 2.75;

// Our own banner art: team cloth with a swallowtail, a stitched hem and the
// team crest (Red: a flame, Blue: a wave crest).
const CRESTS = [
  ['....#.....', '....##....', '...###....', '...####.#.', '..#####.#.', '..######..', '.###oo###.', '.##oooo##.', '.##oooo##.', '..##oo##..', '...####...'],
  ['...####...', '..##..##..', '.##....#..', '##..##....', '#..####...', '#.##..##..', '###....###', '..........', '##..##..##', '.####.####', '..........'],
];
const texCache = [];
function clothTexture(team) {
  if (texCache[team]) return texCache[team];
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 22;
  const x = cv.getContext('2d');
  const base = team === RED ? ['#e8392e', '#b8241c', '#ff6a55'] : ['#2f6ee8', '#1f4fb4', '#5a9bff'];
  for (let i = 0; i < 32; i++) { x.fillStyle = i < 3 ? base[1] : i % 7 === 3 ? base[2] : base[0]; x.fillRect(i, 0, 1, 22); }
  x.fillStyle = base[1];
  x.fillRect(0, 0, 32, 1); x.fillRect(0, 21, 32, 1);
  x.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 4; i < 30; i += 2) { x.fillRect(i, 1, 1, 1); x.fillRect(i, 20, 1, 1); }
  const crest = CRESTS[team];
  crest.forEach((row, r) => { for (let c = 0; c < row.length; c++) { const ch = row[c]; if (ch === '.') continue; x.fillStyle = ch === 'o' ? '#ffd23f' : '#fff6e0'; x.fillRect(9 + c, 5 + r, 1, 1); } });
  // Swallowtail notch at the free end.
  x.clearRect(31, 7, 1, 8); x.clearRect(30, 8, 1, 6); x.clearRect(29, 9, 1, 4); x.clearRect(28, 10, 1, 2);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  texCache[team] = t;
  return t;
}

let markerTex = null;
function markerTexture(team) {
  markerTex ??= [];
  if (markerTex[team]) return markerTex[team];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  x.fillStyle = '#0c0826';
  x.beginPath(); x.moveTo(32, 62); x.lineTo(6, 30); x.arc(32, 28, 26, Math.PI * 0.85, Math.PI * 0.15); x.closePath(); x.fill();
  x.fillStyle = team === RED ? '#ff5146' : '#4a86ff';
  x.beginPath(); x.moveTo(32, 56); x.lineTo(11, 31); x.arc(32, 28, 21, Math.PI * 0.85, Math.PI * 0.15); x.closePath(); x.fill();
  x.fillStyle = '#2a1a10'; x.fillRect(22, 13, 4, 28);
  x.fillStyle = '#fff6e0';
  x.beginPath(); x.moveTo(26, 14); x.lineTo(44, 14); x.lineTo(39, 21); x.lineTo(44, 28); x.lineTo(26, 28); x.closePath(); x.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  markerTex[team] = t;
  return t;
}

function makeFlag(team, scale = 1) {
  const root = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x4a2e1a });
  const gold = new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0x3a2a00 });
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.1, POLE_H, 0.1), wood);
  pole.position.y = POLE_H / 2;
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), gold);
  tip.position.y = POLE_H + 0.08; tip.rotation.set(Math.PI / 4, 0, Math.PI / 4);
  const geo = new THREE.PlaneGeometry(CLOTH_W, CLOTH_H, 14, 8);
  geo.translate(CLOTH_W / 2 + 0.05, 0, 0);
  const cloth = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: clothTexture(team), side: THREE.DoubleSide, alphaTest: 0.5 }));
  cloth.position.y = POLE_H - CLOTH_H / 2 - 0.05;
  root.add(pole, tip, cloth);
  root.scale.setScalar(scale);
  return { root, cloth, base: Float32Array.from(geo.attributes.position.array), mats: [wood, gold, cloth.material], geos: [pole.geometry, tip.geometry, geo] };
}

function waveCloth(F, t, speed, amp = 1) {
  const pos = F.cloth.geometry.attributes.position, b = F.base;
  for (let i = 0; i < pos.count; i++) {
    const x = b[i * 3] - 0.05, y = b[i * 3 + 1];
    const u = Math.max(0, x / CLOTH_W);
    pos.setZ(i, (Math.sin(x * 4.6 - t * speed + y * 1.4) * 0.12 + Math.sin(x * 2.2 - t * speed * 0.55) * 0.05) * u * amp);
    pos.setY(i, y - u * u * 0.07);
  }
  pos.needsUpdate = true;
  F.cloth.geometry.computeVertexNormals();
}

function installView(g) {
  if (viewStates.has(g)) return viewStates.get(g);
  const st = { t: 0, net: null, flag: [], back: [], glow: [], marker: [], beam: [], ring: [], hud: null, carryEl: null, sparkT: 0, disposables: [] };
  viewStates.set(g, st);
  g.frameHooks?.push((dt) => { try { frameView(g, st, dt); } catch (e) { if (!st.warned) { st.warned = true; console.warn('[ctf] view', e); } } });
  g.tickHooks?.push(() => tickLocal(g, st));
  return st;
}

function buildView(g, st) {
  if (st.built || !g.scene) return;
  st.built = true;
  for (const t of [RED, BLUE]) {
    const F = makeFlag(t, 1);
    g.scene.add(F.root);
    st.flag[t] = F;
    const Bk = makeFlag(t, 0.62);
    st.back[t] = Bk;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: TEAM_HEX[t], transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.scale.set(3.2, 3.8, 1); glow.position.y = 1.0;
    st.glow[t] = glow;
    const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(t), transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false }));
    mk.scale.set(0.05, 0.05, 1); mk.renderOrder = 999;
    g.scene.add(mk);
    st.marker[t] = mk;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.36, 28, 0.36), new THREE.MeshBasicMaterial({ color: TEAM_HEX[t], transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    beam.visible = false;
    g.scene.add(beam);
    st.beam[t] = beam;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.45, 28), new THREE.MeshBasicMaterial({ color: TEAM_HEX[t], transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(FH(g)[t].x, FH(g)[t].y + 0.03, FH(g)[t].z);
    g.scene.add(ring);
    st.ring[t] = ring;
    st.disposables.push(F, Bk, glow, mk, beam, ring);
  }
}

// The flags as this machine knows them: the host reads its own state,
// clients the last 'ctf' broadcast.
function flagView(g, st) {
  if (g.role !== 'client') {
    const d = g.data;
    if (!d?.flags) return null;
    return d.flags.map((f) => ({ state: f.state, x: f.x, y: f.y, z: f.z, carrier: f.carrier, left: Math.ceil(f.dropLeft / TPS) }));
  }
  return st.net;
}

function frameView(g, st, dt) {
  if (g.disposed) return;
  buildView(g, st);
  if (!st.built) return;
  st.t += dt;
  const flags = flagView(g, st);
  const playing = g.state === 'playing' || g.state === 'ended';
  for (const t of [RED, BLUE]) {
    const F = st.flag[t], Bk = st.back[t], glow = st.glow[t], mk = st.marker[t], beam = st.beam[t], ring = st.ring[t];
    const f = flags?.[t] ?? { state: 'home', ...FH(g)[t] };
    const home = FH(g)[t];
    ring.material.opacity = f.state === 'home' ? 0.45 + Math.sin(st.t * 2) * 0.1 : 0.35 + Math.abs(Math.sin(st.t * 6)) * 0.5;
    let carrierView = null;
    if (f.state === 'carried') {
      const v = g.views.get(f.carrier), c = g.actors.get(f.carrier);
      if (v?.group && c) carrierView = { v, c };
    }
    if (carrierView) {
      F.root.visible = false;
      beam.visible = false;
      const grp = carrierView.v.group;
      if (Bk.root.parent !== grp) { grp.add(Bk.root); Bk.root.position.set(0.12, 0.62, 0.3); Bk.root.rotation.set(0.18, 0, 0); }
      if (glow.parent !== grp) grp.add(glow);
      glow.material.opacity = 0.55 + Math.sin(st.t * 7) * 0.2;
      waveCloth(Bk, st.t, 11, 1.4);
      const p = carrierView.c.body.pos;
      mk.position.set(p.x, p.y + 3.1, p.z);
      mk.material.opacity = 1;
      mk.visible = playing;
      // Sparkle trail (local only).
      if ((st.sparkT -= dt) <= 0 && grp.visible) { st.sparkT = 0.09; g.particles?.burst(p.x, p.y + 1.1, p.z, TEAM_RGB[t], 2, { spread: 0.35, speed: 0.7 }); }
      continue;
    }
    if (Bk.root.parent) Bk.root.parent.remove(Bk.root);
    if (glow.parent) glow.parent.remove(glow);
    F.root.visible = true;
    if (f.state === 'dropped') {
      F.root.position.set(f.x, f.y + Math.sin(st.t * 3) * 0.06, f.z);
      F.root.rotation.set(0, st.t * 0.6, 0.32);
      waveCloth(F, st.t, 4, 0.6);
      beam.visible = true;
      beam.position.set(f.x, f.y + 14, f.z);
      beam.material.opacity = 0.3 + Math.sin(st.t * 5) * 0.12;
      mk.position.set(f.x, f.y + 3.0, f.z);
      mk.material.opacity = 1;
    } else {
      F.root.position.set(home.x, home.y, home.z);
      F.root.rotation.set(0, (t === RED ? 1 : -1) * (Math.PI / 2 + Math.sin(st.t * 0.4) * 0.12), 0);
      waveCloth(F, st.t, 5.5, 1);
      beam.visible = false;
      mk.position.set(home.x, home.y + 3.5, home.z);
      mk.material.opacity = 0.7;
    }
    mk.visible = playing;
  }
  hudView(g, st, flags);
}

// Compass pill (points to what matters right now) and the carrier vignette.
function hudView(g, st, flags) {
  const me = g.me, root = g.ctx?.root;
  if (!me || !root) return;
  if (!st.hud || !st.hud.isConnected) {
    st.hud = document.createElement('div');
    st.hud.className = 'ctf-compass';
    st.hud.style.cssText = 'position:absolute;left:50%;top:132px;transform:translateX(-50%);display:none;align-items:center;gap:8px;padding:3px 14px 3px 6px;background:rgba(12,8,38,.74);border:3px solid #0c0826;border-radius:999px;box-shadow:0 3px 0 #0c0826;font:400 16px \'Lilita One\',system-ui,sans-serif;color:#fff;pointer-events:none;white-space:nowrap;z-index:5;letter-spacing:.5px';
    st.hud.innerHTML = '<div class="ar" style="width:28px;height:28px;border-radius:50%;display:grid;place-items:center"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2l8 18-8-5-8 5z" fill="#fff" stroke="#0c0826" stroke-width="2" stroke-linejoin="round"/></svg></div><span class="lb"></span><b class="ds" style="color:#ffe066"></b>';
    root.appendChild(st.hud);
    st.hudAr = st.hud.querySelector('.ar'); st.hudLb = st.hud.querySelector('.lb'); st.hudDs = st.hud.querySelector('.ds');
  }
  if (!st.carryEl || !st.carryEl.isConnected) {
    st.carryEl = document.createElement('div');
    st.carryEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .3s;z-index:1';
    root.appendChild(st.carryEl);
  }
  const T = me.team;
  const show = flags && g.state === 'playing' && live(me) && (T === RED || T === BLUE) && g.data?.phase !== 'prep' && (g.role !== 'client' || g.hudData);
  if (!show) { st.hud.style.display = 'none'; st.carryEl.style.opacity = '0'; return; }
  const E = other(T), mine = flags[T], theirs = flags[E];
  const pos = (f) => {
    if (f.state === 'carried') { const c = g.actors.get(f.carrier); return c ? c.body.pos : f; }
    return f;
  };
  let target, label, col;
  if (theirs.state === 'carried' && theirs.carrier === me.id) {
    target = FH(g)[T]; col = TEAMS[T].css;
    label = mine.state === 'home' ? 'BRING IT HOME' : 'HOLD ON: YOUR FLAG IS GONE';
  } else if (mine.state === 'carried') {
    target = pos(mine); col = TEAMS[E].css; label = 'STOP THE CARRIER';
  } else if (mine.state === 'dropped') {
    target = mine; col = TEAMS[T].css; label = `RETURN YOUR FLAG ${mine.left ?? ''}s`;
  } else if (theirs.state === 'carried') {
    const c = g.actors.get(theirs.carrier);
    target = pos(theirs); col = TEAMS[T].css; label = `ESCORT ${c ? esc(c.name.toUpperCase()).slice(0, 14) : 'THE CARRIER'}`;
  } else if (theirs.state === 'dropped') {
    target = theirs; col = TEAMS[E].css; label = `GRAB THE FLAG ${theirs.left ?? ''}s`;
  } else {
    target = theirs; col = TEAMS[E].css; label = 'ENEMY FLAG';
  }
  const p = me.body.pos;
  const dx = target.x - p.x, dz = target.z - p.z;
  const dist = Math.hypot(dx, dz);
  const rel = Math.atan2(Math.sin(yawTo(dx, dz) - me.yaw), Math.cos(yawTo(dx, dz) - me.yaw));
  st.hud.style.display = 'flex';
  st.hud.style.borderColor = col;
  st.hudAr.style.background = col;
  st.hudAr.style.transform = `rotate(${(-rel * 180 / Math.PI).toFixed(1)}deg)`;
  if (st.lastLb !== label) { st.lastLb = label; st.hudLb.innerHTML = label; }
  const ds = `${Math.round(dist)}m`;
  if (st.lastDs !== ds) { st.lastDs = ds; st.hudDs.textContent = ds; }
  const carry = theirs.state === 'carried' && theirs.carrier === me.id;
  if (carry) {
    const c = TEAM_RGB[E];
    const k = (0.42 + Math.sin(st.t * 5) * 0.1).toFixed(2);
    st.carryEl.style.background = `radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(${c[0]},${c[1]},${c[2]},${k}) 100%)`;
    st.carryEl.style.opacity = '1';
  } else st.carryEl.style.opacity = '0';
}

// Runs on every machine each tick: carriers can't stretch a sprint-jump.
function tickLocal(g, st) {
  const flags = flagView(g, st);
  if (!flags) return;
  for (const f of flags) {
    if (f.state !== 'carried') continue;
    const a = g.actors.get(f.carrier);
    if (!a || !live(a)) continue;
    const local = a === g.me || (g.role !== 'client' && !a.peer);
    if (!local) continue;
    const b = a.body;
    if (b.jumped && b.sprinting) { b.vel.x *= 0.72; b.vel.z *= 0.72; }
    if (a === g.me && g.role === 'client') a.speedMul = Math.min(a.speedMul, 1.12 * CARRIER_SPEED);
  }
}

// ------------------------------------------------------------ bots

function nearestIdx(list, p) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < list.length; i++) { const d = Math.hypot(list[i].x - p.x, list[i].z - p.z) + Math.abs(list[i].y - p.y) * 0.5; if (d < bd) { bd = d; bi = i; } }
  return bi;
}

// Next point on this bot's route toward T (long trips follow the lanes so
// each path search stays short).
function routeTo(g, a, C, T) {
  const P = a.body.pos;
  if (Math.hypot(T.x - P.x, T.z - P.z) < 15 && Math.abs(T.y - P.y) < 4) return T;
  const lane = g.map.lanes[C.lane] ?? g.map.lanes.center;
  const i = nearestIdx(lane, P), j = nearestIdx(lane, T);
  if (i === j) return T;
  const dir = Math.sign(j - i);
  let k = i;
  const nx = lane[i + dir];
  const dHere = Math.hypot(lane[i].x - P.x, lane[i].z - P.z);
  if (dHere < 3.5 || Math.hypot(nx.x - P.x, nx.z - P.z) < Math.hypot(nx.x - lane[i].x, nx.z - lane[i].z)) k = i + dir;
  if (k === j && Math.hypot(T.x - lane[j].x, T.z - lane[j].z) < 8) return T;
  return lane[k];
}

// How many living teammates are closer to q than a (used to send just a
// couple of bots after a dropped flag instead of the whole team).
function rankFor(g, a, q) {
  const my = Math.hypot(a.body.pos.x - q.x, a.body.pos.z - q.z);
  let n = 0;
  for (const o of g.actors.values()) {
    if (o === a || o.team !== a.team || !live(o) || o.kind === 'mob' || carrying(g, o)) continue;
    if (Math.hypot(o.body.pos.x - q.x, o.body.pos.z - q.z) < my) n++;
  }
  return n;
}

function fightGoal(t) { return { type: 'fight', target: t, noRetreat: true }; }

// Aim at t with the held gun (human-like error) and fire when the barrel's
// real line reaches it. Returns true if a shot went off.
function aimFire(g, a, bot, t) {
  let it = getItem(a.inv?.heldId());
  if (!it || it.kind !== 'gun' || !bot.gunUsable(it)) { if (!bot.equipBest('gun')) return false; it = getItem(a.inv.heldId()); }
  if (!it || it.kind !== 'gun') return false;
  if (a.reload > 0) return false;
  if (!bot.gunLoaded(it)) { if (!bot.swapLoadedGun?.()) g.startReload?.(a, it); return false; }
  const tp = bot.perceive(t);
  if (tp.stale) return false;
  const aim = bot.aimPoint(t, tp);
  if (!aim) return false;
  const p = a.body.pos;
  const dist = Math.hypot(aim.x - p.x, aim.z - p.z);
  const err = bot.lookAt(aim.x + bot.aimErr.yaw * dist * 0.35, aim.y + bot.aimErr.pitch * dist * 0.25, aim.z, bot.d.turn * 1.2);
  if (err > 0.07 + 0.02 * (1 - bot.d.aim) || dist > (it.range ?? 40) + 2) return false;
  const e = bot.eye();
  const dx = -Math.sin(a.yaw) * Math.cos(a.pitch), dy = -Math.sin(a.pitch), dz = -Math.cos(a.yaw) * Math.cos(a.pitch);
  const d3 = Math.hypot(aim.x - e.x, aim.y - e.y, aim.z - e.z);
  if (!bot.clearShot(t, e.x + dx * d3, e.y + dy * d3, e.z + dz * d3, e)) return false;
  g.useItem(a, true);
  return true;
}

// Move toward mv along a planned path while aiming (and firing) at t: the
// walking direction is kept in world space and re-expressed relative to the
// new facing, like a player strafing with WASD while the mouse tracks.
function runGun(g, a, bot, mv, t) {
  const yaw0 = a.yaw, pitch0 = a.pitch;
  bot.goto(mv.x, mv.y, mv.z, { near: mv.near ?? 1, sprint: mv.sprint ?? true });
  if (!t || a.body.onLadder || !live(t)) return { type: 'moving' };
  const inp = a.input, ym = a.yaw;
  const f = inp.forward, s = inp.strafe;
  const wx = -Math.sin(ym) * f + Math.cos(ym) * s, wz = -Math.cos(ym) * f - Math.sin(ym) * s;
  a.yaw = yaw0; a.pitch = pitch0;
  aimFire(g, a, bot, t);
  const y1 = a.yaw;
  inp.forward = -(wx * Math.sin(y1) + wz * Math.cos(y1));
  inp.strafe = wx * Math.cos(y1) - wz * Math.sin(y1);
  if (inp.forward < 0.8) inp.sprint = false;
  // A close gunfight (and not carrying a flag): dodge like the people the
  // survivor model learned from instead of running the route.
  if (!carrying(g, a) && Math.hypot(t.body.pos.x - a.body.pos.x, t.body.pos.z - a.body.pos.z) < 10) bot.learnedFoot?.(t, 'survivor', 10);
  return { type: 'runngun', target: t };
}

function goTo(g, a, bot, C, T, near, t) {
  const q = routeTo(g, a, C, T);
  return runGun(g, a, bot, { x: q.x, y: q.y, z: q.z, near: q === T ? near : 1.6, sprint: true }, t);
}

function ctfThink(g, a, bot) {
  const d = g.data;
  if (!d || d.phase === 'over') return { type: 'hold' };
  const C = a.data.ctf ??= { role: 'attack', lane: 'center', post: null, postT: 0, seed: Math.random() * 100 };
  if (d.phase === 'prep') return prepBuild(g, a, bot);
  const T = a.team, E = other(T);
  const mine = d.flags[T], theirs = d.flags[E];
  const p = a.body.pos;
  const dist = (q) => Math.hypot(q.x - p.x, q.z - p.z);
  const home = FH(g)[T];
  const seen = bot.nearestEnemy(30, true);
  const seenD = seen ? dist(seen.body.pos) : Infinity;

  // 1. Carrying their flag: run home, shooting back on the way.
  if (theirs.state === 'carried' && theirs.carrier === a.id) {
    C.lastJob = 'carry';
    if (seen && seenD < 3.5) return fightGoal(seen);
    if (mine.state !== 'home' && dist(home) < 10) {
      // Our flag is out: wait by the stand (fight anyone who comes in).
      if (seen && Math.hypot(seen.body.pos.x - home.x, seen.body.pos.z - home.z) < 22) return fightGoal(seen);
      const off = Math.sin(C.seed) * 3;
      return runGun(g, a, bot, { x: home.x + 3, y: home.y, z: home.z + off, near: 1.2, sprint: false }, null);
    }
    if (dist(home) < 11) { const br = breach(g, a, bot, C, home); if (br) return br; }
    return goTo(g, a, bot, C, home, 0.5, seenD < 25 ? seen : null);
  }
  // 2. Our flag lies on the ground: the closest couple go and touch it.
  if (mine.state === 'dropped' && (rankFor(g, a, mine) < 2 || dist(mine) < 22)) {
    C.lastJob = 'recover';
    if (seen && seenD < 4) return fightGoal(seen);
    return goTo(g, a, bot, C, mine, 0.4, seen);
  }
  // 3. Their flag lies on the ground: grab it.
  if (theirs.state === 'dropped' && (rankFor(g, a, theirs) < 2 || dist(theirs) < 18)) {
    C.lastJob = 'grab';
    if (seen && seenD < 4) return fightGoal(seen);
    return goTo(g, a, bot, C, theirs, 0.4, seen);
  }
  // 4. They have our flag: hunt the carrier (defenders, escorts and the
  //    nearest attackers). Its position is on everyone's HUD compass.
  if (mine.state === 'carried') {
    const c = g.actors.get(mine.carrier);
    if (live(c) && (C.role !== 'attack' || rankFor(g, a, c.body.pos) < 3 || dist(c.body.pos) < 30)) {
      C.lastJob = 'chase';
      const cd = dist(c.body.pos);
      if (bot.visibleNow(c) && cd < 10) return fightGoal(c);
      if (cd < 11 && !bot.visibleNow(c)) { const br = breach(g, a, bot, C, c.body.pos); if (br) return br; }
      const shootAt = bot.visibleNow(c) && cd < 40 ? c : seen;
      return goTo(g, a, bot, C, c.body.pos, 2, shootAt);
    }
  }
  // 5. A teammate has their flag: escort them home.
  if (theirs.state === 'carried') {
    const c = g.actors.get(theirs.carrier);
    if (live(c) && c !== a && (C.role === 'escort' || (C.role === 'attack' && dist(c.body.pos) < 26))) {
      C.lastJob = 'escort';
      if (seen && seenD < 8) return fightGoal(seen);
      const cp = c.body.pos;
      if (dist(cp) > 4.5 || Math.abs(cp.y - p.y) > 2.5) return goTo(g, a, bot, C, cp, 3.5, seen);
      if (seen) { aimFire(g, a, bot, seen); return { type: 'cover' }; }
      return { type: 'follow', target: c, dist: 3.5 };
    }
  }
  // 5b. A quiet moment at home: repair the flag walls, maybe barricade a lane.
  if (C.role !== 'attack' && !seen && mine.state === 'home' && dist(home) < 24 && g.tickN - a.lastHurtAt > 60) {
    const job = buildJob(g, a, bot, C);
    if (job) return job;
  }
  // 6. Defenders hold posts around the stand and shoot intruders.
  if (C.role === 'defend') {
    C.lastJob = 'defend';
    const t = bot.nearestEnemy(40, true);
    if (t && Math.hypot(t.body.pos.x - home.x, t.body.pos.z - home.z) < 34) {
      // Hold the post and shoot; close in only on enemies inside the fort.
      if (inBase(g, T, t.body.pos) || dist(t.body.pos) < 9) return fightGoal(t);
      if (aimFire(g, a, bot, t) || bot.visibleNow(t)) { a.input.sneak = KITS[a.data.kit]?.base === 'sniper'; return { type: 'snipe' }; }
      return fightGoal(t);
    }
    const hurt = a.lastHurtBy;
    if (live(hurt) && g.tickN - a.lastHurtAt < 40 && bot.visibleNow(hurt)) return fightGoal(hurt);
    if (!C.post || g.tickN > C.postT) {
      const list = g.map.posts[T];
      C.post = list[Math.floor(Math.random() * list.length)];
      C.postT = g.tickN + (18 + Math.random() * 20) * TPS;
    }
    const q = C.post;
    if (dist(q) > 1.4 || Math.abs(q.y - p.y) > 1.5) return goTo(g, a, bot, C, q, 0.8, null);
    const look = (T === RED ? -Math.PI / 2 : Math.PI / 2) + Math.sin(g.tickN * 0.02 + C.seed) * 1.1;
    bot.turnTo(look, 0.05, 0.08);
    bot.idleReload?.();
    return { type: 'post' };
  }
  // 7. Attackers push for their flag: duel what is close, shoot on the move
  //    at what is further away.
  C.lastJob = 'attack';
  if (seen && seenD < 9) return fightGoal(seen);
  const pil = !seen && pillarUp(g, a, bot, C);
  if (pil) return pil;
  if (theirs.state === 'home') { const br = breach(g, a, bot, C, FH(g)[E]); if (br) return br; }
  const hurt = a.lastHurtBy;
  if (live(hurt) && g.tickN - a.lastHurtAt < 30 && bot.visibleNow(hurt) && dist(hurt.body.pos) < 14) return fightGoal(hurt);
  return goTo(g, a, bot, C, theirs.state === 'home' ? FH(g)[E] : theirs, 0.4, seen);
}

// ------------------------------------------------------------ hud

function flagChip(f, t, g) {
  const css = TEAMS[t].css;
  let status;
  if (f.state === 'home') status = '<b style="color:#7cff5a">HOME</b>';
  else if (f.state === 'carried') { const c = g.actors.get(f.carrier); status = `<b style="color:#ffe066">TAKEN</b> <span style="opacity:.85">${c ? esc(c.name.slice(0, 12)) : ''}</span>`; }
  else status = `<b style="color:#ff9a3f">DROPPED ${Math.ceil(f.dropLeft / TPS)}s</b>`;
  return `<div style="display:flex;align-items:center;gap:6px;background:rgba(12,8,38,.78);border:2px solid ${css};border-radius:9px;padding:2px 10px 2px 7px;font:400 15px 'Lilita One',system-ui,sans-serif;color:#fff;box-shadow:0 2px 0 #0c0826">${flagSvg(css, 17)}<span style="color:${css};-webkit-text-stroke:3px #0c0826;paint-order:stroke fill">${TEAM_NAME[t].toUpperCase()}</span>${status}</div>`;
}

// ------------------------------------------------------------ mode

export default {
  id: 'ctf',
  infiniteAmmo: true,   // reloads still happen, the reserve never runs out
  name: 'Capture the Flag',
  world: { size: [W, H, D], sky: 'day', fog: [70, 210] },
  players: 16,
  minPlayers: 2,
  music: 'ctf',
  lobbyTime: 15,
  rules: { build: true, breakAll: false, breakPlaced: true, pvp: true, fall: true, hunger: false, respawn: RESPAWN, voidY: -10, dropOnDeath: false, keepInventory: true, armorSlots: false, hpBar: true, regen: false, lateJoin: true, killBadge: true, botParkour: true, friendlyFire: false, pets: false },

  generate(w, r, opts = {}) {
    // Team size from the hub (2v2, 4v4 or 8v8); default 8v8.
    const ts = Number(opts.game?.opts?.teamSize);
    this.players = ts >= 1 && ts <= 8 ? ts * 2 : 16;
    const { def, rand } = pickMap(CTF_MAPS, r, opts);
    this.world.sky = def.sky ?? 'day';
    this.world.fog = def.fog ?? [70, 210];
    const map = def.build(w, rand, opts);
    map.id = def.id; map.name = def.name;
    if (opts.game) installView(opts.game);
    return map;
  },

  // Flag carriers can't shoot (melee only) — run, or let your team cover you.
  canShoot(g, a) {
    if (!carrying(g, a)) return true;
    if (a.human && g.tickN - (a.data.noGunMsg ?? -99) > 40) { a.data.noGunMsg = g.tickN; g.action(a, 'No guns while carrying the flag!', 1.5); }
    return false;
  },

  // Weak blocks, anywhere on your own half of the map (never on the flag stand).
  canBuild(g, a, x, y, z) {
    const home = FH(g)[a.team];
    if (!home) return false;
    const mid = MID(g);
    if (a.team === RED ? x > mid - 3 : x < mid + 2) { if (a.human && g.tickN - (a.data.buildMsg ?? -99) > 40) { a.data.buildMsg = g.tickN; g.action(a, 'You can only build on your own half', 1.5); } return false; }
    const dx = x + 0.5 - home.x, dz = z + 0.5 - home.z;
    if (Math.abs(dx) < 1 && Math.abs(dz) < 1 && y >= Math.floor(home.y) - 1 && y <= Math.floor(home.y) + 2) return false;
    return true;
  },

  teamName(g, team) { return team === RED ? 'Red' : team === BLUE ? 'Blue' : 'Team'; },

  setup(g) {
    g.data = { phase: 'prep', t: PREP, score: [0, 0], flags: newFlags(g), overtime: false, dirty: true };
    g.navBudget = Math.max(g.navBudget ?? 2000, 5000);
    const list = players(g);
    list.sort((p, q) => Number(q.human) - Number(p.human));
    const roles = ['attack', 'defend', 'attack', 'escort', 'attack', 'defend', 'attack', 'escort'];
    const lanes = ['center', 'north', 'south'];
    list.forEach((a, i) => {
      a.team = i % 2 === 0 ? RED : BLUE;
      const slot = Math.floor(i / 2);
      a.data.slot = slot;
      a.data.ctf = { role: roles[slot % roles.length], lane: lanes[(slot + (a.team === BLUE ? 1 : 0)) % 3], post: null, postT: 0, seed: Math.random() * 100 };
      a.data.kitIdx = a.human ? (slot + 3) % ORDER.length : -1;
      a.data.caps = 0; a.data.returns = 0; a.data.takes = 0;
      a.kills = 0; a.deaths = 0; a.score = 0;
      a.alive = true; a.spectator = false; a.hidden = false;
      applyKit(g, a, nextKit(g, a));
      const sp = spawnFor(g, a);
      g.teleport(a, sp.x + (Math.random() - 0.5) * 0.6, sp.y, sp.z + (Math.random() - 0.5) * 0.6, sp.yaw);
      g.updateActor(a);
      if (a.human) g.title(a, `YOU ARE ${a.team === RED ? 'RED' : 'BLUE'}`, `10 s build time: wall in your flag! · B to pick a kit`, 3.5, TEAMS[a.team].css);
    });
    syncFlags(g);
  },

  // Host migration: g.data copies generically (flag carriers are ids); the
  // big-map path budget comes back and the flags are sent out again.
  saveState(g) { return { data: packData(g) }; },
  loadState(g, s) {
    unpackData(g, s?.data);
    g.navBudget = Math.max(g.navBudget ?? 2000, 5000);
    if (g.data) g.data.dirty = true;
    syncFlags(g);
  },

  tick(g) {
    const d = g.data;
    if (!d) return;
    if (d.phase === 'prep') {
      d.t--;
      if (d.t % TPS === 0 && d.t > 0) g.sound('tick');
      if (d.t <= 0) {
        d.phase = 'play';
        d.t = ROUND;
        g.title(null, 'CAPTURE THE FLAG!', `First team to ${WIN} captures wins`, 2.6, '#ffd23f');
        for (const a of players(g)) if (live(a) && a.human) g.action(a, 'Blocks break fast: dig through walls to reach their flag', 3);
        g.sound('go');
        for (const a of players(g)) if (live(a)) protect(g, a);
      }
      if (g.tickN % 20 === 0) syncFlags(g);
      return;
    }
    if (d.phase !== 'play') return;
    d.t--;
    // Bots blocked by a wall near the enemy flag dig through placed blocks.
    if (g.tickN % 8 === 0) for (const a of players(g)) {
      if (!live(a) || a.human || !a.body.collidedH) continue;
      const ef = FH(g)[a.team === RED ? BLUE : RED], p = a.body.pos;
      if (Math.abs(p.x - MID(g)) < 2) continue;
      dig: for (let dy = 0; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const x = Math.floor(p.x) + dx, y = Math.floor(p.y) + dy, z = Math.floor(p.z) + dz;
        if (g.world.isPlaced(x, y, z) && g.breakBlock(a, x, y, z, true)) { a.swing = 1; break dig; }
      }
    }
    // Flags follow carriers; dropped flags count down.
    for (const f of d.flags) {
      if (f.state === 'carried') {
        const c = g.actors.get(f.carrier);
        if (!live(c)) { dropFlag(g, f, c ?? null, null); continue; }
        f.x = c.body.pos.x; f.y = c.body.pos.y; f.z = c.body.pos.z;
      } else if (f.state === 'dropped') {
        if (--f.dropLeft <= 0) returnFlag(g, f, null);
        else if (f.dropLeft % TPS === 0) d.dirty = true;
      }
    }
    const all = players(g);
    for (const a of all) {
      if (!live(a) || a.team < 0) continue;
      const p = a.body.pos;
      if (a.body.onGround && !a.body.inWater) a.data.ctfGround = { x: p.x, y: p.y, z: p.z };
      const mine = d.flags[a.team], theirs = d.flags[other(a.team)];
      if ((theirs.state === 'home' || theirs.state === 'dropped') && touching(p, theirs)) takeFlag(g, theirs, a);
      if (mine.state === 'dropped' && touching(p, mine)) returnFlag(g, mine, a);
      if (theirs.state === 'carried' && theirs.carrier === a.id) {
        const h = FH(g)[a.team];
        if (Math.hypot(p.x - h.x, p.z - h.z) < 1.7 && Math.abs(p.y - h.y) < 2) {
          if (mine.state === 'home') { capture(g, theirs, a); if (d.phase !== 'play') return; }
          else if (a.human && g.tickN % 20 === 0) g.action(a, '<b style="color:#ff9a3f">Your flag must be home to score!</b>', 1.2);
        }
        if (a.human && g.tickN % 30 === 0 && carrying(g, a)) g.action(a, `<b style="color:${TEAMS[other(a.team)].css}">${flagSvg(TEAMS[other(a.team)].css, 15)} YOU HAVE THE FLAG</b> · bring it home`, 1.6);
      }
      // Spawn protection shimmer.
      if (protectedNow(g, a)) {
        if (g.tickN % 4 === 0) g.fxAll({ k: 'burst', x: p.x, y: p.y + 0.2 + Math.random() * 1.6, z: p.z, rgb: TEAM_RGB[a.team], n: 3, o: { spread: 0.45, speed: 0.5 } });
        if (a.human && g.tickN % 10 === 0) g.action(a, `<b style="color:#bff4ff">SPAWN PROTECTION</b> ${Math.ceil((a.data.prot - g.tickN) / TPS)}s`, 0.7);
      }
      // Shooter-style regen after 4 s without damage (carriers heal slower).
      const carry = carrying(g, a);
      if (g.tickN - a.lastHurtAt > 80 && a.hp < a.maxHp && g.tickN % (carry ? 20 : 10) === 0) g.heal(a, 1);
      // The other team's spawn halls are off limits.
      if (g.tickN % TPS === 0 && inSpawnHall(g, other(a.team), p)) {
        g.damage(a, 5, 'zone');
        if (a.human) g.action(a, '<b style="color:#ff6b5a">Enemy spawn hall! Get out</b>', 1);
      }
      // Restock ammo at home.
      if (g.tickN % TPS === 0 && inBase(g, a.team, p) && a.reserve) {
        for (const s of a.inv.slots.slice(0, 2)) { const it = getItem(s?.id); if (it?.kind === 'gun') a.reserve[it.id] = Math.max(a.reserve[it.id] ?? 0, it.reserve ?? it.mag * 3); }
        if (a.peer && g.tickN % (TPS * 3) === 0) g.sendTo(a, { t: 'ctf_ammo', keepMag: true });
      }
    }
    if (d.dirty || g.tickN % 20 === 0) syncFlags(g);
    if (d.t === 60 * TPS && !d.overtime) g.title(null, '1 MINUTE LEFT', '', 2, '#ffd23f');
    if (d.t <= 10 * TPS && d.t > 0 && d.t % TPS === 0) g.sound('tick');
    if (d.t <= 0) {
      const lead = d.score[RED] === d.score[BLUE] ? null : d.score[RED] > d.score[BLUE] ? RED : BLUE;
      if (lead != null) return finish(g, lead);
      if (!d.overtime) { d.overtime = true; d.t = OVERTIME; g.title(null, 'OVERTIME', 'Next capture wins!', 3, '#ff8a2a'); g.sound('roar'); return; }
      return finish(g, null);
    }
  },

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const time = d.phase === 'prep' ? `${ICON.timer}${Math.ceil(d.t / TPS)}` : fmt(d.t);
    const banner = d.phase === 'prep' ? `<div class="start-banner">FLAGS GO LIVE IN <b>${Math.ceil(d.t / TPS)}s</b></div>` : d.overtime ? '<div class="start-banner">OVERTIME · <b>NEXT CAPTURE WINS</b></div>' : '';
    const objective = banner
      + `<div class="vs"><div class="va" style="background:linear-gradient(#ff7a6a,#d8342a)">${d.score[RED]}<small style="font-size:13px;-webkit-text-stroke:3px #0c0826">RED</small></div><div class="vt">${time}</div><div class="vb"><small style="font-size:13px;-webkit-text-stroke:3px #0c0826">BLUE</small>${d.score[BLUE]}</div></div>`
      + `<div style="display:flex;gap:8px;justify-content:center;margin-top:${banner ? 58 : 6}px">${flagChip(d.flags[RED], RED, g)}${flagChip(d.flags[BLUE], BLUE, g)}</div>`;
    const mine = players(g).filter((x) => x.team === a.team).sort((p, q) => (q.data.caps ?? 0) - (p.data.caps ?? 0) || q.kills - p.kills).slice(0, 6);
    const kit = KITS[a.data.kit];
    return {
      objective,
      board: {
        title: a.team === RED ? 'RED TEAM' : a.team === BLUE ? 'BLUE TEAM' : 'CAPTURE THE FLAG',
        rows: [
          `Goal <b>${WIN} captures</b>`,
          `Kit <b>${kit?.name ?? '-'}</b>`,
          `Caps / Returns <b>${a.data.caps ?? 0} / ${a.data.returns ?? 0}</b>`,
          `K / D <b>${a.kills} / ${a.deaths}</b>`,
          `Map <b>${g.map?.name ?? 'Capture the Flag'}</b>`,
          ...mine.map((x) => `<span${x === a ? ' class="me"' : ''} style="color:${TEAMS[x.team].css}">${carrying(g, x) ? flagSvg(TEAMS[other(x.team)].css, 12) + ' ' : ''}${esc(x.name.slice(0, 12))}</span><b>${x.data.caps ?? 0}</b>`),
        ],
      },
    };
  },

  isEnemy(g, a, b) { return g.data?.phase === 'play' && a.team !== b.team && b.alive && !b.spectator; },

  onHit(g, a, t, dmg, o = {}) {
    if (g.data?.phase !== 'play') return false;
    if (protectedNow(g, t)) return false;
    if (protectedNow(g, a)) a.data.prot = 0;   // shooting ends your own spawn protection
    // Gunfights last longer: bullets do a bit over half damage to players.
    return o.gun ? dmg * 0.55 : dmg;
  },

  onDeath(g, t, by, cause) {
    const d = g.data;
    const f = carrying(g, t);
    if (d?.phase === 'play' && by && by !== t && by.team !== t.team) {
      by.score = (by.score ?? 0) + (f ? 15 : 5);
      for (const sl of by.inv.slots.slice(0, 2)) { const it = getItem(sl?.id); if (it?.kind === 'gun' && by.reserve) by.reserve[it.id] = (by.reserve[it.id] ?? 0) + it.mag; }
      if (by.human) g.sound('ding', by.body.pos);
      if (f) g.fxAll({ k: 'callout', html: `${nameHtml(by)} <i>stopped the flag carrier</i>` });
    }
    if (f && d?.phase === 'play') dropFlag(g, f, t, cause);
    if (t.human && d?.phase === 'play') {
      const nk = t.data.kitPref ?? peekNext(g, t);
      g.action(t, `Next kit: <b>${KITS[nk].name}</b> · press <b>B</b> to choose`, 3);
    }
    return { respawn: RESPAWN };
  },

  spawnPoint(g, a) { return spawnFor(g, a); },
  joinSpawn(g, a) { return g.map.teamSpawns[a?.team === BLUE ? BLUE : RED][0]; },

  onRespawn(g, a) {
    applyKit(g, a, nextKit(g, a));
    if (g.data?.phase === 'play') protect(g, a);
    const C = a.data.ctf;
    if (C) { C.post = null; C.choke = undefined; C.pillarY = null; if (C.role === 'attack' && Math.random() < 0.5) C.lane = ['center', 'north', 'south'][Math.floor(Math.random() * 3)]; }
  },

  onJoin(g, a) {
    a.team = -1;
    a.team = teamCount(g, RED) <= teamCount(g, BLUE) ? RED : BLUE;
    const slot = teamCount(g, a.team) - 1;
    a.data.slot = slot;
    a.data.ctf = { role: ['attack', 'defend', 'escort'][slot % 3], lane: ['center', 'north', 'south'][slot % 3], post: null, postT: 0, seed: Math.random() * 100 };
    a.data.kitIdx = slot % ORDER.length;
    a.data.caps = 0; a.data.returns = 0;
    applyKit(g, a, nextKit(g, a));
    const sp = spawnFor(g, a);
    g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
    if (g.data?.phase === 'play') protect(g, a);
    g.updateActor(a);
    if (g.data) g.data.dirty = true;
  },

  onLeave(g, a) {
    const f = g.data && carrying(g, a);
    if (f) { f.carrier = null; dropFlag(g, f, a, null); }
  },

  canBreak(g, a, x, y, z) { return g.world.isPlaced(x, y, z); },   // only player-placed blocks

  onFx(g, fx) {
    if (fx.k !== 'ctf') return;
    const st = installView(g);
    st.net = fx.f.map(([state, x, y, z, carrier, left]) => ({ state, x, y, z, carrier, left }));
    st.score = fx.s;
  },

  // Kit picker for the B menu.
  shop(g, a) {
    const pref = a.data.kitPref ?? null;
    const life = (a.data.life ?? 0) + 1;
    const kitItem = (id) => {
      const k = KITS[id];
      const main = gunFor(g, a, id, life), side = sideFor(g, a, life);
      const mi = getItem(main), si = getItem(side);
      return {
        id, name: k.name, icon: main, rarity: k.rarity, level: k.level ?? 1, owned: true, selected: pref === id, tag: k.tag,
        desc: g.role === 'client' ? `${k.desc}. Sidearm and sword included.` : `${k.desc}. Next: ${mi?.name ?? main} + ${si?.name ?? side} + sword.`,
        stats: [
          { label: 'Health', value: k.hp / 24, text: String(k.hp * 5) },
          { label: 'Speed', value: k.speed / 1.25, text: `${Math.round(k.speed * 100)}%` },
        ],
        verb: 'LOCK IN', doneText: 'LOCKED IN',
      };
    };
    const items = [
      { id: 'rotate', name: 'Rotate Kits', icon: 'golden_apple', rarity: 'common', level: 1, owned: true, selected: !pref, tag: 'EVERY LIFE',
        desc: 'A new kit and new guns every time you respawn.', verb: 'ROTATE', doneText: 'ROTATING' },
      ...ORDER.map(kitItem),
    ];
    // Guns by level: every gun of the four kits, and the sidearms.
    const gp = a.data.gunPref ?? {};
    const rotate = (pick) => ({ id: 'rotate', name: 'Best Unlocked', icon: 'golden_apple', rarity: 'common', level: 1, owned: true, selected: !pick, tag: 'EVERY LIFE',
      desc: 'One of your three best unlocked guns, a different one every life.', verb: 'ROTATE', doneText: 'ROTATING' });
    const mains = BASE.flatMap((k) => gunCards(gunsOf(KITS[k].cls), gp[k], KITS[k].name.toUpperCase()));
    const sides = gunCards(gunsOf(['pistol']), gp.side, 'SIDEARM');
    return {
      title: 'Flag Kits',
      tabs: [
        { id: 'kits', title: 'Kits', items, note: 'A kit swaps in right away (once every 10 seconds in a match, health stays the same). Rotate changes kits each life.' },
        { id: 'guns', title: 'Guns', items: [rotate(BASE.some((k) => gp[k])), ...mains], note: 'Higher levels unlock better guns. Pick the gun each kit carries; it swaps in right away if that kit is in your hands.' },
        { id: 'side', title: 'Sidearms', items: [rotate(gp.side), ...sides], note: 'Higher levels unlock better sidearms. Your pick swaps in right away.' },
      ],
      select(game, actor, tab, id) {
        if (tab === 'guns' || tab === 'side') return pickGun(game, actor, tab, id);
        const kit = id === 'rotate' ? null : KITS[id] ? id : undefined;
        if (kit === undefined) return false;
        if (kit && !kitOpen(game, actor, kit)) return { ok: false, msg: kitLockMsg(kit) };
        actor.data.kitPref = kit;
        if (game.role === 'client') { game.net.send({ t: 'act', kind: 'ctf_kit', kit: id }); return kit ? `${KITS[kit].name} picked` : 'Kits rotate every life'; }
        const sw = kit ? prepKit(game, actor) : false;
        if (typeof sw === 'string') return sw;
        if (sw) return `${KITS[kit].name} equipped`;
        return kit ? `${KITS[kit].name} locked in for your next life` : 'Kits rotate every life';
      },
    };
  },

  onAction(g, a, m) {
    if (m.kind === 'ctf_gun') { const r = pickGun(g, a, m.tab === 'side' ? 'side' : 'guns', String(m.gun ?? '')); if (typeof r === 'string') g.action(a, r, 2); else if (r?.msg) g.action(a, r.msg, 2); return; }
    if (m.kind === 'ctf_kit') {
      if (KITS[m.kit] && !kitOpen(g, a, m.kit)) { g.action(a, kitLockMsg(m.kit), 2); return; }
      a.data.kitPref = m.kit === 'rotate' ? null : KITS[m.kit] ? m.kit : a.data.kitPref;
      const sw = prepKit(g, a);
      g.action(a, typeof sw === 'string' ? sw : sw ? `<b>${KITS[a.data.kit].name}</b> equipped` : a.data.kitPref ? `<b>${KITS[a.data.kitPref].name}</b> from your next life` : 'Kits rotate every life', 2);
    }
  },

  onClientMessage(g, m) {
    if (m.t !== 'ctf_ammo') return;
    const me = g.me;
    if (!m.keepMag) me.ammo = {};
    me.reserve = {};
    me.reload = 0;
  },

  dispose(g) {
    const st = viewStates.get(g);
    if (!st) return;
    for (const o of st.disposables) {
      const obj = o.root ?? o;
      obj.parent?.remove(obj);
      for (const gm of o.geos ?? []) gm.dispose();
      for (const m of o.mats ?? []) m.dispose();
      if (obj.isMesh) { obj.geometry?.dispose?.(); obj.material?.dispose?.(); }
      if (obj.isSprite) obj.material?.dispose?.();
    }
    st.hud?.remove(); st.carryEl?.remove();
    viewStates.delete(g);
  },

  botThink: ctfThink,
};

// ------------------------------------------------------------ bot building
//
// Each team has a wall plan around its flag: a 2-high ring two blocks out
// (gap at the back so the stand stays reachable), a roof over it, then a
// second 2-high ring four blocks out. During build time every bot places a
// block every 4-6 ticks like a player spamming blocks; afterwards defenders
// near home repair holes in the plan and now and then wall off a chokepoint
// on one of the lanes (own half only, like everyone else).

const BUILD_EVERY = [4, 5, 6];

function standBase(w, x, z, y0) {
  for (let y = y0; y <= y0 + 3; y++) if (w.get(x, y, z) === B.AIR && w.solidAt(x, y - 1, z)) return y;
  return null;
}

function wallPlan(g, team) {
  const d = g.data;
  d.plans ??= [];
  if (d.plans[team]) return d.plans[team];
  const w = g.world, home = FH(g)[team];
  const fxc = Math.round(home.x), fzc = Math.round(home.z);
  const y0 = Math.floor(home.y) - 1;
  const backX = (R) => (team === RED ? fxc - 1 - R : fxc + R);
  const ring = (R, layers) => {
    const cells = [];
    for (let x = fxc - 1 - R; x <= fxc + R; x++) for (let z = fzc - 1 - R; z <= fzc + R; z++) {
      const edge = x === fxc - 1 - R || x === fxc + R || z === fzc - 1 - R || z === fzc + R;
      if (!edge || (x === backX(R) && (z === fzc - 1 || z === fzc))) continue;
      const b = standBase(w, x, z, y0);
      if (b == null || b > y0 + 2) continue;
      cells.push({ x, z, b });
    }
    const out = [];
    for (let k = 0; k < layers; k++) for (const c of cells) out.push({ x: c.x, y: c.b + k, z: c.z });
    return { out, top: cells.length ? Math.max(...cells.map((c) => c.b)) + layers : y0 + 3 };
  };
  const inner = ring(2, 2);
  const roof = [];
  for (let x = fxc - 3; x <= fxc + 2; x++) for (let z = fzc - 3; z <= fzc + 2; z++) roof.push({ x, y: inner.top, z });
  const outer = ring(4, 2);
  const plan = { core: [...inner.out, ...roof], outer: outer.out, all: [...inner.out, ...roof, ...outer.out] };
  d.plans[team] = plan;
  return plan;
}

function blockSlot(a) {
  const fid = B.FLUFF + (a.team === RED ? 0 : 1);
  const i = a.inv.slots.findIndex((s) => s?.id === `block:${fid}` && s.count > 0);
  return i < 0 ? null : { i, fid };
}

// Can a go and put a block at c right now (empty, nobody inside, allowed)?
function placeable(g, a, c) {
  if (g.world.get(c.x, c.y, c.z) !== B.AIR) return false;
  for (const o of g.actors.values()) {
    if (!o.alive || o.spectator || o === a) continue;
    const p = o.body.pos;
    if (Math.abs(p.x - (c.x + 0.5)) < 0.9 && Math.abs(p.z - (c.z + 0.5)) < 0.9 && p.y < c.y + 1 && p.y + 1.8 > c.y) return false;
  }
  return g.mode.canBuild(g, a, c.x, c.y, c.z);
}

// Walk to c and place a block there (paced like a player). Returns a goal.
function buildAt(g, a, bot, C, c, slot) {
  const p = a.body.pos;
  const cx = c.x + 0.5, cz = c.z + 0.5;
  const dh = Math.hypot(cx - p.x, cz - p.z);
  if (dh > 3.6 || Math.abs(c.y - p.y) > 3.5) return goTo(g, a, bot, C, { x: cx, y: c.y, z: cz }, 2.4, null);
  // Don't wall ourselves in: never place into the cell we stand in.
  if (Math.floor(p.x) === c.x && Math.floor(p.z) === c.z && c.y >= Math.floor(p.y) - 0.5 && c.y <= p.y + 1.8) return { type: 'goto', x: cx + (p.x < cx ? -1.6 : 1.6), y: p.y, z: cz, near: 0.5 };
  bot.lookAt(cx, c.y + 0.5, cz);
  if (g.tickN >= (C.buildT ?? 0)) {
    C.buildT = g.tickN + BUILD_EVERY[(a.data.slot ?? 0) % 3] + (Math.random() < 0.3 ? 1 : 0);
    if (a.inv.selected !== slot.i) { a.inv.selected = slot.i; a.inv.touch?.(); }
    if (g.placeBlock(a, c.x, c.y, c.z, slot.fid)) { a.swing = 1; C.placed = (C.placed ?? 0) + 1; }
    else C.skip = { k: `${c.x},${c.y},${c.z}`, t: g.tickN + 40 };
  }
  return { type: 'hold', still: true };
}

// Pick the next cell of a list: this bot's share first, then the closest.
function nextCell(g, a, C, list) {
  const p = a.body.pos;
  const todo = list.filter((c) => !(C.skip && C.skip.t > g.tickN && C.skip.k === `${c.x},${c.y},${c.z}`) && placeable(g, a, c));
  if (!todo.length) return null;
  // Spread builders around the ring: start from an offset by slot, then go nearest.
  const share = todo[((a.data.slot ?? 0) * 7) % todo.length];
  if (Math.hypot(share.x + 0.5 - p.x, share.z + 0.5 - p.z) < 5) return share;
  let best = null, bd = Infinity;
  for (const c of todo.slice(0, 40)) { const dd = Math.hypot(c.x + 0.5 - p.x, c.z + 0.5 - p.z) + Math.abs(c.y - p.y); if (dd < bd) { bd = dd; best = c; } }
  return best;
}

// Build time: work through the plan (core ring, roof, outer ring).
function prepBuild(g, a, bot) {
  const C = a.data.ctf;
  const slot = blockSlot(a);
  const lobby = g.map.lobby ?? { x: W / 2, y: GY + 2, z: D / 2 };
  if (!slot) return { type: 'hold', look: { x: lobby.x, y: lobby.y + 1, z: lobby.z } };
  const plan = wallPlan(g, a.team);
  const c = nextCell(g, a, C, plan.core) ?? nextCell(g, a, C, plan.outer);
  if (!c) return { type: 'hold', look: { x: lobby.x, y: lobby.y + 1, z: lobby.z } };
  return buildAt(g, a, bot, C, c, slot);
}

// A 3-wide, 2-high wall across one of the lanes on our own half.
function pickChoke(g, a) {
  const mid = MID(g), names = Object.keys(g.map.lanes ?? {});
  if (!names.length) return null;
  const lane = g.map.lanes[names[Math.floor(Math.random() * names.length)]];
  const pts = a.team === RED ? lane : lane.slice().reverse();
  for (let i = 0; i < pts.length - 1; i++) {
    const P = pts[i], Q = pts[i + 1];
    const dm = Math.abs(P.x - mid);
    if (dm < 5 || dm > 16 || (a.team === RED ? P.x > mid : P.x < mid)) continue;
    const dx = Q.x - P.x, dz = Q.z - P.z, L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    const cells = [];
    for (let k = -1; k <= 1; k++) {
      const x = Math.floor(P.x + nx * k), z = Math.floor(P.z + nz * k);
      const b = standBase(g.world, x, z, Math.floor(P.y) - 1);
      if (b == null) continue;
      cells.push({ x, y: b, z }, { x, y: b + 1, z });
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}

// After build time: defenders at home repair the flag walls and sometimes
// barricade a lane. Returns a goal or null.
function buildJob(g, a, bot, C) {
  const slot = blockSlot(a);
  if (!slot) return null;
  const d = g.data, plan = wallPlan(g, a.team);
  const c = nextCell(g, a, C, plan.core);
  if (c) { C.lastJob = 'repair'; return buildAt(g, a, bot, C, c, slot); }
  if (C.choke === undefined) {
    d.chokes ??= [0, 0];
    C.choke = d.chokes[a.team] < 3 && Math.random() < 0.35 ? pickChoke(g, a) : null;
    if (C.choke) d.chokes[a.team]++;
  }
  if (C.choke) {
    const k = nextCell(g, a, C, C.choke);
    if (k) { C.lastJob = 'barricade'; return buildAt(g, a, bot, C, k, slot); }
    C.choke = null;
  }
  return null;
}

// Attackers close to the enemy flag dig through placed blocks that stand
// between them and the stand (the walls the defenders built), nearest first,
// two high so they can walk in.
function breach(g, a, bot, C, flag) {
  const p = a.body.pos, w = g.world;
  if (Math.hypot(flag.x - p.x, flag.z - p.z) > 11) return null;
  const ax = p.x, az = p.z, dx = flag.x - ax, dz = flag.z - az, L2 = dx * dx + dz * dz || 1;
  const segD = (x, z) => { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); return Math.hypot(ax + dx * t - x, az + dz * t - z); };
  const fy = Math.floor(flag.y);
  let best = null, bd = Infinity;
  for (let x = Math.floor(flag.x) - 7; x <= Math.floor(flag.x) + 6; x++) for (let z = Math.floor(flag.z) - 7; z <= Math.floor(flag.z) + 6; z++) {
    if (segD(x + 0.5, z + 0.5) > 1.1) continue;
    for (let y = fy - 1; y <= fy + 2; y++) {
      if (!w.isPlaced(x, y, z)) continue;
      const dd = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) + Math.abs(y - p.y) * 0.4;
      if (dd < bd) { bd = dd; best = { x, y, z }; }
    }
  }
  if (!best) return null;
  C.lastJob = 'breach';
  const cx = best.x + 0.5, cz = best.z + 0.5;
  if (Math.hypot(cx - p.x, cz - p.z) > 3.2 || Math.abs(best.y - p.y) > 3) return goTo(g, a, bot, C, { x: cx, y: p.y, z: cz }, 2.2, null);
  bot.lookAt(cx, best.y + 0.5, cz);
  if (g.tickN >= (C.breakT ?? 0)) { C.breakT = g.tickN + 5 + Math.floor(Math.random() * 3); if (g.breakBlock(a, best.x, best.y, best.z, true)) a.swing = 1; }
  return { type: 'hold', still: true };
}

// Attackers on their own half: if the route ends below a ledge they can't
// reach, pillar up with blocks (jump, place under your feet).
function pillarUp(g, a, bot, C) {
  const un = bot.unreachable;
  if (!un || g.tickN - un.t > 30) return null;
  const p = a.body.pos;
  if (un.y < p.y + 1.2 || Math.hypot(un.x - p.x, un.z - p.z) > 3) return null;
  const slot = blockSlot(a);
  const fx = Math.floor(p.x), fz = Math.floor(p.z);
  if (!slot || !g.mode.canBuild(g, a, fx, Math.floor(p.y), fz)) return null;
  if (a.body.onGround) { C.pillarY = Math.floor(p.y + 0.01); a.input.jump = true; }
  a.pitch += (1.45 - a.pitch) * 0.6;
  if (C.pillarY != null && p.y >= C.pillarY + 1.05 && g.world.get(fx, C.pillarY, fz) === B.AIR) {
    if (a.inv.selected !== slot.i) { a.inv.selected = slot.i; a.inv.touch?.(); }
    if (g.placeBlock(a, fx, C.pillarY, fz, slot.fid)) { a.swing = 1; C.pillarY = null; }
  }
  return { type: 'hold', still: true };
}
