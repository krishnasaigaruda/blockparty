// Survival World creatures, second batch: riding horses, tame wolves, foxes
// that run from you, ramming goats, hexers that lob splash hexes, and village
// folk who wander their village by day, go home at night, run from monsters
// and trade for emeralds.
//
// Riding (no runtime changes): the rider keeps simulating their own body as
// usual (so it works the same for the host and for clients), just faster and
// with a higher jump while mounted; the host snaps the horse under the rider
// every tick, and every machine draws the rider raised onto the horse's back
// and the horse locked under the rider. Right-click a horse with an empty
// hand to mount, sneak to get off.
import * as THREE from 'three';
import { getItem } from '../../engine/game/items.js';
import { BLOCKS } from '../../engine/world/blocks.js';
import { MOBS, nearestPlayer } from '../../game/mobs.js';
import { esc } from '../../game/hud.js';
import { canSee } from '../../game/nav.js';

const RIDE_SPEED = 1.95, RIDE_JUMP = 2, SEAT = 0.95;
const isMonster = (o) => o?.mob && o.alive && o.def?.hostile === 'always';

// ------------------------------------------------------------ install

export function installCreatures(g) {
  g.data.rides = new Map();      // host: riderId -> horseId
  g.data.vstock ??= {};          // villager id -> used count per offer (restocks at dawn)
  g.data.vdead ??= {};           // village key -> [house index] killed today
  g.data.tamed ??= [];           // saved tame wolves
  g.rideVis = new Map();         // every machine: riderId -> horseId
  g.saddled = new Set();         // every machine: saddled horse ids
  g.hexVis = new Map();          // every machine: flying hexes (visual)
  g.hexLive = new Map();         // host: flying hexes
  g.frameHooks.push((dt) => { try { creatureFrame(g, dt); } catch (e) { /* visual only */ } });
  g.tickHooks.push(() => localClicks(g));
  // E on a villager opens its trades too (E otherwise opens what you look at, or the bag).
  const prevE = g.keyHooks.get('KeyE');
  g.keyHooks.set('KeyE', (e) => {
    const t = g.aimActor, me = g.me;
    if (!e.repeat && t?.mob && t.alive && MOBS[t.mob]?.villager && me?.alive && g.state === 'playing') { me.data.clickT = g.tickN; request(g, { kind: 'vtrades', id: t.id }); return true; }
    return prevE ? prevE(e) : false;
  });
}

// ------------------------------------------------------------ local input

// Right-clicks on creatures (runs on every machine for its own player).
function localClicks(g) {
  const me = g.me, inp = g.input;
  if (!me?.alive || g.ui || !inp?.mouse?.rightPressed || g.state !== 'playing') return;
  if (g.tickN - (me.data.clickT ?? -99) < 6) return;
  const t = g.aimActor;
  if (!t?.mob || !t.alive) return;
  const def = MOBS[t.mob], held = me.inv.heldId();
  let kind = null;
  if (def.rideable && held === 'saddle' && !g.saddled.has(t.id)) kind = 'saddle';
  else if (def.rideable && !g.rideVis.has(me.id) && !g.saddled.has(t.id) && !held) { g.hud.showTip?.('This horse needs a <b>saddle</b> first. Hold one and right-click it', 2.5); me.data.clickT = g.tickN; return; }
  else if (def.rideable && !held && !g.rideVis.has(me.id)) kind = 'mount';
  else if (t.mob === 'wolf' && held === 'raw_meat') kind = 'tame';
  else if (def.villager) kind = 'vtrades';
  if (!kind) return;
  me.data.clickT = g.tickN;
  request(g, { kind, id: t.id });
}

function request(g, m) {
  if (g.role === 'client') g.net.send({ t: 'act', ...m });
  else creatureAction(g, g.me, m);
}

