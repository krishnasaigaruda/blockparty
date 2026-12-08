// Thrown things and PvP gear for Survival World:
//  - Blink Orb (teleports the thrower where it lands), snowballs and eggs
//    (knockback, next to no damage; eggs sometimes hatch a chick), splash
//    potions (the effect hits everyone near the burst, harmful ones too)
//  - shield (hold right-click: frontal melee hits and arrows are blocked,
//    you walk slower), crossbow (slow to load, strong shot)
//  - fishing rod: cast a float into water, wait for a bite (the float dips
//    and splashes), right-click to reel in fish, junk or rare treasure
// The host simulates every projectile; clients see them through fx events
// (shared with the arrow visuals of game/mobs.js).
import * as THREE from 'three';
import { getItem } from '../../engine/game/items.js';
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { play } from '../../engine/audio.js';
import { shootArrow, explode } from '../../game/mobs.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SPEED = { orb: 1.5, snowball: 1.5, egg: 1.5, splash: 1.05, bobber: 0.95, fireball: 1.1 };
const EFFECT_RGB = {
  heal: [255, 90, 110], regen: [255, 122, 184], strength: [255, 106, 58], speed: [71, 200, 255], jump: [95, 224, 74], invis: [182, 188, 203],
  fire_res: [255, 166, 43], night: [124, 140, 255], slow: [106, 122, 154], poison: [106, 168, 58],
};
export const XBOW_LOAD = 25;

export function installThrowables(game) {
  game.thr = { live: new Map(), bobbers: new Map(), line: null };
  game.tickHooks.push(() => { try { localTick(game); } catch (e) { console.warn(e); } });
  game.frameHooks.push(() => { try { lineFrame(game); } catch (e) { /* visual only */ } });
}

export function disposeThrowables(game) {
  const T = game.thr;
  if (T?.line) { T.line.parent?.remove(T.line); T.line.geometry.dispose(); T.line.material.dispose(); }
  game.thr = null;
}

const heldOf = (game, a) => getItem(a === game.me || !a.peer ? a.inv?.heldId() : a.netHeld);
const nextId = (game) => { const M = game.mobFx; return M ? (M.seq = (M.seq ?? 0) + 1) : Math.floor(Math.random() * 1e9); };

// ------------------------------------------------------------ launching (host)

export function launch(game, a, kind, yaw, pitch, extra = {}) {   // (exported for Survival dimension mobs)
  const T = game.thr;
  if (!T || game.role === 'client') return null;
  const sp = SPEED[kind] ?? 1.4;
  const ey = a.body.pos.y + (a.body.sneaking ? 1.36 : 1.55);
  let vx = -Math.sin(yaw) * Math.cos(pitch) * sp, vy = -Math.sin(pitch) * sp, vz = -Math.cos(yaw) * Math.cos(pitch) * sp;
  if (kind === 'splash' || kind === 'bobber') vy += 0.12;
  const id = nextId(game);
  const p = { id, kind, x: a.body.pos.x + vx * 0.4, y: ey + vy * 0.4, z: a.body.pos.z + vz * 0.4, vx, vy, vz, by: a, age: 0, ...extra };
  T.live.set(id, p);
  game.fxAll({ k: 'proj', id, kind, x: p.x, y: p.y, z: p.z, vx, vy, vz, rgb: extra.rgb ?? null, by: a.id });
  game.fxAll({ k: 'sound', name: kind === 'bobber' ? 'whoosh' : 'throw', at: { x: p.x, y: p.y, z: p.z }, r: 20 });
  if (kind === 'bobber') T.bobbers.set(a.id, p);
  return p;
}

function hitsActor(game, p, x, y, z) {
  for (const t of game.actors.values()) {
    if (t === p.by || !t.alive || t.spectator) continue;
    if (p.kind !== 'splash' && !p.by?.mob && !t.mob && !game.rules.pvp) continue;
    const b = t.body, P = b.pos, m = b.hw + 0.2;
    if (x > P.x - m && x < P.x + m && z > P.z - m && z < P.z + m && y > P.y - 0.1 && y < P.y + b.h + 0.1) return t;
  }
  return null;
}

function remove(game, p) {
  game.thr.live.delete(p.id);
  if (p.kind === 'bobber' && game.thr.bobbers.get(p.by?.id) === p) game.thr.bobbers.delete(p.by.id);
  game.fxAll({ k: 'arrowGone', id: p.id });
}

// ------------------------------------------------------------ impacts (host)

