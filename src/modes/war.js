// WAR: team deathmatch (Red vs Blue, 2v2 / 4v4 / 6v6) or, with team size 1,
// a free-for-all where everyone fights everyone (up to 12 players). Maps live
// in ./maps/war (canyon, snowy village, desert ruins, harbour, volcanic
// quarry), picked from the seed or forced with opts.map. Kits rotate every
// life (Rifleman, Scout, Sniper, Tank) unless you lock one in the shop (B).
// Guns go by level (see rankguns.js): a higher level unlocks better guns
// for every kit, and bots carry guns that match their own level.
// Teams: first to 40 eliminations, or the most after 6 minutes. FFA: first
// to 15 eliminations, or the most kills when time runs out.
import { ICON } from '../ui/icons.js';
import { B } from '../engine/world/blocks.js';
import { ITEMS, getItem } from '../engine/game/items.js';
import { GUNS } from '../engine/game/guns.js';
import WAR_MAPS from './maps/war/index.js';
import { pickMap, coverPoints } from './maps/arena.js';
import { canSee } from '../game/nav.js';
import { esc } from '../game/hud.js';
import { TPS, TEAMS } from '../game/runtime.js';
import { rankGun, byLevel, gunCards, gunLock, lvlOf } from './rankguns.js';
import { EXTRA_KITS } from './kitlist.js';   // 36 more kits, unlocked by level   // guns by player level, like Infection

const W = 128, D = 80, H = 48;
const GY = 12;                 // default ground block (maps give their own gy)
const RED = 0, BLUE = 1;
const PREP = 5 * TPS;
const ROUND = 6 * 60 * TPS;
const OVERTIME = 60 * TPS;
const WIN = 40;
const WIN_FFA = 15;
const PROTECT = 3 * TPS;
const FFA_RGB = [255, 214, 90];

// ------------------------------------------------------------ kits & guns

const KITS = {
  rifleman: { name: 'Rifleman', role: 'rifle', hp: 20, speed: 1, armor: [null, 'leather_chestplate', null, null], tag: 'AUTO RIFLE', desc: 'Auto rifle for any range', rarity: 'common' },
  scout: { name: 'Scout', role: 'shotgun', hp: 20, speed: 1.2, armor: null, tag: 'FAST + SHOTGUN', desc: 'Runs 20% faster, shotgun up close', rarity: 'rare' },
  sniper: { name: 'Sniper', role: 'sniper', hp: 18, speed: 1, armor: null, tag: 'LONG RANGE', desc: 'Scoped rifle, huge damage', rarity: 'epic' },
  tank: { name: 'Tank', role: 'melee', melee: 'diamond_sword', side: 'pistol_pip', hp: 24, speed: 0.95, armor: [null, 'chain_chestplate', 'leather_leggings', null], tag: 'SWORD + ARMOR', desc: 'Heavy armor and a big sword', rarity: 'legendary' },
};
const ORDER = ['rifleman', 'scout', 'sniper', 'tank'];
for (const k of EXTRA_KITS) {
  KITS[k.id] = { name: k.name, role: k.melee ? 'melee' : k.base === 'smg' ? 'rifle' : k.base, melee: k.melee, hp: k.hp, speed: k.speed, armor: k.armor, extra: k.extra, level: k.level, tag: k.tag, desc: k.desc, rarity: k.rarity };
  ORDER.push(k.id);
}
// Kits your level allows (the first four are always open).
const kitOpen = (g, a, id) => (KITS[id]?.level ?? 1) <= lvlOf(g, a);
// The kit a person gets next when rotating (skipping locked ones).
const peekNext = (g, a) => { for (let n = 1; n <= ORDER.length; n++) { const id = ORDER[((a.data.kitIdx ?? 0) + n) % ORDER.length]; if (kitOpen(g, a, id)) return id; } return 'rifleman'; };
const kitLockMsg = (id) => `Reach level ${KITS[id].level} to unlock the ${KITS[id].name} kit`;
const FALLBACK = { rifle: 'rifle', shotgun: 'shotgun', sniper: 'sniper', side: 'pistol_pip' };

// Sort every registered gun into a role, from its catalogue class (or its
// stats for guns without one). Specials like the Last Stand minigun stay out.
const ROLE_OF_CLASS = { ar: 'rifle', lmg: 'rifle', shotgun: 'shotgun', sniper: 'sniper', dmr: 'sniper', pistol: 'side' };
function gunPool() {
  const ids = new Set([...GUNS.filter((g) => !g.special).map((g) => g.id), 'rifle', 'shotgun', 'sniper', 'blaster']);
  const pool = { rifle: [], shotgun: [], sniper: [], side: [] };
  for (const id of ids) {
    const it = ITEMS[id];
    if (!it || it.kind !== 'gun' || /minigun/.test(id)) continue;
    const meta = GUNS.find((g) => g.id === id);
    const cls = String(meta?.cls ?? it.cls ?? '').toLowerCase();
    let role = ROLE_OF_CLASS[cls];
    if (!role && cls) continue;                // smg / blaster / heavy: not part of a war kit
    if (!role) {
      if ((it.pellets ?? 1) >= 3) role = 'shotgun';
      else if (it.damage >= 12 && !it.auto) role = 'sniper';
      else if (it.auto && (it.range ?? 40) >= 45) role = 'rifle';
      else role = 'side';
    }
    pool[role].push(id);
  }
  // Lowest level first: the classic starters lead, the best guns come last.
  for (const role of Object.keys(pool)) pool[role] = byLevel(pool[role]);
  return pool;
}
let POOL = null;
const roleGuns = (role) => { POOL ??= gunPool(); return POOL[role]?.length ? POOL[role] : [ITEMS[FALLBACK[role]] ? FALLBACK[role] : 'blaster']; };
// The gun of a role for this life, from what the player's level unlocks
// (their own pick from the Guns tab when they made one).
const gunFor = (g, a, role, life) => rankGun(g, a, roleGuns(role), life, a.data.gunPref?.[role]);
const ROLE_KIT = { rifle: 'Rifleman', shotgun: 'Scout', sniper: 'Sniper' };
const roleOf = (id) => ['rifle', 'shotgun', 'sniper', 'side'].find((r) => roleGuns(r).includes(id)) ?? null;