// mode.onAction (host). Returns true when handled.
export function creatureAction(g, a, m) {
  const t = typeof m.id === 'string' ? g.actors.get(m.id) : null;
  const near = (lim) => t && t.alive && Math.hypot(t.body.pos.x - a.body.pos.x, t.body.pos.y - a.body.pos.y, t.body.pos.z - a.body.pos.z) < lim;
  switch (m.kind) {
    case 'saddle':
      if (t?.def?.rideable && near(5) && !t.data.saddled && a.inv.count('saddle') > 0) {
        a.inv.remove('saddle', 1); g.syncMe?.(a); t.data.saddled = true; g.fxAll({ k: 'saddle', id: t.id });
      }
      return true;
    case 'mount': if (t?.def?.rideable && t.data.saddled && near(5)) mount(g, a, t); return true;
    case 'dismount': dismount(g, a); return true;
    case 'tame': if (t?.mob === 'wolf' && near(5)) tame(g, a, t); return true;
    case 'vtrades':
      if (t?.def?.villager && near(6)) {
        const lines = LINES[t.def.villager] ?? LINES.farmer;
        t.data.lookAt = a;
        g.sendTo(a, { t: 'vtrades', id: t.id, name: t.def.name, offers: offersOf(g, t), line: lines[Math.floor(Math.random() * lines.length)] });
        g.fxAll({ k: 'sound', name: 'pop', at: { ...t.body.pos }, r: 12 });
      }
      return true;
    case 'vbuy': {
      if (!t?.def?.villager || !near(7)) return true;
      const msg = villagerBuy(g, a, t, m.i | 0);
      g.sendTo(a, { t: 'vtrades', id: t.id, name: t.def.name, offers: offersOf(g, t), msg, update: true });
      return true;
    }
    default: return false;
  }
}

// mode.onClientMessage: the trade screen. Returns true when handled.
export function creatureClientMessage(g, m) {
  if (m.t !== 'vtrades') return false;
  if (m.update && g.ui !== 'vtrade') return true;
  showTrades(g, m);
  return true;
}

// ------------------------------------------------------------ riding

function mount(g, a, horse) {
  const d = g.data;
  if (d.rides.has(a.id) || horse.data.rider) return;
  d.rides.set(a.id, horse.id);
  horse.data.rider = a.id;
  a.speedMul = RIDE_SPEED;
  g.syncMe(a);
  g.teleport(a, horse.body.pos.x, horse.body.pos.y + 0.05, horse.body.pos.z, a.yaw);
  g.fxAll({ k: 'ride', r: a.id, h: horse.id });
}

export function dismount(g, a) {
  const d = g.data, hid = d.rides.get(a.id);
  if (hid == null) return;
  d.rides.delete(a.id);
  const horse = g.actors.get(hid);
  if (horse) { horse.data.rider = null; horse.data.home = { ...horse.body.pos }; horse.body.h = horse.def.height; }
  if (a.speedMul === RIDE_SPEED) a.speedMul = 1;
  g.syncMe(a);
  g.fxAll({ k: 'ride', r: a.id, h: null });
}

export const ridingOf = (g, a) => g.data.rides?.get(a.id) ?? null;

// Host, every tick: horses follow their riders.
function tickRides(g) {
  const d = g.data;
  for (const [rid, hid] of d.rides) {
    const r = g.actors.get(rid), h = g.actors.get(hid);
    if (!r || !h || !r.alive || !h.alive || r.spectator) { if (r) dismount(g, r); else { d.rides.delete(rid); if (h) h.data.rider = null; g.fxAll({ k: 'ride', r: rid, h: null }); } continue; }
    if (r.body.sneaking) { dismount(g, r); continue; }
    const p = r.body.pos, b = h.body;
    b.prev.x = b.pos.x; b.prev.y = b.pos.y; b.prev.z = b.pos.z;
    b.pos.x = p.x; b.pos.y = p.y; b.pos.z = p.z;
    b.vel.x = r.body.vel.x; b.vel.y = 0; b.vel.z = r.body.vel.z;
    b.fallDistance = 0;
    h.yaw = r.yaw;
    if (r.speedMul !== RIDE_SPEED && !r.data.slowUntil) { r.speedMul = RIDE_SPEED; g.syncMe(r); }
  }
  // Late joiners learn who rides what.
  if (g.tickN % 100 === 0 && d.rides.size) g.fxAll({ k: 'rides', list: [...d.rides.entries()] });
  if (g.tickN % 100 === 50) { const s = []; for (const o of g.actors.values()) if (o.data?.saddled && o.alive) s.push(o.id); if (s.length) g.fxAll({ k: 'saddles', list: s }); }
}

function setRideVis(g, r, h) {
  const was = g.rideVis.get(r);
  if (was != null) { const hv = g.actors.get(was); if (hv) hv.body.h = hv.def?.height ?? hv.body.h; }
  if (h) g.rideVis.set(r, h); else g.rideVis.delete(r);
  if (r === g.myId) {
    const me = g.me;
    me.jumpBoost = h ? RIDE_JUMP : 0;
    if (h) { me.speedMul = RIDE_SPEED; g.playFx?.({ k: 'action', to: null, html: 'Riding · <b>WASD</b> to steer · <b>sneak</b> to get off', sec: 3 }); }
    else if (me.speedMul === RIDE_SPEED) me.speedMul = 1;
  }
}