function impact(game, p, hit) {
  const by = p.by;
  switch (p.kind) {
    case 'orb': {
      if (!by?.alive || by.spectator) break;
      const w = game.world;
      let x = hit.x, y = hit.y, z = hit.z;
      if (hit.t) { x = hit.t.body.pos.x; y = hit.t.body.pos.y; z = hit.t.body.pos.z; }
      let Y = Math.floor(y);
      for (let k = 0; k < 4 && (w.solidAt(Math.floor(x), Y, Math.floor(z)) || w.solidAt(Math.floor(x), Y + 1, Math.floor(z))); k++) Y++;
      game.fxAll({ k: 'burst', x: by.body.pos.x, y: by.body.pos.y + 1, z: by.body.pos.z, rgb: [95, 255, 208], n: 18, o: { spread: 0.5, speed: 2 } });
      game.teleport(by, x, Math.max(Y, y), z);
      game.fxAll({ k: 'burst', x, y: Y + 1, z, rgb: [95, 255, 208], n: 22, o: { spread: 0.5, speed: 2.4 } });
      game.fxAll({ k: 'sound', name: 'whoosh', at: { x, y, z }, r: 24 });
      game.damage(by, 2, 'fall');
      break;
    }
    case 'snowball': case 'egg': {
      if (hit.t) {
        const hs = Math.hypot(p.vx, p.vz) || 1;
        game.damage(hit.t, hit.t.mob ? 1 : 0.5, 'melee', by);
        game.knock(hit.t, p.vx / hs, p.vz / hs, 0.35);
      } else if (p.kind === 'egg' && Math.random() < 0.125 && game.spawnMob) {
        game.spawnMob('chicken', hit.x, Math.floor(hit.y) + 0.2, hit.z);
      }
      game.fxAll({ k: 'burst', x: hit.x, y: hit.y, z: hit.z, rgb: p.kind === 'egg' ? [250, 240, 210] : [240, 248, 255], n: 8, o: { spread: 0.2, speed: 1.6 } });
      break;
    }
    case 'splash': splash(game, p, hit.x, hit.y, hit.z); break;
    case 'fireball': {
      // Bursts where it hits: blast damage and knockback; breaks blocks only
      // where the mode lets the world be broken.
      const x = hit.t ? hit.t.body.pos.x : hit.x, y = hit.t ? hit.t.body.pos.y + 0.8 : hit.y, z = hit.t ? hit.t.body.pos.z : hit.z;
      explode(game, x, y, z, 2.2, { by, breakBlocks: !!(game.rules.build && game.rules.breakAll), dropChance: 0.3, fire: false });
      break;
    }
    default: break;
  }
}

function splash(game, p, x, y, z) {
  const rgb = EFFECT_RGB[p.effect] ?? [200, 200, 255];
  game.fxAll({ k: 'burst', x, y, z, rgb, n: 40, o: { spread: 1.6, speed: 3, gravity: 4 } });
  game.fxAll({ k: 'sound', name: 'break', at: { x, y, z }, r: 20 });
  for (const t of game.actors.values()) {
    if (!t.alive || t.spectator) continue;
    const P = t.body.pos, d = Math.hypot(P.x - x, P.y + t.body.h * 0.5 - y, P.z - z);
    if (d > 4) continue;
    const f = clamp(1 - d / 4.5, 0.25, 1);
    const harmful = p.effect === 'poison' || p.effect === 'slow';
    if (harmful && t !== p.by && !t.mob && !p.by?.mob && !game.rules.pvp) continue;
    applyEffect(game, t, p.effect, Math.round((p.ticks ?? 400) * f), p.level ?? 1, f);
  }
}

// Host: give actor t an effect, on its own machine too.
export function applyEffect(game, t, effect, ticks, lv, f = 1) {
  if (effect === 'heal') { game.heal(t, Math.round(8 * f)); return; }
  game.addEffect(t, effect, ticks, lv);
  if (t.human && t.peer) game.sendTo(t, { t: 'sfx', e: effect, ticks, lv });
}

// ------------------------------------------------------------ per tick (host)