// ------------------------------------------------------------ rules helpers

function players(g) { return [...g.actors.values()].filter((a) => a.kind !== 'mob'); }
const teamCount = (g, t) => players(g).filter((a) => a.team === t).length;

const isFFA = (g) => !!g.data?.ffa;

function inBase(g, team, p) {
  if (isFFA(g) || (team !== RED && team !== BLUE)) return false;
  const r = g.map?.bases?.[team];
  return !!r && p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y >= r.y;
}

const elims = (a) => a.data.elims ?? 0;
function ranking(g) { return players(g).filter((a) => !a.spectator || elims(a) > 0).sort((p, q) => elims(q) - elims(p) || q.kills - p.kills || p.deaths - q.deaths); }

function protectedNow(g, a) { return (a.data.prot ?? 0) > g.tickN; }

function applyKit(g, a, kitId) {
  const k = KITS[kitId];
  a.data.kit = kitId;
  a.data.life = (a.data.life ?? 0) + 1;
  const life = a.data.life;
  const slots = [];
  if (k.melee) slots.push({ id: k.melee, count: 1 });
  else slots.push({ id: gunFor(g, a, k.role, life), count: 1 });
  slots.push({ id: k.side && ITEMS[k.side] ? k.side : gunFor(g, a, 'side', life), count: 1 });
  slots.push({ id: 'golden_apple', count: 1 });
  for (const e of k.extra ?? []) if (ITEMS[e.id]) slots.push({ ...e });
  const armor = (k.armor ?? [null, null, null, null]).map((id) => (id && ITEMS[id] ? { id, count: 1 } : null));
  g.setInventory(a, slots, armor);
  a.maxHp = k.hp; a.hp = k.hp; a.speedMul = k.speed;
  a.ammo = {}; a.reserve = {}; a.reload = 0; a.gunCd = 0;
  if (a.peer) g.sendTo(a, { t: 'war_ammo' });
  g.syncMe(a);
}

// A picked kit swaps in right away, in the countdown or mid-game (same life,
// so the guns don't skip ahead). `gun`: a new gun was picked for the kit in
// hand, so swap even when the kit stays the same.
function prepKit(g, a, gun = false) {
  const kit = a.data.kitPref ?? (gun ? a.data.kit : null);
  const ph = g.data?.phase;
  if ((ph !== 'prep' && ph !== 'play') || !a.alive || a.spectator || !kit || (kit === a.data.kit && !gun)) return false;
  // Mid-game: once every 10 seconds, health kept as a share (no free heal).
  const mid = ph === 'play';
  if (mid) {
    const wait = (a.data.kitSwapAt ?? -1e9) + 10 * TPS - g.tickN;
    if (wait > 0) return `Wait ${Math.ceil(wait / TPS)}s to switch kits again`;
    a.data.kitSwapAt = g.tickN;
  }
  const hpShare = a.maxHp ? a.hp / a.maxHp : 1;
  a.data.life = Math.max(0, (a.data.life ?? 1) - 1);
  applyKit(g, a, kit);
  if (mid) { a.hp = Math.max(1, Math.round(a.maxHp * hpShare)); g.syncMe(a); }
  return true;
}

// A gun picked in the Guns or Sidearms tab (or 'rotate' to go back to the
// best unlocked ones). Locked guns are refused with the level they need.
function pickGun(g, a, tab, id) {
  const prefs = (a.data.gunPref ??= {});
  let role;
  if (id === 'rotate') {
    if (tab === 'side') prefs.side = null; else prefs.rifle = prefs.shotgun = prefs.sniper = null;
    role = tab === 'side' ? 'side' : KITS[a.data.kit]?.role;
  } else {
    role = roleOf(id);
    if (!role || (tab === 'side') !== (role === 'side')) return false;
    const lock = gunLock(g, a, id);
    if (lock) return { ok: false, msg: lock };
    prefs[role] = id;
  }
  if (g.role === 'client') { g.net.send({ t: 'act', kind: 'war_gun', tab, gun: id }); return id === 'rotate' ? 'Best unlocked guns' : `${getItem(id)?.name ?? id} picked`; }
  // Swap in now when the kit in hand carries that gun.
  const k = KITS[a.data.kit];
  const inHand = k && (role === 'side' ? !k.side : !k.melee && k.role === role);
  const sw = inHand ? prepKit(g, a, true) : false;
  if (typeof sw === 'string') return sw;
  const name = id === 'rotate' ? 'Best unlocked guns' : getItem(id)?.name ?? id;
  return sw ? `${name} equipped` : `${name} from your next life`;
}

// Bots skip a kit their team already has enough of (a team of six snipers
// camping towers makes a dull war). People always get the next kit in line.
const KIT_CAP = { sniper: 2, melee: 2 };   // per team, by the kind of kit
function nextKit(g, a) {
  if (a.data.kitPref && KITS[a.data.kitPref] && kitOpen(g, a, a.data.kitPref)) return a.data.kitPref;
  for (let n = 0; n < ORDER.length; n++) {
    // People go round the kits in order; bots pick any kit their level allows.
    a.data.kitIdx = a.human ? ((a.data.kitIdx ?? -1) + 1) % ORDER.length : Math.floor(Math.random() * ORDER.length);
    const id = ORDER[a.data.kitIdx];
    if (!kitOpen(g, a, id)) continue;
    const role = KITS[id].role;
    if (a.human || !KIT_CAP[role]) return id;
    let have = 0;
    for (const o of players(g)) if (o !== a && o.team === a.team && KITS[o.data.kit]?.role === role) have++;
    if (have < KIT_CAP[role]) return id;
  }
  return 'rifleman';
}

function spawnFor(g, a) {
  if (isFFA(g)) {
    // Free-for-all: one of the spots furthest from everyone else alive.
    const others = players(g).filter((o) => o !== a && o.alive && !o.spectator);
    const list = g.map.ffaSpawns.map((s) => {
      let near = Infinity;
      for (const o of others) near = Math.min(near, Math.hypot(o.body.pos.x - s.x, o.body.pos.z - s.z));
      return { s, near };
    }).sort((u, v) => v.near - u.near);
    return list[Math.floor(Math.random() * Math.min(3, list.length))].s;
  }
  const list = g.map.teamSpawns[a.team === BLUE ? BLUE : RED];
  return list[Math.floor(Math.random() * list.length)];
}