// ------------------------------------------------------------ taming

function tame(g, a, w) {
  if (w.data.owner) { g.action(a, w.data.owner === a.name ? 'This wolf is already yours' : `This wolf belongs to <b>${esc(w.data.owner)}</b>`, 2); return; }
  if (g.heldOf(a) !== 'raw_meat' || a.inv.count('raw_meat') < 1) return;
  a.inv.remove('raw_meat', 1);
  g.sendInv(a);
  const p = w.body.pos;
  if (Math.random() < 0.4) {
    w.data.owner = a.name;
    w.name = `${a.name}'s Wolf`;
    w.lastHurtBy = null;
    g.updateActor(w);
    g.fxAll({ k: 'hearts', x: p.x, y: p.y + 1, z: p.z });
    g.action(a, 'The wolf is now <b>yours</b> · it follows you and fights for you', 3);
  } else g.fxAll({ k: 'smokepuff', x: p.x, y: p.y + 1, z: p.z });
}

// ------------------------------------------------------------ behaviours (host)

// botThink for mobs: returns a goal, or null to use mobGoal.
export function creatureGoal(g, a, bot) {
  const d = a.def, st = a.data;
  if (st.rider) return { type: 'custom' };
  if (d.villager) return villagerGoal(g, a, bot);
  if (a.mob === 'wolf' && st.owner) return wolfGoal(g, a, bot);
  if (d.caster) return hexerGoal(g, a, bot);
  if (a.mob === 'fox') {
    const n = nearestPlayer(g, a, 9);
    if (n.actor && !n.actor.body.sneaking) { a.speedMul = 1.35; return { type: 'flee', from: n.actor }; }
    a.speedMul = 1;
    return null;
  }
  if (a.mob === 'goat') return goatGoal(g, a, bot);
  if (d.shade) return shadeGoal(g, a);
  return null;
}

// Shade: freezes while any player nearby looks at it (and can see it), then
// creeps up again the moment they look away.
function shadeGoal(g, a) {
  const p = a.body.pos;
  if ((g.tickN + (a.id.length * 3)) % 4 === 0) {
    a.data.watched = false;
    for (const o of g.actors.values()) {
      if (!o.human || !o.alive || o.spectator) continue;
      const q = o.body.pos, dx = p.x - q.x, dy = p.y + 1.2 - (q.y + 1.62), dz = p.z - q.z, d = Math.hypot(dx, dy, dz);
      if (d > 40 || d < 0.1) continue;
      const lx = -Math.sin(o.yaw) * Math.cos(o.pitch), ly = -Math.sin(o.pitch), lz = -Math.cos(o.yaw) * Math.cos(o.pitch);
      if ((lx * dx + ly * dy + lz * dz) / d > 0.8 && canSee(g.world, q.x, q.y + 1.62, q.z, p.x, p.y + 1.2, p.z)) { a.data.watched = true; break; }
    }
  }
  if (a.data.watched) { a.speedMul = 0; a.body.vel.x = a.body.vel.z = 0; return { type: 'hold' }; }
  a.speedMul = 1.1;
  return null;
}

function wolfGoal(g, a, bot) {
  const st = a.data, now = g.tickN;
  let owner = null;
  for (const o of g.actors.values()) if (o.human && o.name === st.owner && o.alive) { owner = o; break; }
  a.speedMul = 1.15;
  if (!owner) return { type: 'wander', radius: 6, center: st.home ?? a.body.pos };
  // Who to bite: what hurt the owner, what the owner hit, or a monster close by.
  let t = st.target?.alive && now - (st.targetAt ?? 0) < 300 ? st.target : null;
  if (!t && owner.lastHurtBy?.mob && owner.lastHurtBy.alive && now - owner.lastHurtAt < 200) t = owner.lastHurtBy;
  if (!t && owner.data.lastHit?.t?.mob && owner.data.lastHit.t.alive && now - owner.data.lastHit.at < 200 && owner.data.lastHit.t !== a) t = owner.data.lastHit.t;
  if (!t && (now + bot.slot) % 10 === 0) {
    for (const o of g.actors.values()) if (isMonster(o) && Math.hypot(o.body.pos.x - owner.body.pos.x, o.body.pos.z - owner.body.pos.z) < 9) { t = o; break; }
  }
  if (t && t !== st.target) { st.target = t; st.targetAt = now; }
  const op = owner.body.pos, p = a.body.pos;
  const dOwner = Math.hypot(op.x - p.x, op.z - p.z);
  if (dOwner > 26 || Math.abs(op.y - p.y) > 12) {
    g.teleport(a, op.x + (Math.random() - 0.5) * 2, op.y + 0.1, op.z + (Math.random() - 0.5) * 2);
    st.target = null;
    return { type: 'hold' };
  }
  if (t && Math.hypot(t.body.pos.x - op.x, t.body.pos.z - op.z) < 18) return { type: 'fight', target: t, noRetreat: true, noGun: true };
  st.target = null;
  st.home = { ...op };
  if (dOwner > 3.5) return { type: 'follow', target: owner, dist: 2.4 };
  return { type: 'hold', still: true };
}