export function tickThrowables(game) {
  const T = game.thr;
  if (!T || game.role === 'client') return;
  const w = game.world;
  for (const p of T.live.values()) {
    p.age++;
    if (p.kind === 'bobber') { if (tickBobber(game, p)) continue; }
    else if (p.age > 300 || p.y < -5) { remove(game, p); continue; }
    const sp = Math.hypot(p.vx, p.vy, p.vz), n = Math.max(1, Math.ceil(sp / 0.3));
    let hit = null;
    for (let i = 1; i <= n && !hit; i++) {
      const x = p.x + p.vx * i / n, y = p.y + p.vy * i / n, z = p.z + p.vz * i / n;
      if (p.kind !== 'bobber') { const t = hitsActor(game, p, x, y, z); if (t) { hit = { t, x, y, z }; break; } }
      const bl = BLOCKS[w.get(Math.floor(x), Math.floor(y), Math.floor(z))];
      if (p.kind === 'bobber' && bl?.fluid === 'water') { hit = { water: true, x, y, z }; break; }
      if (bl?.solid && !bl.liquid && (bl.render !== 'shape' || y - Math.floor(y) < (bl.collideTop ?? 1))) {
        hit = { block: true, x: p.x + p.vx * (i - 1) / n, y: p.y + p.vy * (i - 1) / n, z: p.z + p.vz * (i - 1) / n };
      }
    }
    if (hit && p.kind === 'bobber') {
      p.vx = p.vy = p.vz = 0; p.x = hit.x; p.z = hit.z;
      if (hit.water) {
        let Y = Math.floor(hit.y);
        while (Y < w.sy - 1 && BLOCKS[w.get(Math.floor(hit.x), Y + 1, Math.floor(hit.z))]?.fluid === 'water') Y++;
        p.y = Y + 0.82; p.state = 'float'; p.biteAt = game.tickN + 100 + Math.floor(Math.random() * 300);
        game.fxAll({ k: 'burst', x: p.x, y: p.y, z: p.z, rgb: [150, 200, 255], n: 8, o: { spread: 0.3, speed: 1.5 } });
        game.fxAll({ k: 'sound', name: 'splash', at: { x: p.x, y: p.y, z: p.z }, r: 18 });
      } else { p.y = hit.y; p.state = 'ground'; }
      game.fxAll({ k: 'projStop', id: p.id, x: p.x, y: p.y, z: p.z });
      continue;
    }
    if (hit) { remove(game, p); impact(game, p, hit); continue; }
    p.x += p.vx; p.y += p.vy; p.z += p.vz;
    const drag = BLOCKS[w.get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))]?.liquid ? 0.6 : 0.99;
    if (p.kind === 'fireball') {
      // Flies almost straight (no drop), trailing fire.
      if (p.age % 2 === 0) game.fxAll({ k: 'burst', x: p.x, y: p.y, z: p.z, rgb: [255, 140, 40], n: 3, o: { spread: 0.15, speed: 0.6, gravity: -1, size: 0.18, glow: true } });
      continue;
    }
    p.vx *= drag; p.vy = p.vy * drag - 0.05; p.vz *= drag;
  }
  for (const a of game.actors.values()) {
    if (!a.effects) continue;
    // Remote players run their own effect timers; the host's copy (used for
    // poison and strength) counts down here.
    if (a.human && a.peer) for (const [k, e] of Object.entries(a.effects)) if (--e.t <= 0) delete a.effects[k];
    // Poison: one damage every 1.25 s, never the last half heart.
    const e = a.effects.poison;
    if (e && a.alive && e.t % 25 === 0 && a.hp > 1) game.damage(a, 1, 'poison');
  }
  // Chickens lay eggs now and then.
  if (game.tickN % 300 === 150) for (const a of game.actors.values()) {
    if (a.mob === 'chicken' && a.alive && Math.random() < 0.08) game.spawnDrop('egg', 1, a.body.pos.x, a.body.pos.y + 0.3, a.body.pos.z);
  }
}

// ------------------------------------------------------------ fishing (host)

const FISH = [['raw_fish', 55], ['raw_salmon', 30], ['pufferfish', 15]];
const JUNK = [['stick', 1, 3], ['bone', 1, 2], ['silk', 1, 2], ['leather_boots', 1, 1], ['glass_bottle', 1, 1], ['hide', 1, 1], [`block:${B.LILY_PAD}`, 1, 2]];
const TREASURE = [['emerald', 1, 2], ['gold_ingot', 1, 2], ['diamond', 1, 1], ['golden_apple', 1, 1], ['bow', 1, 1], ['ender_pearl', 1, 2], ['iron_ingot', 2, 4]];
function catchOf() {
  const k = Math.random();
  if (k < 0.75) { let n = Math.random() * 100; for (const [id, wt] of FISH) if ((n -= wt) <= 0) return [id, 1]; return ['raw_fish', 1]; }
  const [id, lo, hi] = (k < 0.93 ? JUNK : TREASURE)[Math.floor(Math.random() * (k < 0.93 ? JUNK : TREASURE).length)];
  return [id, lo + Math.floor(Math.random() * (hi - lo + 1)), k >= 0.93];
}