function protect(g, a) {
  a.data.prot = g.tickN + PROTECT;
  g.fxAll({ k: 'burst', x: a.body.pos.x, y: a.body.pos.y + 1, z: a.body.pos.z, rgb: a.team === RED ? [255, 120, 110] : a.team === BLUE ? [110, 160, 255] : FFA_RGB, n: 18, o: { spread: 0.5, speed: 2 } });
}

function finish(g, winner) {
  const d = g.data;
  if (d.phase === 'over') return;
  d.phase = 'over';
  const all = players(g);
  if (d.ffa) {
    const top = ranking(g).slice(0, 3);
    const champ = winner && typeof winner === 'object' ? winner : null;
    if (champ) g.fxAll({ k: 'callout', html: `<b style="color:#ffe066">${esc(champ.name)}</b> <i>wins the war!</i>` });
    g.end({
      winners: champ ? [champ] : [],
      winTitle: 'VICTORY!',
      loseTitle: champ ? `${champ.name.toUpperCase().slice(0, 16)} WINS` : 'DRAW',
      text: top.map((a, i) => `${i + 1}. ${a.name} ${elims(a)}`).join(' · '),
    });
    return;
  }
  const name = winner === RED ? 'RED' : winner === BLUE ? 'BLUE' : null;
  if (name) g.fxAll({ k: 'callout', html: `<b style="color:${TEAMS[winner].css}">${name} TEAM</b> <i>wins the war!</i>` });
  g.end({
    winners: winner == null ? [] : all.filter((a) => a.team === winner),
    winTitle: 'VICTORY!',
    loseTitle: winner == null ? 'DRAW' : `${name} TEAM WINS`,
    text: `Red ${d.score[RED]} - ${d.score[BLUE]} Blue`,
  });
}