// Goats now and then lower their heads and ram a player who comes too close.
function goatGoal(g, a, bot) {
  const st = a.data;
  if (a.lastHurtBy && g.tickN - a.lastHurtAt < 600) return null;    // provoked: mobGoal fights
  st.ramCd = (st.ramCd ?? 200 + Math.random() * 400) - 1;
  if (st.ramT > 0) {
    st.ramT--;
    const t = st.ramTarget;
    if (!t?.alive) { st.ramT = 0; return null; }
    const p = a.body.pos, q = t.body.pos, dist = Math.hypot(q.x - p.x, q.z - p.z);
    a.speedMul = 1.9;
    if (dist < 1.5) {
      g.damage(t, 2, 'melee', a);
      g.knock(t, (q.x - p.x) / (dist || 1), (q.z - p.z) / (dist || 1), 1.4, 0.35);
      g.fxAll({ k: 'sound', name: 'impact', at: { x: p.x, y: p.y, z: p.z }, r: 16 });
      st.ramT = 0; st.ramCd = 500 + Math.random() * 600; a.speedMul = 1;
      return { type: 'hold' };
    }
    return { type: 'goto', x: q.x, y: q.y, z: q.z, near: 0.5, sprint: true };
  }
  a.speedMul = 1;
  if (st.ramCd <= 0) {
    const n = nearestPlayer(g, a, 9);
    if (n.actor && n.dist > 3 && bot.visibleNow?.(n.actor) !== false) { st.ramT = 50; st.ramTarget = n.actor; }
    else st.ramCd = 100;
  }
  return null;
}

// Hexers keep their distance and lob splash hexes that hurt and slow.
function hexerGoal(g, a, bot) {
  const st = a.data;
  st.home ??= { ...a.body.pos };
  const t = bot.nearestEnemy(22);
  if (!t) { st.cast = 0; return { type: 'wander', radius: 10, center: st.home }; }
  const p = a.body.pos, q = t.body.pos, dist = Math.hypot(q.x - p.x, q.z - p.z);
  if (!bot.visibleNow(t) || dist > 15) { st.cast = 0; return { type: 'fight', target: t, noRetreat: true, noGun: true, noMelee: true }; }
  bot.lookAt(q.x, q.y + 1, q.z, 0.4);
  if ((st.strafeT = (st.strafeT ?? 0) - 1) <= 0 || a.body.collidedH) { st.strafeDir = -(st.strafeDir ?? 1); st.strafeT = 30 + Math.random() * 40; }
  bot.safeMove(dist < 6 ? -1 : dist > 11 ? 1 : 0, st.strafeDir * 0.6, 3);
  if (a.body.collidedH && a.body.onGround) a.input.jump = true;
  st.cast = (st.cast ?? 0) + 1;
  if (st.cast > (st.castNeed ?? 50)) { st.cast = 0; st.castNeed = 45 + Math.random() * 40; throwHex(g, a, t); a.swing = 1; }
  // Patch itself up when hurt.
  if (a.hp < a.maxHp * 0.4 && !st.healed) { st.healed = true; a.hp = Math.min(a.maxHp, a.hp + 10); g.fxAll({ k: 'hearts', x: p.x, y: p.y + 2, z: p.z }); }
  return { type: 'custom' };
}

function throwHex(g, a, t) {
  const e = { x: a.body.pos.x, y: a.body.pos.y + 1.6, z: a.body.pos.z }, q = t.body.pos;
  const dx = q.x - e.x, dz = q.z - e.z, hd = Math.hypot(dx, dz) || 0.1;
  const flight = Math.max(10, hd / 0.7);
  const vx = dx / flight, vz = dz / flight, vy = (q.y + 0.8 - e.y) / flight + 0.5 * 0.05 * flight;
  const id = (g.hexSeq = (g.hexSeq ?? 0) + 1);
  g.hexLive.set(id, { id, x: e.x, y: e.y, z: e.z, vx, vy, vz, by: a, age: 0 });
  g.fxAll({ k: 'hex', id, x: e.x, y: e.y, z: e.z, vx, vy, vz });
}