// Returns true when the bobber was handled (no flight this tick).
function tickBobber(game, p) {
  const a = p.by;
  const far = !a || !a.alive || !game.actors.has(a.id) || Math.hypot(a.body.pos.x - p.x, a.body.pos.z - p.z) > 34;
  if (heldOf(game, a)?.kind !== 'rod') p.noRod = (p.noRod ?? 0) + 1; else p.noRod = 0;
  if (far || p.noRod > 10 || p.age > 20 * 180) { remove(game, p); return true; }
  if (p.state === 'ground') return true;
  if (p.state !== 'float') { if (p.y < -5) { remove(game, p); return true; } return false; }
  if (BLOCKS[game.world.get(Math.floor(p.x), Math.floor(p.y - 0.5), Math.floor(p.z))]?.fluid !== 'water') { p.state = 'ground'; return true; }
  if (game.tickN >= p.biteAt && !p.bite) {
    p.bite = game.tickN + 28;
    game.fxAll({ k: 'bite', id: p.id, x: p.x, y: p.y, z: p.z });
    if (a === game.me) game.hud.showAction('Something bit! <b>Right-click</b> to reel in', 1.4);
    else game.action?.(a, 'Something bit! <b>Right-click</b> to reel in', 1.4);
  } else if (p.bite && game.tickN > p.bite) {
    p.bite = 0; p.biteAt = game.tickN + 100 + Math.floor(Math.random() * 300);
  }
  return true;
}

// Host: right-click with a rod (cast, or reel in).
function useRod(game, a, yaw, pitch) {
  const T = game.thr, cur = T.bobbers.get(a.id);
  if (!cur) { launch(game, a, 'bobber', yaw, pitch); return; }
  remove(game, cur);
  if (cur.state === 'float' && cur.bite && game.tickN <= cur.bite) {
    const [id, n, rare] = catchOf();
    const left = game.give(a, id, n);
    if (left > 0) game.spawnDrop(id, left, a.body.pos.x, a.body.pos.y + 1, a.body.pos.z);
    const name = getItem(id)?.name ?? id;
    const msg = rare ? `<b style="color:#ffd23f">Treasure!</b> ${n > 1 ? n + ' ' : ''}${name}` : `You caught ${n > 1 ? n + ' ' : 'a '}<b>${name}</b>`;
    if (a === game.me) game.hud.showAction(msg, 2); else game.action?.(a, msg, 2);
    game.fxAll({ k: 'burst', x: cur.x, y: cur.y, z: cur.z, rgb: [120, 190, 255], n: 14, o: { spread: 0.4, speed: 2.4 } });
    game.fxAll({ k: 'sound', name: 'pop', at: { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z }, r: 10 });
  }
}

// ------------------------------------------------------------ shields

// Is target holding a shield up towards attacker?
export function shieldBlocks(game, attacker, target) {
  if (!target?.data?.blocking || !attacker || target.mob) return false;
  if (heldOf(game, target)?.kind !== 'shield') return false;
  const lx = -Math.sin(target.yaw), lz = -Math.cos(target.yaw);
  const dx = attacker.body.pos.x - target.body.pos.x, dz = attacker.body.pos.z - target.body.pos.z, d = Math.hypot(dx, dz) || 1;
  if ((dx * lx + dz * lz) / d < 0.15) return false;
  game.fxAll({ k: 'sound', name: 'impact', at: { x: target.body.pos.x, y: target.body.pos.y, z: target.body.pos.z }, r: 16 });
  game.fxAll({ k: 'burst', x: target.body.pos.x + lx * 0.6, y: target.body.pos.y + 1.2, z: target.body.pos.z + lz * 0.6, rgb: [220, 220, 230], n: 6, o: { spread: 0.2, speed: 1.5 } });
  return true;
}

// ------------------------------------------------------------ local player