const fmt = (ticks) => { const s = Math.max(0, Math.ceil(ticks / TPS)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ------------------------------------------------------------ bots

// Can a bullet from a's eye reach t? Returns the aim height that works (body
// first, then head), or null.
function lineOfFire(g, a, t) {
  const e = { x: a.body.pos.x, y: a.body.pos.y + (a.body.sneaking ? 1.5 : 1.62), z: a.body.pos.z };
  for (const h of [1.15, 1.6, 0.5]) {
    const q = { x: t.body.pos.x, y: t.body.pos.y + h, z: t.body.pos.z };
    const dx = q.x - e.x, dy = q.y - e.y, dz = q.z - e.z, d = Math.hypot(dx, dy, dz);
    if (d < 0.5) return h;
    const hit = g.shotRay(e.x, e.y, e.z, dx / d, dy / d, dz / d, d - 0.3);   // what a bullet would hit
    if (!hit) return h;
  }
  return null;
}

function selectSlot(a, i) { if (a.inv.selected !== i && a.inv.slots[i]) { a.inv.selected = i; a.inv.touch(); } }

function gunUsable(a, slot) {
  const it = getItem(a.inv.slots[slot]?.id);
  if (!it || it.kind !== 'gun') return false;
  const mag = a.ammo[it.id] ?? it.mag;
  const res = a.reserve?.[it.id] ?? (it.reserve ?? it.mag * 3);
  return mag > 0 || res > 0;
}

// Pick what to hold for this distance and kit.
function chooseWeapon(a, kit, dist) {
  const primary = getItem(a.inv.slots[0]?.id);
  if (kit.role === 'melee') { if (dist > 7 && gunUsable(a, 1)) selectSlot(a, 1); else selectSlot(a, 0); return; }
  let slot = 0;
  if (kit.role === 'shotgun' && dist > (primary?.range ?? 18) * 0.85) slot = 1;
  if (kit.role === 'sniper' && dist < 9) slot = 1;
  if (!gunUsable(a, slot)) slot = slot ? 0 : 1;
  if (a.reload > 0 && slot === 0 && dist < 14 && gunUsable(a, 1) && kit.role !== 'sniper') slot = 1;
  selectSlot(a, slot);
}

function pickTarget(g, a, bot) {
  let best = null, bs = Infinity;
  const p = a.body.pos;
  const list = bot.enemies().map((t) => ({ t, d: Math.hypot(t.body.pos.x - p.x, t.body.pos.y - p.y, t.body.pos.z - p.z) })).sort((u, v) => u.d - v.d).slice(0, 4);
  for (const { t, d } of list) {
    if (d > 110) continue;
    if (protectedNow(g, t) || inBase(g, t.team, t.body.pos)) { if (d > 6) continue; }
    const aimY = lineOfFire(g, a, t);
    // Stick with the current target unless another is clearly better (no
    // flicking between two enemies every tick).
    const s = d * (aimY == null ? 3 : 1) * (0.6 + 0.4 * t.hp / t.maxHp) * (t === a.lastHurtBy && g.tickN - a.lastHurtAt < 80 ? 0.5 : 1) * (t.id === a.data.war?.tgId ? 0.55 : 1);
    if (s < bs) { bs = s; best = { t, d, aimY }; }
  }
  if (a.data.war) a.data.war.tgId = best?.t.id ?? null;
  return best;
}

function findCover(g, a, threat) {
  const p = a.body.pos, tp = threat.body.pos, w = g.world;
  const td = Math.hypot(p.x - tp.x, p.z - tp.z);
  const near = g.map.cover.filter((c) => Math.abs(c.x - p.x) < 10 && Math.abs(c.z - p.z) < 10 && Math.abs(c.y - p.y) < 3)
    .map((c) => ({ c, d: Math.hypot(c.x - p.x, c.z - p.z) })).sort((u, v) => u.d - v.d).slice(0, 14);
  for (const { c } of near) {
    if (Math.hypot(c.x - tp.x, c.z - tp.z) < td - 3) continue;            // not toward the threat
    if (canSee(w, tp.x, tp.y + 1.62, tp.z, c.x, c.y + 1.1, c.z)) continue;  // must hide us
    return c;
  }
  return null;
}

function laneTarget(g, a, W) {
  const lane = g.map.lanes[W.lane];
  const pts = a.team === BLUE ? lane.slice().reverse() : lane;
  const p = a.body.pos;
  if (W.wp == null) {
    // Start from the closest lane point that is ahead of us.
    let bi = 0, bd = Infinity;
    pts.forEach(([x, z], i) => { const dd = Math.hypot(x - p.x, z - p.z); if (dd < bd) { bd = dd; bi = i; } });
    W.wp = bi;
  }
  let [x, z] = pts[W.wp];
  if (Math.hypot(x - p.x, z - p.z) < 3.2) {
    W.wp++;
    if (W.wp >= pts.length) { W.wp = Math.floor(pts.length / 2) - 1; W.lane = ['north', 'center', 'south'][Math.floor(Math.random() * 3)]; return laneTarget(g, a, W); }
    [x, z] = pts[W.wp];
  }
  const y = g.world.surface(Math.floor(x), Math.floor(z), g.map.top ?? GY + 8);
  return { x, y, z };
}

// Free-for-all: wander between spawn spots, lane points and perches.
function roamTarget(g, a, Wd) {
  const p = a.body.pos;
  const pts = g.map.roam;
  if (!Wd.roam || Math.hypot(Wd.roam.x - p.x, Wd.roam.z - p.z) < 3 || g.tickN > Wd.roamT) {
    // Prefer somewhere 15..60 blocks away so bots cross the map.
    let c = null;
    for (let k = 0; k < 8; k++) { c = pts[Math.floor(Math.random() * pts.length)]; const dd = Math.hypot(c.x - p.x, c.z - p.z); if (dd > 15 && dd < 60) break; }
    Wd.roam = c;
    Wd.roamT = g.tickN + 20 * TPS;
  }
  return Wd.roam;
}

function aimAndFire(g, a, bot, tg, kit) {
  const t = tg.t;
  const tp = bot.perceive(t);
  const it = getItem(a.inv.heldId());
  if (!it || it.kind !== 'gun') return false;
  const dist = tg.d;
  const sniper = it.damage >= 12;
  const ey = (tg.aimY ?? 1.15) + bot.aimErr.pitch * (sniper ? 0.7 : 1.5);
  const ex = bot.aimErr.yaw * Math.min(dist, 30) * (sniper ? 0.3 : 0.22);
  const err = bot.lookAt(tp.x + ex * Math.cos(a.yaw), tp.y + ey, tp.z - ex * Math.sin(a.yaw), bot.d.turn * (sniper ? 1.1 : 1.5));
  // Fire once the crosshair is on the body (its angular half-width at this
  // range, plus a little slack); shotguns only need to be roughly on target.
  const body = Math.atan2(0.42, Math.max(1, dist));
  const tol = sniper ? Math.min(0.03, body * 0.8) : it.pellets > 1 ? Math.max(0.1, body * 1.6) : Math.min(0.12, body * 1.4 + 0.008);
  const Wd = a.data.war;
  // Snipers hold their aim steady for a moment before taking the shot.
  if (sniper && Wd) {
    if (err < tol * 2.5 && tg.aimY != null) Wd.steady = (Wd.steady ?? 0) + 1; else Wd.steady = 0;
    if (Wd.steady < ({ easy: 50, normal: 36, hard: 26, insane: 16 }[bot.diffName] ?? 36)) return false;
  }
  if (err < tol && tg.aimY != null && dist <= (it.range ?? 40) + 2) { g.useItem(a, true); if (Wd) Wd.steady = 0; return true; }
  return false;
}

function warThink(g, a, bot) {
  const d = g.data;
  if (!d || d.phase === 'over') return { type: 'hold' };
  const kit = KITS[a.data.kit] ?? KITS.rifleman;
  const Wd = a.data.war ??= { lane: ['center', 'north', 'south'][(a.data.slot ?? 0) % 3], wp: null, coverUntil: 0, cover: null, perch: null, perchT: 0, seed: Math.floor(Math.random() * 40), strafe: 1, strafeT: 0 };
  const p = a.body.pos;
  if (d.phase === 'prep') return { type: 'hold', look: { x: W / 2, y: (g.map.gy ?? GY) + 2, z: D / 2 } };
  const ffa = !!d.ffa;
  const tg = pickTarget(g, a, bot);
  // ---- Tank: close the distance and swing; sidearm on the way in.
  if (kit.role === 'melee') {
    if (tg && (tg.d < 30 || tg.t === a.lastHurtBy) && !inBase(g, tg.t.team, tg.t.body.pos)) {
      chooseWeapon(a, kit, tg.d);
      // The pistol is for finishing runners off, not for duels: short range,
      // in bursts, and always still closing in.
      const plink = tg.d < 18 && (g.tickN + Wd.seed) % 40 < 22;
      if (tg.d > 7 && tg.aimY != null && getItem(a.inv.heldId())?.kind === 'gun') {
        const pt = tg.t.body.pos;
        bot.goto(pt.x, pt.y, pt.z, { near: 2, sprint: true });
        if (plink) {
          const fwd = a.input.forward, str = a.input.strafe, jmp = a.input.jump, spr = a.input.sprint;
          aimAndFire(g, a, bot, tg, kit);
          Object.assign(a.input, { forward: fwd, strafe: str, jump: jmp, sprint: spr });
        }
        return { type: 'rush' };
      }
      selectSlot(a, 0);
      return { type: 'fight', target: tg.t, noRetreat: true, noGun: true };
    }
    const lt = ffa ? roamTarget(g, a, Wd) : laneTarget(g, a, Wd);
    return { type: 'goto', x: lt.x, y: lt.y, z: lt.z, near: 2, sprint: true };
  }
  // ---- Gunners.
  const hurt = g.tickN - a.lastHurtAt < 60;
  if (tg && tg.aimY != null) {
    chooseWeapon(a, kit, tg.d);
    // Scouts close in fast with the shotgun (pistol only in short bursts).
    if (kit.role === 'shotgun') {
      const sg = getItem(a.inv.slots[0]?.id);
      const sr = (sg?.range ?? 18) * 0.8;
      if (tg.d > sr) {
        const plink = tg.d < 30 && (g.tickN + Wd.seed) % 50 < 18 && gunUsable(a, 1);
        if (plink) { selectSlot(a, 1); aimAndFire(g, a, bot, tg, kit); bot.safeMove(0.6, Wd.strafe * 0.6, 2); return { type: 'plink' }; }
        if (gunUsable(a, 0)) selectSlot(a, 0);
        const pt = tg.t.body.pos;
        return { type: 'goto', x: pt.x, y: pt.y, z: pt.z, near: sr * 0.5, sprint: true };
      }
    }
    // Out of this gun's reach: keep advancing (on a path) until in range.
    const held = getItem(a.inv.heldId());
    const reach = (held?.kind === 'gun' ? held.range ?? 40 : 40) * 0.85;
    if (tg.d > reach && kit.role !== 'sniper') {
      const pt = tg.t.body.pos;
      return { type: 'goto', x: pt.x, y: pt.y, z: pt.z, near: reach * 0.6, sprint: tg.d > reach + 12 && !hurt };
    }
    // Duck behind cover to reload or when getting shredded.
    if ((a.reload > 0 || (a.hp < a.maxHp * 0.35 && hurt)) && g.tickN > Wd.coverUntil - 1) {
      const c = findCover(g, a, tg.t);
      if (c) { Wd.cover = c; Wd.coverUntil = g.tickN + 40 + Math.floor(Math.random() * 30); }
    }
    if (Wd.cover && g.tickN < Wd.coverUntil) {
      const c = Wd.cover;
      if (Math.hypot(c.x - p.x, c.z - p.z) > 0.8) return { type: 'goto', x: c.x, y: c.y, z: c.z, near: 0.6, sprint: true };
      a.input.sneak = true;
      bot.lookAt(tg.t.body.pos.x, tg.t.body.pos.y + 1.4, tg.t.body.pos.z);
      return { type: 'cover' };
    }
    Wd.cover = null;
    const fired = aimAndFire(g, a, bot, tg, kit);
    void fired;
    // Footwork: snipers hold still (crouched), others strafe and keep a good range.
    const it = getItem(a.inv.heldId());
    if (kit.role === 'sniper' && it?.damage >= 12) { a.input.sneak = tg.d > 14; return { type: 'snipe' }; }
    if (--Wd.strafeT <= 0) { Wd.strafe = -Wd.strafe; Wd.strafeT = 12 + Math.floor(Math.random() * 25); }
    const want = it?.pellets > 1 ? 6 : kit.role === 'rifle' ? 16 : 12;
    const fwd = tg.d > want + 8 ? 1 : tg.d < want - 6 ? -1 : 0;
    // Gunfight footwork from the survivor model (trained on real players) when close enough.
    const foe = tg.a ?? tg.target ?? tg.t ?? null;
    if (!(foe?.body && bot.learnedFoot(foe, 'survivor', 16))) bot.safeMove(fwd, Wd.strafe * 0.8, 2);
    if (a.body.collidedH && a.body.onGround) a.input.jump = true;
    return { type: 'firing' };
  }
  // Hurt and nothing to shoot: fall back to cover / regenerate.
  if (a.hp < a.maxHp * 0.45 && g.tickN - a.lastHurtAt < 120 && a.lastHurtBy?.alive) {
    const c = findCover(g, a, a.lastHurtBy);
    if (c) return { type: 'goto', x: c.x, y: c.y, z: c.z, near: 0.6, sprint: true };
  }
  // Heard an enemy that we can't see: turn and go to them if close.
  // (Close but hidden behind something: keep walking until there is a line
  // of fire, or two bots on either side of a pillar wait for each other forever.)
  if (tg && tg.d < 18 && kit.role !== 'sniper') { chooseWeapon(a, kit, tg.d); return { type: 'goto', x: tg.t.body.pos.x, y: tg.t.body.pos.y, z: tg.t.body.pos.z, near: tg.d < 4.5 ? 0.8 : 3, sprint: tg.d > 5 }; }
  // Snipers take a perch and watch the lanes.
  if (kit.role === 'sniper') {
    if (!Wd.perch || g.tickN > Wd.perchT) {
      const list = ffa ? [...g.map.perches[RED], ...g.map.perches[BLUE]] : g.map.perches[a.team === BLUE ? BLUE : RED];
      const c = list[Math.floor(Math.random() * list.length)];
      Wd.perch = { x: c.x, y: c.y, z: c.z };
      Wd.perchT = g.tickN + (25 + Math.random() * 20) * TPS;
    }
    const pc = Wd.perch;
    if (Math.hypot(pc.x - p.x, pc.z - p.z) > 1.2 || Math.abs(pc.y - p.y) > 1.5) return { type: 'goto', x: pc.x, y: pc.y, z: pc.z, near: 0.8, sprint: true };
    selectSlot(a, 0);
    const base = ffa ? Math.atan2(-(W / 2 - p.x), -(D / 2 - p.z)) : a.team === RED ? -Math.PI / 2 : Math.PI / 2;
    const look = Math.sin(g.tickN * 0.015 + Wd.seed) * 0.9 + base;
    bot.turnTo(look, 0.05, 0.08);
    a.input.sneak = true;
    return { type: 'watch' };
  }
  // Everyone else pushes their lane towards the middle and beyond.
  selectSlot(a, 0);
  const lt = ffa ? roamTarget(g, a, Wd) : laneTarget(g, a, Wd);
  return { type: 'goto', x: lt.x, y: lt.y, z: lt.z, near: 1.5, sprint: !hurt };
}

// Free-for-all scoring: the leader callout, the clock and overtime.
function tickFFA(g, d) {
  const rank = ranking(g);
  const top = rank[0];
  const tie = rank[1] && elims(rank[1]) === elims(top);
  const lead = top && !tie && elims(top) > 0 ? top.id : null;
  if (lead !== d.lead && lead != null && elims(top) >= 3) g.fxAll({ k: 'callout', html: `<b style="color:#ffe066">${esc(top.name)}</b> <i>takes the lead</i>` });
  d.lead = lead;
  if (d.overtime && lead != null) return finish(g, top);
  if (d.t === 60 * TPS) g.title(null, '1 MINUTE LEFT', '', 2, '#ffd23f');
  if (d.t <= 10 * TPS && d.t > 0 && d.t % TPS === 0) g.sound('tick');
  if (d.t <= 0) {
    if (lead != null) return finish(g, top);
    if (!d.overtime) { d.overtime = true; d.t = OVERTIME; g.title(null, 'OVERTIME', 'Break the tie: next elimination wins!', 3, '#ff8a2a'); g.sound('roar'); return; }
    return finish(g, rank[0] ?? null);
  }
}

// ------------------------------------------------------------ mode

export default {
  id: 'war',
  infiniteAmmo: true,   // reloads still happen, the reserve never runs out
  name: 'War',
  world: { size: [W, H, D], sky: 'day', fog: [70, 210] },
  players: 12,
  minPlayers: 2,
  music: 'war',
  lobbyTime: 15,
  rules: { build: false, breakAll: false, breakPlaced: false, pvp: true, fall: true, hunger: false, respawn: 60, voidY: -10, dropOnDeath: false, keepInventory: true, armorSlots: false, hpBar: true, regen: false, lateJoin: true, killBadge: true, botParkour: true, friendlyFire: false },
  generate(wld, r, opts = {}) {
    // Team size from the hub: 1 = free-for-all (12 players), else 2v2, 4v4
    // or 6v6 (default 6v6).
    const ts = Number(opts.game?.opts?.teamSize);
    this.players = ts === 1 ? 12 : ts >= 2 && ts <= 6 ? ts * 2 : 12;
    const { def, rand } = pickMap(WAR_MAPS, r, opts);
    this.world.sky = def.sky ?? 'day';
    this.world.fog = def.fog ?? [70, 210];
    const map = def.build(wld, rand, opts);
    map.id = def.id; map.name = def.name;
    map.cover = coverPoints(wld, 3, W - 3, 3, D - 3, map.top);
    // Roaming points for free-for-all bots.
    map.roam = [...map.ffaSpawns, ...Object.values(map.lanes).flat().map(([x, z]) => ({ x, y: wld.surface(Math.floor(x), Math.floor(z), map.top), z }))];
    return map;
  },

  teamName(g, team) { return team === RED ? 'Red' : team === BLUE ? 'Blue' : 'Solo'; },   // no team only happens in free-for-all (works on clients too)

  setup(g) {
    const ffa = Number(g.opts?.teamSize) === 1;
    g.data = { phase: 'prep', t: PREP, score: [0, 0], overtime: false, lead: null, ffa };
    const list = players(g);
    list.sort((p, q) => Number(q.human) - Number(p.human));
    list.forEach((a, i) => {
      a.team = ffa ? -1 : i % 2 === 0 ? RED : BLUE;
      a.data.slot = ffa ? i : Math.floor(i / 2);
      a.data.elims = 0;
      a.data.kitIdx = (a.data.slot + 3) % ORDER.length;   // spread the first kits across each team
      a.data.war = null;
      a.kills = 0; a.deaths = 0; a.score = 0;
      a.alive = true; a.spectator = false; a.hidden = false;
      applyKit(g, a, nextKit(g, a));
      const sp = spawnFor(g, a);
      g.teleport(a, sp.x + (Math.random() - 0.5), sp.y, sp.z + (Math.random() - 0.5), sp.yaw);
      g.updateActor(a);
      if (a.human) {
        if (ffa) g.title(a, 'FREE FOR ALL', `Everyone is an enemy · ${KITS[a.data.kit].name} · B to lock a kit`, 3, '#ffe066');
        else g.title(a, `YOU ARE ${a.team === RED ? 'RED' : 'BLUE'}`, `${KITS[a.data.kit].name} · press B to lock a kit`, 3, TEAMS[a.team].css);
      }
    });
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
        g.title(null, 'FIGHT!', d.ffa ? `First to ${WIN_FFA} eliminations wins` : `First team to ${WIN} eliminations wins`, 2.5, '#ffd23f');
        g.sound('go');
        for (const a of players(g)) protect(g, a);
      }
      return;
    }
    if (d.phase !== 'play') return;
    d.t--;
    const all = players(g);
    for (const a of all) {
      if (!a.alive || a.spectator) continue;
      // Spawn protection: a shimmer around you and a countdown.
      if (protectedNow(g, a)) {
        const p = a.body.pos;
        if (g.tickN % 4 === 0) g.fxAll({ k: 'burst', x: p.x, y: p.y + 0.2 + Math.random() * 1.6, z: p.z, rgb: a.team === RED ? [255, 150, 140] : a.team === BLUE ? [140, 185, 255] : FFA_RGB, n: 3, o: { spread: 0.45, speed: 0.5 } });
        if (a.human && g.tickN % 10 === 0) g.action(a, `<b style="color:#bff4ff">SPAWN PROTECTION</b> ${Math.ceil((a.data.prot - g.tickN) / TPS)}s`, 0.7);
      }
      // Fast shooter-style regen after 4 seconds without damage.
      if (g.tickN - a.lastHurtAt > 80 && a.hp < a.maxHp && g.tickN % 10 === 0) g.heal(a, 1);
      // Enemy bases are off limits.
      if (g.tickN % TPS === 0 && inBase(g, a.team === RED ? BLUE : RED, a.body.pos)) {
        g.damage(a, 4, 'zone');
        if (a.human) g.action(a, '<b style="color:#ff6b5a">Enemy base! Turn back</b>', 1);
      }
      // Restock ammo at home.
      if (g.tickN % TPS === 0 && (d.ffa ? g.tickN % (TPS * 4) === 0 : inBase(g, a.team, a.body.pos)) && a.reserve) {
        for (const s of a.inv.slots.slice(0, 3)) { const it = getItem(s?.id); if (it?.kind === 'gun') a.reserve[it.id] = Math.max(a.reserve[it.id] ?? 0, it.reserve ?? it.mag * 3); }
        if (a.peer && g.tickN % (TPS * 3) === 0) g.sendTo(a, { t: 'war_ammo', keepMag: true });
      }
    }
    if (d.ffa) return tickFFA(g, d);
    const lead = d.score[RED] === d.score[BLUE] ? null : d.score[RED] > d.score[BLUE] ? RED : BLUE;
    if (lead !== d.lead && lead != null && d.score[lead] >= 5) g.fxAll({ k: 'callout', html: `<b style="color:${TEAMS[lead].css}">${lead === RED ? 'RED' : 'BLUE'}</b> <i>takes the lead</i>` });
    d.lead = lead;
    if (d.score[RED] >= WIN || d.score[BLUE] >= WIN) return finish(g, d.score[RED] >= WIN ? RED : BLUE);
    if (d.t === 60 * TPS) g.title(null, '1 MINUTE LEFT', '', 2, '#ffd23f');
    if (d.t <= 10 * TPS && d.t > 0 && d.t % TPS === 0) g.sound('tick');
    if (d.t <= 0) {
      if (lead != null) return finish(g, lead);
      if (!d.overtime) { d.overtime = true; d.t = OVERTIME; g.title(null, 'OVERTIME', 'Next elimination wins!', 3, '#ff8a2a'); g.sound('roar'); return; }
      return finish(g, null);
    }
  },

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const kit = KITS[a.data.kit];
    const time = d.phase === 'prep' ? `${ICON.timer}${Math.ceil(d.t / TPS)}` : fmt(d.t);
    const banner = d.phase === 'prep' ? `<div class="start-banner">BATTLE STARTS IN <b>${Math.ceil(d.t / TPS)}s</b></div>` : d.overtime ? '<div class="start-banner">OVERTIME · <b>NEXT ELIMINATION WINS</b></div>' : '';
    const objective = banner + `<div class="vs"><div class="va" style="background:linear-gradient(#ff7a6a,#d8342a)">${d.score[RED]}<small style="font-size:13px;-webkit-text-stroke:3px #0c0826">RED</small></div><div class="vt">${time}</div><div class="vb"><small style="font-size:13px;-webkit-text-stroke:3px #0c0826">BLUE</small>${d.score[BLUE]}</div></div>`;
    const next = a.data.kitPref ? `${KITS[a.data.kitPref].name} (locked)` : KITS[peekNext(g, a)].name;
    if (d.ffa) {
      const rank = ranking(g);
      const leader = rank[0];
      const place = rank.indexOf(a) + 1;
      const lead = leader && leader !== a ? leader : rank[1];
      const objective = banner + `<div class="vs"><div class="va" style="background:linear-gradient(#ffe27a,#e0a020)">${elims(a)}<small style="font-size:13px;-webkit-text-stroke:3px #0c0826">YOU</small></div><div class="vt">${time}</div><div class="vb" style="background:linear-gradient(#c9a4ff,#7a4ae0)"><small style="font-size:13px;-webkit-text-stroke:3px #0c0826">${leader === a ? '2ND' : 'TOP'}</small>${lead ? elims(lead) : 0}</div></div>`;
      return {
        objective,
        board: {
          title: 'FREE FOR ALL',
          rows: [
            `Place <b>${place || '-'} / ${rank.length}</b>`,
            `Kit <b>${kit?.name ?? '-'}</b>`,
            `Next life <b>${next}</b>`,
            `K / D <b>${a.kills} / ${a.deaths}</b>`,
            `Goal <b>${WIN_FFA} kills</b>`,
            `Map <b>${g.map?.name ?? 'War'}</b>`,
            ...rank.slice(0, 5).map((x, i) => `<span${x === a ? ' class="me"' : ''} style="color:${x === a ? '#ffe066' : '#fff'}">${i + 1}. ${esc(x.name.slice(0, 11))}</span><b>${elims(x)}</b>`),
          ],
        },
      };
    }
    const mine = players(g).filter((x) => x.team === a.team).sort((p, q) => q.kills - p.kills).slice(0, 5);
    return {
      objective,
      board: {
        title: a.team === RED ? 'RED TEAM' : 'BLUE TEAM',
        rows: [
          `Kit <b>${kit?.name ?? '-'}</b>`,
          `Next life <b>${next}</b>`,
          `K / D <b>${a.kills} / ${a.deaths}</b>`,
          `Goal <b>${WIN} kills</b>`,
          `Map <b>${g.map?.name ?? 'War'}</b>`,
          ...mine.map((x) => `<span${x === a ? ' class="me"' : ''} style="color:${TEAMS[x.team].css}">${esc(x.name.slice(0, 12))}</span><b>${x.kills}</b>`),
        ],
      },
    };
  },

  isEnemy(g, a, b) {
    if (g.data?.phase !== 'play' || a === b || !b.alive || b.spectator) return false;
    return g.data.ffa ? true : a.team !== b.team;
  },

  onHit(g, a, t, dmg, o = {}) {
    if (g.data?.phase !== 'play') return false;
    if (protectedNow(g, t)) return false;
    if (protectedNow(g, a)) a.data.prot = 0;   // shooting ends your own spawn protection
    // Gunfights last longer: bullets do a bit over half damage to players.
    return o.gun ? dmg * 0.55 : dmg;
  },

  onDeath(g, t, by) {
    const d = g.data;
    if (d?.phase === 'play' && d.ffa && by && by !== t && players(g).includes(by)) {
      by.data.elims = elims(by) + 1;
      by.score += 10;
      by.data.streak = (by.data.streak ?? 0) + 1;
      const s = by.data.streak;
      if (s === 3 || s === 5 || s === 8) g.fxAll({ k: 'callout', html: `<b style="color:#ffe066">${esc(by.name)}</b> <i>${s === 3 ? 'is on a roll' : s === 5 ? 'is unstoppable' : 'is a war machine'}</i>` });
      for (const sl of by.inv.slots.slice(0, 2)) { const it = getItem(sl?.id); if (it?.kind === 'gun' && by.reserve) by.reserve[it.id] = (by.reserve[it.id] ?? 0) + it.mag; }
      if (by.human) g.sound('ding', by.body.pos);
      if (elims(by) >= WIN_FFA) { finish(g, by); return { respawn: 60 }; }
    } else if (d?.phase === 'play' && !d.ffa && by && by !== t && by.team !== t.team) {
      d.score[by.team]++;
      by.score += 10;
      by.data.streak = (by.data.streak ?? 0) + 1;
      const s = by.data.streak;
      if (s === 3 || s === 5 || s === 8) g.fxAll({ k: 'callout', html: `<b style="color:${TEAMS[by.team].css}">${esc(by.name)}</b> <i>${s === 3 ? 'is on a roll' : s === 5 ? 'is unstoppable' : 'is a war machine'}</i>` });
      // A kill refills a magazine's worth of reserve ammo.
      for (const sl of by.inv.slots.slice(0, 2)) { const it = getItem(sl?.id); if (it?.kind === 'gun' && by.reserve) by.reserve[it.id] = (by.reserve[it.id] ?? 0) + it.mag; }
      if (by.human) g.sound('ding', by.body.pos);
      if (d.overtime) { finish(g, by.team); return { respawn: 60 }; }
    }
    t.data.streak = 0;
    if (t.human && d?.phase === 'play') {
      const nk = t.data.kitPref ?? peekNext(g, t);
      g.action(t, `Next kit: <b>${KITS[nk].name}</b> · press <b>B</b> to choose`, 3);
    }
    return { respawn: 60 };
  },

  spawnPoint(g, a) { return spawnFor(g, a); },
  joinSpawn(g, a) { return isFFA(g) ? g.map.ffaSpawns[0] : g.map.teamSpawns[a?.team === BLUE ? BLUE : RED][0]; },

  onRespawn(g, a) {
    applyKit(g, a, nextKit(g, a));
    protect(g, a);
    const Wd = a.data.war;
    if (Wd) { Wd.wp = null; Wd.cover = null; Wd.perch = null; }
  },

  onJoin(g, a) {
    a.team = -1;
    if (!isFFA(g)) a.team = teamCount(g, RED) <= teamCount(g, BLUE) ? RED : BLUE;
    a.data.slot = isFFA(g) ? players(g).length : teamCount(g, a.team);
    a.data.elims ??= 0;
    a.data.kitIdx = a.data.slot % ORDER.length;
    applyKit(g, a, nextKit(g, a));
    const sp = spawnFor(g, a);
    g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
    if (g.data?.phase === 'play') protect(g, a);
    g.updateActor(a);
  },

  onLeave() {},

  canBuild() { return false; },
  canBreak() { return false; },

  // Kit picker for the B menu.
  shop(g, a) {
    const pref = a.data.kitPref ?? null;
    const life = (a.data.life ?? 0) + 1;
    const kitItem = (id) => {
      const k = KITS[id];
      const main = k.melee ?? gunFor(g, a, k.role, life);
      const side = k.side && ITEMS[k.side] ? k.side : gunFor(g, a, 'side', life);
      const mi = getItem(main), si = getItem(side);
            return {
        id, name: k.name, icon: main, rarity: k.rarity, level: k.level ?? 1, owned: true, selected: pref === id, tag: k.tag,
        // (Clients don't track lives, so only the host knows the exact next guns.)
        desc: g.role === 'client' ? `${k.desc}.` : `${k.desc}. Next: ${mi?.name ?? main} + ${si?.name ?? side}.`,
        stats: [
          { label: 'Health', value: k.hp / 26, text: String(k.hp * 5) },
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
    // Guns by level: every gun of the three gun kits, and the sidearms.
    const gp = a.data.gunPref ?? {};
    const rotate = (pick) => ({ id: 'rotate', name: 'Best Unlocked', icon: 'golden_apple', rarity: 'common', level: 1, owned: true, selected: !pick, tag: 'EVERY LIFE',
      desc: 'One of your three best unlocked guns, a different one every life.', verb: 'ROTATE', doneText: 'ROTATING' });
    const mains = ['rifle', 'shotgun', 'sniper'].flatMap((r) => gunCards(roleGuns(r), gp[r], ROLE_KIT[r].toUpperCase()));
    const sides = gunCards(roleGuns('side'), gp.side, 'SIDEARM');
    const ownMain = ['rifle', 'shotgun', 'sniper'].some((r) => gp[r]);
    return {
      title: 'War Kits',
      tabs: [
        { id: 'kits', title: 'Kits', items, note: 'A kit swaps in right away (once every 10 seconds in a match, health stays the same). Rotate changes kits each life.' },
        { id: 'guns', title: 'Guns', items: [rotate(ownMain), ...mains], note: 'Higher levels unlock better guns. Pick the gun each kit carries; it swaps in right away if that kit is in your hands.' },
        { id: 'side', title: 'Sidearms', items: [rotate(gp.side), ...sides], note: 'Higher levels unlock better sidearms. Your pick swaps in right away.' },
      ],
      select(game, actor, tab, id) {
        if (tab === 'guns' || tab === 'side') return pickGun(game, actor, tab, id);
        const kit = id === 'rotate' ? null : KITS[id] ? id : undefined;
        if (kit === undefined) return false;
        if (kit && !kitOpen(game, actor, kit)) return { ok: false, msg: kitLockMsg(kit) };
        actor.data.kitPref = kit;
        if (game.role === 'client') { game.net.send({ t: 'act', kind: 'war_kit', kit: id }); return kit ? `${KITS[kit].name} picked` : 'Kits rotate every life'; }
        const sw = kit ? prepKit(game, actor) : false;
        if (typeof sw === 'string') return sw;
        if (sw) return `${KITS[kit].name} equipped`;
        return kit ? `${KITS[kit].name} locked in for your next life` : 'Kits rotate every life';
      },
    };
  },

  onAction(g, a, m) {
    if (m.kind === 'war_gun') { const r = pickGun(g, a, m.tab === 'side' ? 'side' : 'guns', String(m.gun ?? '')); if (typeof r === 'string') g.action(a, r, 2); else if (r?.msg) g.action(a, r.msg, 2); return; }
    if (m.kind === 'war_kit') {
      if (KITS[m.kit] && !kitOpen(g, a, m.kit)) { g.action(a, kitLockMsg(m.kit), 2); return; }
      a.data.kitPref = m.kit === 'rotate' ? null : KITS[m.kit] ? m.kit : a.data.kitPref;
      const sw = prepKit(g, a);
      g.action(a, typeof sw === 'string' ? sw : sw ? `<b>${KITS[a.data.kit].name}</b> equipped` : a.data.kitPref ? `<b>${KITS[a.data.kitPref].name}</b> from your next life` : 'Kits rotate every life', 2);
    }
  },

  onClientMessage(g, m) {
    if (m.t !== 'war_ammo') return;
    const me = g.me;
    if (!m.keepMag) me.ammo = {};
    me.reserve = {};
    me.reload = 0;
  },

  botThink: warThink,
};