function tickHexes(g) {
  const w = g.world;
  for (const h of g.hexLive.values()) {
    h.x += h.vx; h.y += h.vy; h.z += h.vz; h.vy -= 0.05; h.age++;
    let hit = h.age > 100 || BLOCKS[w.get(Math.floor(h.x), Math.floor(h.y), Math.floor(h.z))]?.solid;
    if (!hit) for (const o of g.actors.values()) {
      if (o === h.by || !o.alive || o.spectator || (o.mob && !o.data.owner && !o.def.villager)) continue;
      const P = o.body.pos;
      if (Math.abs(P.x - h.x) < o.body.hw + 0.3 && Math.abs(P.z - h.z) < o.body.hw + 0.3 && h.y > P.y - 0.2 && h.y < P.y + o.body.h + 0.2) { hit = true; break; }
    }
    if (!hit) continue;
    g.hexLive.delete(h.id);
    g.fxAll({ k: 'hexpop', id: h.id, x: h.x, y: h.y, z: h.z });
    for (const o of g.actors.values()) {
      if (!o.alive || o.spectator || o === h.by || (o.mob && !o.data.owner && !o.def.villager)) continue;
      const P = o.body.pos, dd = Math.hypot(P.x - h.x, P.y + 0.8 - h.y, P.z - h.z);
      if (dd > 2.8) continue;
      g.damage(o, 4 * (1 - dd / 3.5), 'magic', h.by);
      if (!o.mob) { o.data.slowUntil = g.tickN + 80; o.speedMul = 0.55; g.syncMe(o); }
    }
  }
}

// ------------------------------------------------------------ villagers

// Offers: [pay item, pay count, get item, get count, stock per day].
const OFFERS = {
  farmer: [['block:78', 4, 'emerald', 1, 8], ['apple', 8, 'emerald', 1, 8], ['melon_slice', 12, 'emerald', 1, 8], ['emerald', 1, 'bread', 4, 12], ['emerald', 2, 'pumpkin_pie', 3, 6]],
  smith: [['coal', 14, 'emerald', 1, 10], ['iron_ingot', 4, 'emerald', 1, 8], ['emerald', 3, 'iron_pickaxe', 1, 3], ['emerald', 4, 'iron_sword', 1, 3], ['emerald', 6, 'iron_chestplate', 1, 2]],
  librarian: [['silk', 8, 'emerald', 1, 8], ['stick', 24, 'emerald', 1, 8], ['emerald', 1, 'glass_bottle', 3, 8], ['emerald', 2, 'block:131', 2, 6], ['emerald', 3, 'block:81', 2, 4]],
  butcher: [['raw_meat', 8, 'emerald', 1, 10], ['raw_bird', 8, 'emerald', 1, 10], ['emerald', 1, 'steak', 3, 10], ['emerald', 1, 'roast_bird', 4, 10]],
  healer: [['bone', 10, 'emerald', 1, 8], ['emerald', 2, 'heal_potion', 1, 4], ['emerald', 3, 'regen_potion', 1, 3], ['emerald', 2, 'night_potion', 1, 3], ['emerald', 5, 'golden_apple', 1, 2]],
};
const vid = (a) => a.data.vid ?? a.id;
// What a villager says when you open their trades.
const LINES = {
  farmer: ['Fresh from the fields today!', 'The wheat grew tall this year.', 'Bring me crops and I will pay you well.'],
  smith: ['Good steel never lets you down.', 'Mind the sparks, friend.', 'Iron in, tools out.'],
  librarian: ['Quiet, please. How can I help?', 'Knowledge is worth more than gold.', 'I could always use more string.'],
  butcher: ['Best cuts in the village!', 'Hungry? You came to the right place.', 'Bring me raw meat and I will pay.'],
  healer: ['Hurt? I have just the thing.', 'Stay safe out there after dark.', 'A potion a day keeps the zombies away.'],
};

function offersOf(g, a) {
  const list = OFFERS[a.def.villager] ?? [];
  const used = g.data.vstock[vid(a)] ?? [];
  return list.map(([pay, pn, get, gn, stock], i) => ({ pay, pn, get, gn, left: Math.max(0, stock - (used[i] ?? 0)) }));
}