// mode.onUse for throwables, crossbows, rods and shields (local machine).
export function useThrowable(game, a, it) {
  if (a !== game.me) return false;
  const yaw = a.yaw, pitch = a.pitch;
  if (it.kind === 'throw') {
    const kind = it.throwKind ?? (it.id === 'ender_pearl' ? 'orb' : it.id === 'fireball' ? 'fireball' : null);
    if (!kind) return false;
    if ((a.data.throwCd ?? 0) > game.tickN) return true;
    a.data.throwCd = game.tickN + (kind === 'orb' ? 20 : kind === 'fireball' ? 12 : 5);
    a.inv.removeAt(a.inv.selected, 1);
    game.hud.setHotbar?.(a.inv);
    a.swing = 1;
    if (game.role === 'client') game.net.send({ t: 'act', kind: 'throw', item: it.id, yaw, pitch });
    else hostThrow(game, a, it, yaw, pitch);
    return true;
  }
  if (it.kind === 'rod') {
    a.swing = 1;
    if (game.role === 'client') game.net.send({ t: 'act', kind: 'rod', yaw, pitch });
    else useRod(game, a, yaw, pitch);
    return true;
  }
  if (it.kind === 'crossbow') {
    if (a.data.xbowLoaded) {
      a.data.xbowLoaded = false;
      a.data.xbowLoad = null;
      a.data.xbowWait = true;
      a.swing = 1;
      if (game.role === 'client') game.net.send({ t: 'act', kind: 'xbow', yaw, pitch });
      else shootArrow(game, a, { yaw, pitch, speed: 3.1, dmg: 9, spread: 0.003 });
      return true;
    }
    if (a.inv.count('arrow') <= 0) { game.hud.showTip?.('You need <b>arrows</b> to load the crossbow', 2.5); play('deny'); return true; }
    a.data.xbowLoad = game.tickN;
    return true;
  }
  if (it.kind === 'shield') return true;
  return false;
}

function hostThrow(game, a, it, yaw, pitch) {
  const kind = it.throwKind ?? (it.id === 'ender_pearl' ? 'orb' : it.id === 'fireball' ? 'fireball' : null);
  if (!kind) return;
  const extra = kind === 'splash' ? { effect: it.effect, level: it.level, ticks: it.ticks, rgb: EFFECT_RGB[it.effect] } : {};
  launch(game, a, kind, yaw, pitch, extra);
}

// Every tick on each machine, for the local player: shield stance, crossbow
// loading, eating a puffer fish.
function localTick(game) {
  const me = game.me;
  if (!me) return;
  const it = getItem(me.inv.heldId());
  const right = !!game.input?.mouse.right && !game.ui && me.alive;
  // Shield.
  const block = right && it?.kind === 'shield';
  if (block !== !!me.data.blocking) {
    me.data.blocking = block;
    me.moveK = block ? 0.45 : 1;
    if (game.role === 'client') game.net.send({ t: 'act', kind: 'shield', on: block });
  }
  if (block && game.tickN % 10 === 0) game.hud.showAction('Blocking', 0.6);
  // Crossbow.
  if (!right) me.data.xbowWait = false;
  if (me.data.xbowLoad != null) {
    if (!right || it?.kind !== 'crossbow' || me.data.xbowWait) me.data.xbowLoad = null;
    else {
      const k = Math.min(1, (game.tickN - me.data.xbowLoad) / XBOW_LOAD), n = Math.round(k * 10);
      game.hud.showAction(`<span style="letter-spacing:-1px">${'<b style="color:#ffd23f">|</b>'.repeat(n)}${'<b style="color:#555">|</b>'.repeat(10 - n)}</span> loading`, 0.3);
      if (k >= 1 && me.inv.remove('arrow', 1)) { me.data.xbowLoaded = true; me.data.xbowLoad = null; me.data.xbowWait = true; play('click'); game.hud.showAction('Crossbow loaded · <b>right-click</b> to fire', 1.5); }
    }
  }
  // Puffer fish: eating it poisons you.
  if (me.eating >= 0 && it?.poison) me.data.pfCount = me.inv.count(it.id), me.data.pfId = it.id;
  else if (me.data.pfId) {
    if (me.inv.count(me.data.pfId) < me.data.pfCount) {
      if (game.role === 'client') { game.addEffect(me, 'poison', 300, 1); game.net.send({ t: 'act', kind: 'poison', ticks: 300 }); }
      else game.addEffect(me, 'poison', 300, 1);
      game.hud.showAction('That fish was poisonous', 2);
    }
    me.data.pfId = null;
  }
}