function villagerBuy(g, a, v, i) {
  const o = OFFERS[v.def.villager]?.[i];
  if (!o) return '';
  const [pay, pn, get, gn, stock] = o;
  const used = (g.data.vstock[vid(v)] ??= []);
  if ((used[i] ?? 0) >= stock) return 'Sold out until tomorrow';
  if (a.inv.count(pay) < pn) return `You need ${pn} ${getItem(pay)?.name ?? pay}`;
  a.inv.remove(pay, pn);
  const left = a.inv.add(get, gn);
  if (left > 0) g.spawnDrop(get, left, a.body.pos.x, a.body.pos.y + 1, a.body.pos.z);
  g.sendInv(a);
  used[i] = (used[i] ?? 0) + 1;
  v.data.lookAt = a;
  g.fxAll({ k: 'sound', name: 'coin', at: { ...v.body.pos }, r: 12 });
  return `Traded for ${gn} ${getItem(get)?.name ?? get}`;
}

function showTrades(g, m) {
  let el = document.getElementById('trade-pop');
  if (!el) { el = document.createElement('div'); el.id = 'trade-pop'; document.body.appendChild(el); }
  const nm = (id, n) => `${n}x ${esc(getItem(id)?.name ?? id)}`;
  const rows = m.offers.map((o, i) => `<div class="tp-row" style="gap:10px;align-items:center"><span>${nm(o.pay, o.pn)} &rarr; <b>${nm(o.get, o.gn)}</b></span>
    <span style="margin-left:auto;opacity:.75">${o.left ? `${o.left} left` : 'sold out'}</span>
    <button class="btn btn-green" data-vbuy="${i}" ${o.left ? '' : 'disabled'} style="padding:4px 12px">Trade</button></div>`).join('');
  if (m.line) g.vline = m.line;
  const line = m.update ? g.vline : m.line;
  el.innerHTML = `<div class="tp-card"><div class="tp-title">${esc(m.name)}</div>${line ? `<div class="tp-row" style="font-style:italic;opacity:.9"><span>&ldquo;<i>${esc(line)}</i>&rdquo;</span></div>` : ''}${rows}
    <div class="tp-row" style="opacity:.7"><span>Stock refills every morning</span></div>
    <div class="tp-btns"><button class="btn btn-wood" data-tclose>Close</button></div><div class="tp-msg">${esc(m.msg ?? '')}</div></div>`;
  el.classList.add('on');
  if (g.ui !== 'vtrade') { g.input.unlock(); g.ui = 'vtrade'; }
  const close = () => { el.classList.remove('on'); g.ui = null; g.input.lock(); };
  el.onclick = (e) => {
    if (e.target.closest('[data-tclose]')) return close();
    const b = e.target.closest('[data-vbuy]');
    if (b && !b.disabled) request(g, { kind: 'vbuy', id: m.id, i: +b.dataset.vbuy });
  };
}

// Wander the village by day, go home at night, run from monsters.
function villagerGoal(g, a, bot) {
  const st = a.data, p = a.body.pos;
  a.speedMul = 1;
  if ((g.tickN + bot.slot) % 10 === 0) {
    st.threat = null;
    for (const o of g.actors.values()) if (isMonster(o) && Math.hypot(o.body.pos.x - p.x, o.body.pos.z - p.z) < 10 && Math.abs(o.body.pos.y - p.y) < 5) { st.threat = o; break; }
  }
  if (st.threat?.alive) { a.speedMul = 1.5; return { type: 'flee', from: st.threat }; }
  if (st.lookAt && g.tickN % 200 < 60 && st.lookAt.alive) { const q = st.lookAt.body.pos; bot.lookAt(q.x, q.y + 1.5, q.z, 0.3); return { type: 'custom' }; }
  const home = st.home;
  if (g.isNight() && home) {
    if (Math.hypot(home.x - p.x, home.z - p.z) > 1.2 || Math.abs(home.y - p.y) > 1.5) return { type: 'goto', x: home.x, y: home.y, z: home.z, near: 0.8 };
    return { type: 'hold', still: true };
  }
  if ((st.idleT = (st.idleT ?? Math.random() * 80) - 1) <= 0) { st.strolling = !st.strolling; st.idleT = st.strolling ? 80 + Math.random() * 120 : 40 + Math.random() * 100; bot.wanderTo = null; }
  if (!st.strolling) {
    const n = nearestPlayer(g, a, 5);
    if (n.actor) { const q = n.actor.body.pos; bot.lookAt(q.x, q.y + 1.5, q.z, 0.2); }
    return { type: 'hold', still: true };
  }
  return { type: 'wander', radius: 11, center: st.center ?? home ?? p };
}