// mode.onAction (host). Returns true when handled.
export function throwAction(game, a, m) {
  switch (m.kind) {
    case 'throw': { const it = getItem(m.item); if (it?.kind === 'throw') hostThrow(game, a, it, +m.yaw || 0, +m.pitch || 0); return true; }
    case 'rod': if (heldOf(game, a)?.kind === 'rod') useRod(game, a, +m.yaw || 0, +m.pitch || 0); return true;
    case 'xbow': if (heldOf(game, a)?.kind === 'crossbow') shootArrow(game, a, { yaw: +m.yaw || 0, pitch: +m.pitch || 0, speed: 3.1, dmg: 9, spread: 0.003 }); return true;
    case 'shield': a.data.blocking = !!m.on; return true;
    case 'poison': a.effects ??= {}; a.effects.poison = { t: clamp(m.ticks | 0, 1, 600), lv: 1, max: 600 }; return true;
    default: return false;
  }
}

// Client messages. Returns true when handled.
export function throwClientMessage(game, m) {
  if (m.t !== 'sfx') return false;
  if (typeof m.e === 'string') game.addEffect(game.me, m.e, clamp(m.ticks | 0, 1, 20 * 600), clamp(m.lv | 0, 1, 5));
  return true;
}

// fx kinds (every machine). Returns true when handled.
export function throwFx(game, fx) {
  const M = game.mobFx;
  switch (fx.k) {
    case 'proj':
      if (M) M.vis.set(fx.id, { id: fx.id, kind: fx.kind === 'orb' ? 'pearl' : fx.kind, x: fx.x, y: fx.y, z: fx.z, vx: fx.vx, vy: fx.vy, vz: fx.vz, rgb: fx.rgb, by: fx.by, stuck: false, age: 0 });
      return true;
    case 'projStop': {
      const v = M?.vis.get(fx.id);
      if (v) { v.x = fx.x; v.y = fx.y; v.z = fx.z; v.vx = v.vy = v.vz = 0; v.stuck = true; v.age = -1e9; v.baseY = fx.y; }
      return true;
    }
    case 'bite': {
      const v = M?.vis.get(fx.id);
      if (v) v.dip = performance.now();
      game.particles?.burst(fx.x, fx.y, fx.z, [170, 210, 255], 14, { spread: 0.35, speed: 2.2, gravity: 6 });
      if (game.near(fx, 20)) play('splash');
      return true;
    }
    default: return false;
  }
}

// ------------------------------------------------------------ fishing line (every machine)

function lineFrame(game) {
  const T = game.thr, M = game.mobFx;
  if (!T || !M) return;
  const segs = [];
  const now = performance.now();
  for (const v of M.vis.values()) {
    if (v.kind !== 'bobber') continue;
    // The float bobs on the water and dips under when something bites.
    if (v.stuck && v.baseY != null) {
      const dip = v.dip && now - v.dip < 900 ? -0.28 * Math.sin(Math.min(1, (now - v.dip) / 900) * Math.PI) : 0;
      v.y = v.baseY + Math.sin(now / 420 + v.id) * 0.03 + dip;
    }
    const a = game.actors.get(v.by);
    if (!a) continue;
    let hx, hy, hz;
    if (a === game.me) {
      const c = game.renderer.camera, d = new THREE.Vector3();
      c.getWorldDirection(d);
      const r = new THREE.Vector3().crossVectors(d, c.up).normalize();
      hx = c.position.x + d.x * 0.6 + r.x * 0.35; hy = c.position.y - 0.25 + d.y * 0.6; hz = c.position.z + d.z * 0.6 + r.z * 0.35;
    } else {
      const g = game.views.get(a.id)?.group, p = g ? g.position : a.body.pos;
      hx = p.x - Math.sin(a.yaw) * 0.9 - Math.cos(a.yaw) * 0.35; hy = p.y + 1.9; hz = p.z - Math.cos(a.yaw) * 0.9 + Math.sin(a.yaw) * 0.35;
    }
    const bx = v.x, by = v.y + 0.08, bz = v.z, N = 10, sag = Math.min(1.5, Math.hypot(bx - hx, bz - hz) * 0.06);
    let px = hx, py = hy, pz = hz;
    for (let i = 1; i <= N; i++) {
      const t = i / N, x = hx + (bx - hx) * t, z = hz + (bz - hz) * t, y = hy + (by - hy) * t - Math.sin(t * Math.PI) * sag;
      segs.push(px, py, pz, x, y, z);
      px = x; py = y; pz = z;
    }
  }
  if (!T.line) {
    if (!segs.length) return;
    T.line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1e1b2a, transparent: true, opacity: 0.85 }));
    T.line.frustumCulled = false;
    game.scene.add(T.line);
  }
  T.line.visible = segs.length > 0;
  if (segs.length) T.line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
}