// Host: keep each village near a player populated (one villager per house,
// minus those killed today); folk far from everyone are put away and come
// back when someone returns.
function tickVillages(g) {
  const T = g.map.terrain, d = g.data;
  if (!T?.villages) return;
  const humans = [...g.actors.values()].filter((a) => a.human && a.alive && !a.spectator);
  const alive = new Map();
  for (const a of g.actors.values()) if (a.def?.villager && a.alive) alive.set(a.data.vid, a);
  for (const v of T.villages) {
    const close = humans.some((h) => Math.hypot(h.body.pos.x - v.x, h.body.pos.z - v.z) < 90);
    if (!close) continue;
    const dead = d.vdead[v.key] ?? [];
    v.houses.forEach((hs, i) => {
      const id = `${v.key}#${i}`;
      if (alive.has(id) || dead.includes(i) || !hs.prof) return;
      const w = g.world;
      // Wait until the house's columns are generated.
      if (!w.get(Math.floor(hs.x), Math.floor(hs.y) - 1, Math.floor(hs.z))) return;
      const m = g.spawnMob(`villager_${hs.prof}`, hs.x, hs.y + 0.05, hs.z, { vid: id, vkey: v.key, home: { x: hs.x, y: hs.y, z: hs.z }, center: { x: v.x, y: v.y, z: v.z } });
      m.yaw = Math.random() * Math.PI * 2;
    });
  }
  for (const a of alive.values()) {
    let near = Infinity;
    for (const h of humans) near = Math.min(near, Math.hypot(h.body.pos.x - a.body.pos.x, h.body.pos.z - a.body.pos.z));
    if (near > 140) g.removeActor(a);
  }
}

// ------------------------------------------------------------ host tick, hooks

export function tickCreatures(g, ev = {}) {
  tickRides(g);
  tickHexes(g);
  if (g.tickN % 60 === 30) tickVillages(g);
  if (ev.dawn) { g.data.vstock = {}; g.data.vdead = {}; }
  // Tame wolves are never despawned and are saved with the world.
  if (g.tickN % 200 === 0) g.data.tamed = [...g.actors.values()].filter((a) => a.mob === 'wolf' && a.alive && a.data.owner).map((a) => ({ owner: a.data.owner, x: +a.body.pos.x.toFixed(1), y: +a.body.pos.y.toFixed(1), z: +a.body.pos.z.toFixed(1) }));
}

// Respawn saved tame wolves (setup, host).
export function restoreCreatures(g) {
  for (const t of g.data.tamed ?? []) {
    const w = g.spawnMob('wolf', t.x, t.y + 0.2, t.z, { owner: t.owner });
    w.name = `${t.owner}'s Wolf`;
  }
}

// Mobs the regular despawn must leave alone.
export const keepMob = (a) => !!(a.data.owner || a.data.rider || a.def?.villager);

// mode.isEnemy additions; undefined = no opinion.
export function creatureEnemy(g, a, b) {
  if (a.mob && !b.mob && b.data?.creative) return false;   // monsters leave /gamemode creative players alone
  if (a.mob && a.data.owner) {        // a tame wolf
    if (!b.mob) return false;
    return b === a.data.target || (isMonster(b) && !b.data.owner);
  }
  if (b.mob && b.data.owner) {        // someone attacking a tame wolf
    if (!a.mob) return a.name !== b.data.owner && !!g.rules.pvp;
    return a.def?.hostile === 'always';
  }
  if (a.mob && b.def?.villager) return a.def?.hostile === 'always' && !!a.def.reachArms;   // zombies go for village folk
  if (b.def?.villager && !a.mob) return true;
  if (a.def?.villager) return false;
  return undefined;
}

// mode.onHit: remember what the player hit last (their wolves join in).
export function creatureHit(g, attacker, target) {
  if (!attacker.mob && target.mob) attacker.data.lastHit = { t: target, at: g.tickN };
  if (target.mob && target.data.rider === attacker.id) return false;   // no hitting your own horse
  return true;
}

export function creatureDeath(g, victim) {
  if (victim.def?.villager && victim.data.vkey) {
    const k = victim.data.vkey, i = +victim.data.vid.split('#')[1];
    (g.data.vdead[k] ??= []).push(i);
  }
  for (const [r, h] of g.data.rides ?? []) if (r === victim.id || h === victim.id) { const ra = g.actors.get(r); if (ra) dismount(g, ra); }
}

// ------------------------------------------------------------ visuals (every machine)

export function creatureFx(g, fx) {
  switch (fx.k) {
    case 'ride': setRideVis(g, fx.r, fx.h); return true;
    case 'saddle': g.saddled.add(fx.id); g.sound?.('equip'); return true;
    case 'saddles': for (const id of fx.list) g.saddled.add(id); return true;
    case 'rides': for (const [r, h] of fx.list) if (g.rideVis.get(r) !== h) setRideVis(g, r, h); return true;
    case 'hex': g.hexVis.set(fx.id, { ...fx, age: 0 }); return true;
    case 'hexpop':
      g.hexVis.delete(fx.id);
      g.particles?.burst(fx.x, fx.y, fx.z, [120, 255, 110], 26, { spread: 1.4, speed: 2.6, gravity: 2, size: 0.14, glow: true });
      if (g.near?.(fx, 18)) g.sound?.('impact');
      return true;
    case 'hearts':
      g.particles?.burst(fx.x, fx.y, fx.z, [255, 90, 120], 10, { spread: 0.5, speed: 1.2, gravity: -1.5, size: 0.16, glow: true });
      return true;
    case 'smokepuff':
      g.particles?.burst(fx.x, fx.y, fx.z, [150, 150, 156], 8, { spread: 0.4, speed: 1, gravity: -1.5, size: 0.14 });
      return true;
    default: return false;
  }
}

function creatureFrame(g, dt) {
  // Riders sit on their horses; horses stay locked under their riders.
  for (const [r, h] of g.rideVis) {
    const rv = g.views.get(r), hv = g.views.get(h), ha = g.actors.get(h), ra = g.actors.get(r);
    if (!rv?.group || !hv?.group || !ha || !ra) continue;
    ha.body.h = 0.3;     // not in the way of the rider's own aim
    hv.group.position.copy(rv.group.position);
    hv.group.rotation.y = ra.yaw;
    rv.group.position.y += SEAT;
    if (r === g.myId) g.renderer.camera.position.y += SEAT;
  }
  // Saddles on saddled horses.
  for (const id of g.saddled) {
    const hv = g.views.get(id);
    if (!g.actors.get(id)) { g.saddled.delete(id); continue; }
    if (!hv?.group || hv.saddle) continue;
    hv.saddle = saddleMesh(); hv.group.add(hv.saddle);
  }
  // Hexes in flight: a glowing green trail.
  const k = Math.min(0.1, dt) * 20;
  for (const v of g.hexVis.values()) {
    v.x += v.vx * k; v.y += v.vy * k; v.z += v.vz * k; v.vy -= 0.05 * k; v.age += dt;
    if (v.age > 6) { g.hexVis.delete(v.id); continue; }
    g.particles?.burst(v.x, v.y, v.z, [110, 255, 100], 1, { spread: 0.05, speed: 0.3, gravity: 0, size: 0.2, glow: true, life: [0.2, 0.4] });
  }
}

let saddleGeo = null;
function saddleMesh() {
  const grp = new THREE.Group();
  const leather = new THREE.MeshLambertMaterial({ color: 0x6b3a1e }), dark = new THREE.MeshLambertMaterial({ color: 0x3a1f10 }), metal = new THREE.MeshLambertMaterial({ color: 0xc9ccd6 });
  saddleGeo ??= new THREE.BoxGeometry(1, 1, 1);
  const box = (m, w, h, d, x, y, z) => { const b = new THREE.Mesh(saddleGeo, m); b.scale.set(w, h, d); b.position.set(x, y, z); grp.add(b); };
  box(leather, 0.62, 0.08, 0.62, 0, 1.24, 0.05);          // seat
  box(dark, 0.5, 0.14, 0.1, 0, 1.31, -0.22);              // pommel
  box(dark, 0.5, 0.1, 0.08, 0, 1.3, 0.33);                // cantle
  box(dark, 0.66, 0.04, 0.12, 0, 1.0, 0.05);              // girth strap
  box(leather, 0.04, 0.3, 0.08, 0.33, 1.08, 0.05); box(leather, 0.04, 0.3, 0.08, -0.33, 1.08, 0.05);
  box(metal, 0.06, 0.06, 0.12, 0.35, 0.9, 0.05); box(metal, 0.06, 0.06, 0.12, -0.35, 0.9, 0.05);   // stirrups
  return grp;
}
