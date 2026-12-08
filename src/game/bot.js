// Bot brains. A bot drives an Actor exactly like a player does: it fills in
// the same movement input and calls the same attack/use/place actions, so it
// obeys the same physics (and can never walk through a wall). Modes give it
// goals (bot.goal = {...}) or a botThink(game, actor, bot) hook; otherwise it
// hunts the nearest enemy it knows about.
//
// What makes them good:
//  - A* paths over the real collision boxes: slabs and stairs are walked,
//    fences / panes / chairs / tables are walked around, ladders are climbed
//    (pressing into the wall), water is swum, gaps are parkour-jumped
//  - honest senses: they know where an enemy is only if they see it (no
//    seeing through walls; glass is see-through but bullets stop on it),
//    hear it close by or shooting, got hit by it, or a teammate spotted it;
//    otherwise they go to the last known spot and search
//  - guns only fire with a clear shot (same ray as the bullet, no teammate in
//    the way); bots reload behind cover, swap guns when rushed, peek around
//  - melee packs flank and surround instead of queueing in a line
//  - fleeing picks reachable spots away from every threat, up ladders and
//    toward teammates; 'survive' holds a defensible post as a team
//  - fight like players: strafe circles, crit jumps, W-tap after hits
//  - never stuck for long: jump, slide along the wall, re-plan, back off,
//    and as a last resort snap to the nearest open cell; a body found inside
//    blocks (spawn/teleport into a wall) is pushed out at once
import { B, BLOCKS, LADDER_FACINGS } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';
import { blockProfile, bodyOverlap, canSee, canSeeVisual, findPath, findSpot, flood, navStats, nearestNode, nodeFloor, refundBudget, standable, takeBudget } from './nav.js';

// Difficulty only changes how fast a bot reacts and how noisy its aim and
// mouse are (react / aim / turn / lead / track; `smart` is only read by
// modes for non-combat cleverness, e.g. hiding spots). Everything that decides how
// strong a fighter is stays the same as a real player for every level:
// melee reach (MELEE.reach, the player's 3.0 along the look ray), click
// speed, strafing, crit jumps and W-taps.
export const DIFFICULTY = {
  easy:   { react: 9, aim: 0.22,  turn: 0.22, lead: 0.3, track: 14, smart: 0.3, cps: 3.2, crit: 0.05, strafe: 0.15, wtap: 0 },
  normal: { react: 5, aim: 0.11,  turn: 0.38, lead: 0.7, track: 22, smart: 0.7, cps: 4.2, crit: 0.12, strafe: 0.3, wtap: 0.08 },
  hard:   { react: 3, aim: 0.06,  turn: 0.55, lead: 0.9, track: 32, smart: 0.9, cps: 5.3, crit: 0.22, strafe: 0.45, wtap: 0.2 },
  insane: { react: 2, aim: 0.035, turn: 0.75, lead: 1.0, track: 48, smart: 1.0, cps: 6.5, crit: 0.3, strafe: 0.55, wtap: 0.3 },
};
// What a player can do: reach 3.0 from the eye along the crosshair ray, ~6-7
// clicks a second with human jitter (the target's 10-tick hurt timer limits
// hits anyway; bots don't time clicks to it), irregular strafes.
export const MELEE = { reach: 3.0, cps: 6.5, strafe: 0.55, crit: 0.3, wtap: 0.3, keep: 2.3, retreat: 0.5 };

const NAMES = ['Nugget', 'Pixel', 'Waffles', 'Comet', 'Biscuit', 'Turbo', 'Pebble', 'Noodle', 'Gizmo', 'Rocket', 'Mango', 'Ziggy', 'Pickles', 'Dusty',
  'Sprout', 'Bolt', 'Cosmo', 'Taco', 'Muffin', 'Blaze', 'Echo', 'Fizz', 'Jinx', 'Koda', 'Lumi', 'Maple', 'Nova', 'Oreo', 'Pip', 'Quill', 'Rusty', 'Sky'];
const TAILS = ['', '', '_YT', 'Pro', 'XD', '99', '2k', 'MC', 'TV', '_x', 'Craft', 'King'];
import { botName as newBotName } from './names.js';
import { actGame as aiAct, learnedOn } from '../ai/learned.js';
export function botName(i, rand = Math.random) {
  return newBotName(i, rand);
}
export function oldBotName(i, rand = Math.random) {
  const n = NAMES[(i * 7 + Math.floor(rand() * NAMES.length)) % NAMES.length];
  return n + TAILS[Math.floor(rand() * TAILS.length)] + (rand() < 0.5 ? Math.floor(rand() * 99) : '');
}

const CHAT = {
  kill: ['ez', 'gg', 'too easy', 'get rekt', 'nice try', 'lol', 'gotcha', 'sit down'],
  death: ['noooo', 'lag!!', 'how', 'gg', 'ugh', 'next time', 'bruh', 'that was close'],
  start: ['glhf', 'gl everyone', 'lets goooo', 'hi', 'im gonna win this', 'yo'],
  win: ['GG!', 'ggs', 'easy dub', 'gg wp'],
};

const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
// Height a jump reaches with a jump boost (physics: v = 0.42 + boost * 0.1,
// then v = (v - 0.08) * 0.98 per tick).
const apexCache = new Map();
function jumpApex(boost) {
  let h = apexCache.get(boost);
  if (h === undefined) { h = 0; for (let v = 0.42 + boost * 0.1, i = 0; v > 0 && i < 60; i++) { h += v; v = (v - 0.08) * 0.98; } apexCache.set(boost, h); }
  return h;
}
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
let seq = 0;

export class Bot {
  constructor(game, actor, difficulty = 'normal') {
    this.game = game;
    this.a = actor;
    // Every bot has its own talent around the difficulty (some sharp, some
    // sloppy), like a lobby of real players.
    const base = DIFFICULTY[difficulty] ?? DIFFICULTY.normal;
    const sk = actor.mob ? 1 : 0.72 + Math.random() * 0.56;
    this.skill = sk;
    this.d = { ...base, react: Math.max(1, Math.round(base.react / sk)), aim: base.aim / sk, turn: base.turn * (0.8 + 0.2 * sk), lead: Math.min(1, base.lead * sk), cps: base.cps * (0.85 + 0.15 * sk) };
    this.visT = {};            // when each enemy was last in view (startle delay)
    this.surpriseUntil = 0;    // just spotted someone: no shot / swing yet
    this.lapseUntil = 0;       // looking elsewhere for a moment
    this.diffName = difficulty;
    this.goal = null;          // set by modes
    this.lastGoal = null;      // what the bot did last tick (debug / modes)
    this.path = null;
    this.pathTarget = null;
    this.pathAge = 0;
    this.node = 0;
    this.slot = seq++;         // staggers expensive work across ticks
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = 0;
    this.attackTimer = 0;
    this.reactTimer = 0;
    this.seen = null;          // target position as last perceived (reaction delay)
    this.aimErr = { yaw: 0, pitch: 0 };
    this.stuck = 0;
    this.lastPos = { ...actor.body.pos };
    this.lastGood = null;
    this.unstick = 0;
    this.unstickDir = 1;
    this.unstickBack = false;
    this.wtap = 0;
    this.wanderTo = null;
    this.chatCd = 100 + Math.random() * 400;
    this.bridging = 0;
    this.personality = { aggro: 0.6 + Math.random() * 0.4, chatty: Math.random() };
    this.mem = new Map();      // enemy id -> { x, y, z, vx, vz, t, seen }
    this.noIntel = 0;
    this.noPathUntil = 0;
    this.omniscient = !!game.rules?.botOmniscient;
    const fog = game.mode?.world?.fog;
    this.sightRange = Math.min(96, fog ? fog[1] * 0.6 : 80);
    this.hearing = actor.mob ? 16 : 6;
  }

  say(kind) {
    if (this.chatCd > 0 || Math.random() > this.personality.chatty * 0.7) return;
    const list = CHAT[kind];
    this.game.chat(this.a, list[Math.floor(Math.random() * list.length)]);
    this.chatCd = 200 + Math.random() * 600;
  }

  // Body size for path planning (mobs can be big). Jump boost (leaping
  // zombies, potions) lets the planner use higher ledges.
  dims() {
    const b = this.a.body, jb = this.a.jumpBoost || 0;
    return { hw: b.hw, h: b.h, step: b.stepHeight, jumpH: Math.max(1.2, b.stepHeight + 0.1, jb > 0 ? jumpApex(jb) - 0.2 : 0) };
  }

  eye() {
    const b = this.a.body;
    return { x: b.pos.x, y: b.pos.y + Math.min(1.62, b.h * 0.9) - (b.sneaking ? 0.12 : 0), z: b.pos.z };
  }

  // ------------------------------------------------------------ main tick

  tick() {
    const a = this.a;
    const inp = a.input;
    inp.forward = 0; inp.strafe = 0; inp.jump = false; inp.sneak = false; inp.sprint = false;
    if (!a.alive) { this.path = null; this.mem.clear(); return; }
    this.ensureFree();
    if (a.def?.fly && a.body.canFly && !a.body.flying) a.body.flying = true;
    this.chatCd--;
    if (this.attackTimer > 0) this.attackTimer--;
    if (this.wtap > 0) this.wtap--;
    this.perceiveAll();
    // Waiting for the game to start: mill about like players do in a lobby.
    const lobby = this.game.state === 'lobby' && !a.mob;
    const g = lobby ? this.lobbyGoal() : (this.game.mode.botThink?.(this.game, a, this) ?? this.goal ?? this.defaultGoal());
    this.lastGoal = g;
    this.run(g);
    if ((this.game.tickN + this.slot) % 20 === 0) this.selfCare();
    if (this.unstick > 0) {
      // Wiggle free (sideways / backwards), but never off an edge: void
      // islands, roofs and bridges stay safe (safeMove refuses a step toward
      // a drop, tries the other side, else stops at the edge).
      this.unstick--;
      inp.forward = 0; inp.strafe = 0; inp.sprint = false;
      const fwd = this.unstickBack ? -0.8 : 0.4;
      const dirYaw = a.yaw + Math.atan2(-this.unstickDir, fwd);
      if (a.body.onGround && !this.groundAhead(dirYaw, 0.75, 4)) this.unstickDir = -this.unstickDir;
      this.safeMove(fwd, this.unstickDir, 4);
      if (a.body.collidedH && a.body.onGround && !inp.sneak) inp.jump = true;
    }
    // Swimming (zombies too): keep the head up, swim at the target's height and
    // climb out at shores instead of sinking or getting stuck on the bank.
    if (a.body.inWater) {
      const t = g?.target?.body?.pos;
      const dive = t && t.y < a.body.pos.y - 1.5 && Math.hypot(t.x - a.body.pos.x, t.z - a.body.pos.z) < 3;
      if (!dive) inp.jump = true;
      if (a.body.collidedH && (inp.forward || inp.strafe)) inp.jump = true;
      if (inp.forward > 0) inp.forward = 1;
    }
    this.checkStuck(g);
  }

  lobbyGoal() {
    const a = this.a, p = a.body.pos;
    this.lobbyHome ??= { x: p.x, y: p.y, z: p.z };
    const L = (this.lobby ??= { t: 0, kind: 'walk' });
    if (--L.t <= 0) {
      const r = Math.random();
      L.kind = r < 0.55 ? 'walk' : r < 0.8 ? 'look' : r < 0.92 ? 'hop' : 'emote';
      L.t = 40 + Math.random() * 100;
      this.wanderTo = null;
      if (L.kind === 'emote' && Math.random() < 0.5) this.game.fxAll?.({ k: 'emote', id: a.id, emote: ['wave', 'cheer', 'dance', 'clap'][Math.floor(Math.random() * 4)] });
    }
    if (L.kind === 'hop' && a.body.onGround && Math.random() < 0.15) a.input.jump = true;
    if (L.kind === 'look') {
      let best = null, bd = 14;
      for (const o of this.game.actors.values()) if (o !== a && o.alive && !o.mob) { const d = Math.hypot(o.body.pos.x - p.x, o.body.pos.z - p.z); if (d < bd) { bd = d; best = o; } }
      return best ? { type: 'hold', look: { x: best.body.pos.x, y: best.body.pos.y + 1.5, z: best.body.pos.z } } : { type: 'hold' };
    }
    return { type: 'wander', center: this.lobbyHome, radius: 6 };
  }

  defaultGoal() {
    const t = this.nearestEnemy(this.d.track);
    if (t) return { type: 'fight', target: t };
    return { type: 'wander' };
  }

  run(g) {
    if (!g) return;
    switch (g.type) {
      case 'fight': return this.fight(g.target, g);
      case 'goto': return this.goto(g.x, g.y, g.z, g);
      case 'follow': {
        const p = g.target.body.pos;
        if (Math.hypot(p.x - this.a.body.pos.x, p.z - this.a.body.pos.z) > (g.dist ?? 3) || Math.abs(p.y - this.a.body.pos.y) > 2.5) this.goto(p.x, p.y, p.z, { near: g.dist ?? 2, sprint: true });
        else this.lookAt(p.x, p.y + 1.5, p.z);
        return;
      }
      case 'flee': return this.flee(g.from, g);
      case 'wander': return this.wander(g);
      case 'hold': if (g.look) this.lookAt(g.look.x, g.look.y, g.look.z); else if (!this.a.mob) this.lookAround(); this.idleReload(); if (!g.still && !this.a.mob && !this.a.disguise && !this.a.data?.solid && !this.a.hidden) this.fidget(); return;
      case 'shoot':
        // hold: shoot from where we stand (a hiding spot); never walk at the target.
        if (g.move) {
          // Learned movement on top of scripted aim/fire (g.move = model outputs).
          const ok = this.shootAt(g.target, null, null, true);
          const o = g.move, inp = this.a.input;
          inp.forward = Math.abs(o[0]) > 0.25 ? Math.sign(o[0]) : 0;
          inp.strafe = Math.abs(o[1]) > 0.3 ? Math.sign(o[1]) * Math.min(1, Math.abs(o[1]) * 1.3) : 0;
          if (o[2] > 0.5 && this.a.body.onGround) inp.jump = true;
          inp.sprint = o[3] > 0.5 && inp.forward > 0;
          if (inp.forward > 0 && !this.groundAhead(this.a.yaw, 0.9, 3)) inp.forward = 0;
          if (ok) return;
        }
        if (!this.shootAt(g.target, null, g.home ?? null, !!g.hold)) {
          if (!g.hold) this.fight(g.target, g);
          else if (this.isMelee(g.target) && Math.hypot(g.target.body.pos.x - this.a.body.pos.x, g.target.body.pos.z - this.a.body.pos.z) < 6) this.flee(g.target);
          else this.lookAt(g.target.body.pos.x, g.target.body.pos.y + 1.4, g.target.body.pos.z, this.d.turn);
        }
        return;
      case 'learned': return this.learned(g);
      case 'survive': return this.survive(g);
      case 'hunt': return this.hunt(g);
      default: return;
    }
  }

  // Movement from a learned model in any mode (aim and attacks stay scripted):
  // 'zombie' for melee footwork, 'survivor' for moving while shooting. Never
  // steps or strafes toward a drop (void islands, roofs). Returns true if used.
  learnedFoot(t, role, range) {
    const a = this.a, g = this.game;
    if (a.mob || g.mode.learnedBots === false || !learnedOn() || a.body.onLadder || a.body.inWater) return false;
    const p = a.body.pos, tp = t.body.pos;
    if (Math.hypot(tp.x - p.x, tp.z - p.z) > range || Math.abs(tp.y - p.y) > 2.5) return false;
    const o = aiAct(g, a, t, role);
    if (!o) return false;
    const inp = a.input;
    let fwd = Math.abs(o[0]) > 0.25 ? Math.sign(o[0]) : 0;
    let str = Math.abs(o[1]) > 0.3 ? Math.sign(o[1]) * Math.min(1, Math.abs(o[1]) * 1.3) : 0;
    const safe = (yaw) => this.groundAhead(yaw, 0.9, 3);
    if (fwd > 0 && !safe(a.yaw)) fwd = 0;
    if (fwd < 0 && !safe(a.yaw + Math.PI)) fwd = 0;
    if (str > 0 && !safe(a.yaw - Math.PI / 2)) str = 0;
    if (str < 0 && !safe(a.yaw + Math.PI / 2)) str = 0;
    inp.forward = fwd; inp.strafe = str;
    if (o[2] > 0.5 && a.body.onGround && fwd >= 0) inp.jump = true;
    inp.sprint = o[3] > 0.5 && fwd > 0;
    return true;
  }

  // Driven by the learned model (ai/policy.js outputs): what to press and
  // how to turn, with a light pull toward the target so aim never drifts
  // off, the usual edge guard, and the normal reach / startle rules for hits.
  learned(g) {
    const a = this.a, o = g.out, t = g.target, inp = a.input, p = a.body.pos;
    const tp = this.perceive(t);
    inp.forward = Math.abs(o[0]) > 0.25 ? Math.sign(o[0]) * Math.min(1, Math.abs(o[0]) * 1.3) : 0;
    inp.strafe = Math.abs(o[1]) > 0.3 ? Math.sign(o[1]) * Math.min(1, Math.abs(o[1]) * 1.3) : 0;
    inp.jump = o[2] > 0.5 && a.body.onGround;
    inp.sprint = o[3] > 0.5 && inp.forward > 0;
    const want = yawTo(tp.x - p.x, tp.z - p.z);
    a.yaw += o[5] * 0.6 * this.d.turn / 0.38;
    a.yaw += angleDiff(want, a.yaw) * 0.12;
    // Look at the target's body (not the model's pitch) so swings connect.
    const aimP = -Math.atan2(tp.y + Math.min(1.25, t.body.h * 0.7) - (p.y + 1.62), Math.hypot(tp.x - p.x, tp.z - p.z));
    a.pitch += (aimP - a.pitch) * 0.6;
    if (Math.hypot(tp.x - p.x, tp.z - p.z) < 3) a.yaw += angleDiff(want, a.yaw) * 0.35;   // square up for the hit
    if (inp.forward > 0 && !this.groundAhead(a.yaw, 0.9, 3) && tp.y >= p.y - 1) inp.forward = 0;
    if (a.body.collidedH && a.body.onGround && inp.forward > 0) inp.jump = true;
    if (o[4] > 0.5 || Math.hypot(tp.x - p.x, tp.z - p.z) < 2.2) this.attackIfInReach(t, tp, g);
  }

  // Standing around like a person: little sidesteps, the odd hop or crouch
  // tap, never perfectly frozen. Uses safeMove so it never walks off edges.
  fidget() {
    const a = this.a, f = (this.fid ??= { t: 20 + Math.random() * 40, dir: 0, left: 0, kind: null });
    if (f.left > 0) {
      f.left--;
      if (f.kind === 'step') this.safeMove(f.fwd, f.dir, 2);
      else if (f.kind === 'crouch') a.input.sneak = f.left % 6 < 3;
      else if (f.kind === 'jump' && f.left === 1 && a.body.onGround) a.input.jump = true;
      return;
    }
    if (--f.t > 0) return;
    f.t = 25 + Math.random() * 70;
    const r = Math.random();
    if (r < 0.6) { f.kind = 'step'; f.left = 4 + Math.floor(Math.random() * 8); f.dir = Math.random() < 0.5 ? -1 : 1; f.fwd = Math.random() < 0.3 ? (Math.random() < 0.5 ? 0.6 : -0.6) : 0; }
    else if (r < 0.78) { f.kind = 'crouch'; f.left = 6 + Math.floor(Math.random() * 7); }
    else if (r < 0.88) { f.kind = 'jump'; f.left = 2; }
    else { f.kind = 'look'; f.left = 0; this.lookT = 0; }
  }

  // Idle head movement: glance somewhere new every couple of seconds.
  lookAround() {
    const a = this.a;
    if ((this.lookT = (this.lookT ?? 0) - 1) <= 0) { this.lookT = 30 + Math.random() * 60; this.lookYaw = a.yaw + (Math.random() - 0.5) * 2.4; this.lookPitch = (Math.random() - 0.4) * 0.6; }
    this.turnTo(this.lookYaw, this.lookPitch, 0.12);
  }

  // ------------------------------------------------------------ safety

  // A body inside blocks (spawned or teleported into a wall, a block placed
  // on it) gets pushed to the nearest open spot right away.
  ensureFree() {
    const a = this.a, b = a.body, w = this.game.world;
    if (a.spectator || !bodyOverlap(w, b)) return;
    const s = findSpot(w, b.pos.x, b.pos.y, b.pos.z, this.dims(), 5) ?? (this.lastGood && findSpot(w, this.lastGood.x, this.lastGood.y, this.lastGood.z, this.dims(), 3));
    if (!s) return;
    const fly = b.flying;
    b.teleport(s.x, s.y, s.z);
    b.flying = fly;
    this.path = null;
    this.game.botStats = this.game.botStats ?? { ejects: 0, snaps: 0 };
    this.game.botStats.ejects++;
  }

  // ------------------------------------------------------------ perception

  enemies() {
    const out = [];
    for (const o of this.game.actors.values()) if (o !== this.a && o.alive && this.game.isEnemy(this.a, o) && !o.hidden) out.push(o);
    return out;
  }

  remember(o, seen) {
    const q = o.body.pos, v = o.body.vel;
    this.mem.set(o.id, { x: q.x, y: q.y, z: q.z, vx: v.x, vz: v.z, t: this.game.tickN, seen });
  }

  // Update what this bot knows (every 3 ticks, staggered between bots).
  perceiveAll() {
    const game = this.game, a = this.a, now = game.tickN;
    if ((now + this.slot) % 3 !== 0) return;
    const p = a.body.pos;
    const share = a.team >= 0 && !a.mob;
    const intel = share ? (game.botIntel ??= new Map()) : null;
    let tmap = null;
    if (intel) { tmap = intel.get(a.team); if (!tmap) intel.set(a.team, tmap = new Map()); }
    const enemies = this.enemies();
    for (const o of enemies) {
      if (this.omniscient) { this.remember(o, this.sees(o)); continue; }
      const q = o.body.pos;
      const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      let seen = false, known = false;
      if (d < this.sightRange && this.sees(o)) seen = known = true;
      else if (d < this.hearing) known = true;
      else if (o.gunCd > 0 && d < 48) known = true;                                   // gunfire is loud
      else if (o === a.lastHurtBy && now - a.lastHurtAt < 40) known = true;
      if (known) {
        this.remember(o, seen);
        if (seen && tmap) tmap.set(o.id, { x: q.x, y: q.y, z: q.z, t: now });
      } else if (tmap) {
        // A teammate's callout.
        const i = tmap.get(o.id), m = this.mem.get(o.id);
        if (i && now - i.t < 100 && (!m || m.t < i.t)) this.mem.set(o.id, { x: i.x, y: i.y, z: i.z, vx: 0, vz: 0, t: i.t, seen: false });
      }
    }
    for (const [id, m] of this.mem) {
      const o = game.actors.get(id);
      if (!o || !o.alive || now - m.t > 600 || !game.isEnemy(a, o) || o.hidden) this.mem.delete(id);
    }
    // Nothing known for a long while: a hunch about where the nearest enemy
    // roughly is (keeps hide-and-wait stalemates from lasting forever).
    if (this.mem.size || a.mob) this.noIntel = 0;
    else if (++this.noIntel > 100 && enemies.length) {
      this.noIntel = 0;
      let best = null, bd = Infinity;
      for (const o of enemies) { const d = Math.hypot(o.body.pos.x - p.x, o.body.pos.z - p.z); if (d < bd) { bd = d; best = o; } }
      const q = best.body.pos;
      this.mem.set(best.id, { x: q.x + (Math.random() - 0.5) * 12, y: q.y, z: q.z + (Math.random() - 0.5) * 12, vx: 0, vz: 0, t: now - 300, seen: false, hunch: true });
    }
  }

  // Nearest enemy this bot knows about (needSight: one it can see right now).
  nearestEnemy(range = 30, needSight = false) {
    let best = null, bd = range;
    const p = this.a.body.pos, now = this.game.tickN;
    for (const o of this.enemies()) {
      let q;
      if (this.omniscient) q = o.body.pos;
      else {
        const m = this.mem.get(o.id);
        if (!m) continue;
        q = m;
        if (needSight && !(m.seen && now - m.t <= 4)) continue;
      }
      if (needSight && this.omniscient && !this.sees(o)) continue;
      let d = Math.hypot(q.x - p.x, (q.y - p.y) * 1.5, q.z - p.z);
      // Prefer weak and already-hurt targets, and whoever hit us last.
      d *= 0.7 + 0.3 * (o.hp / o.maxHp);
      if (o === this.a.lastHurtBy && now - this.a.lastHurtAt < 100) d *= 0.5;
      const m = this.mem.get(o.id);
      if (m && !this.omniscient) d *= 1 + Math.min(1, (now - m.t) / 400) * 0.5;   // stale info matters less
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  // Line of sight from our eyes to their head or chest (cached per tick).
  sees(o) {
    const now = this.game.tickN;
    if (this.seeT !== now) { this.seeT = now; this.seeC = {}; }
    let v = this.seeC[o.id];
    if (v === undefined) {
      const e = this.eye(), b = o.body.pos, w = this.game.world;
      v = canSeeVisual(w, e.x, e.y, e.z, b.x, b.y + o.body.h * 0.85, b.z) || canSeeVisual(w, e.x, e.y, e.z, b.x, b.y + o.body.h * 0.45, b.z);
      this.seeC[o.id] = v;
    }
    return v;
  }

  visibleNow(t) {
    if (!t) return false;
    const m = this.mem.get(t.id);
    return this.omniscient ? this.sees(t) : !!(m && m.seen && this.game.tickN - m.t <= 4);
  }

  // The bot reacts to where the target was `react` ticks ago (human delay).
  // Targets out of sight are where we last knew them to be.
  perceive(t) {
    const m = this.mem.get(t.id);
    if (!this.omniscient && m && !(m.seen && this.game.tickN - m.t <= 4)) {
      this.seen = { id: t.id, x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0 };
      return { x: m.x, y: m.y, z: m.z, stale: true };
    }
    const now = this.game.tickN;
    if (!this.a.mob) {
      // Spotting someone new (or again after a while): a human startle delay,
      // longer for the less talented, before the first shot or swing.
      if (now - (this.visT[t.id] ?? -999) > 30) this.surpriseUntil = Math.max(this.surpriseUntil, now + this.d.react + 3 + Math.floor(Math.random() * 6 / this.skill));
      this.visT[t.id] = now;
      // Attention lapses: now and then a bot is slow to follow for a moment.
      if (now > this.lapseUntil + 60 && Math.random() < 0.004) this.lapseUntil = now + 8 + Math.floor(Math.random() * 14);
    }
    this.reactTimer--;
    if (!this.seen || this.seen.id !== t.id || this.reactTimer <= 0) {
      const p = t.body.pos, v = t.body.vel;
      this.seen = { id: t.id, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z };
      this.reactTimer = this.d.react;
      this.aimErr.yaw = (Math.random() - 0.5) * this.d.aim * 2;
      this.aimErr.pitch = (Math.random() - 0.5) * this.d.aim;
    }
    // Extrapolate to "now" using the remembered velocity (scaled by skill).
    const k = (this.d.react - this.reactTimer) * this.d.lead;
    return { x: this.seen.x + this.seen.vx * k, y: this.seen.y, z: this.seen.z + this.seen.vz * k };
  }

  // ------------------------------------------------------------ aiming & turning

  turnTo(yaw, pitch = null, rate = this.d.turn) {
    const a = this.a;
    const dy = angleDiff(yaw, a.yaw);
    if (!a.mob && this.game.tickN < this.lapseUntil) rate *= 0.35;
    // Big flicks overshoot a little and then correct (speed costs precision).
    if (!a.mob && Math.abs(dy) > 0.7 && (this.flickT ?? 0) < this.game.tickN) {
      this.flickT = this.game.tickN + 12;
      this.aimErr.yaw += Math.sign(dy) * (0.06 + Math.random() * 0.1) / this.skill;
    }
    // Eased turn (no instant snap): a share of the remaining angle per tick,
    // capped, so turns start fast and settle smoothly like a mouse flick.
    a.yaw += Math.max(-rate * 1.6, Math.min(rate * 1.6, dy * Math.min(0.8, rate * 1.25)));
    if (pitch !== null) a.pitch += (pitch - a.pitch) * Math.min(1, rate * 2);
    return Math.abs(angleDiff(yaw, a.yaw));
  }

  lookAt(x, y, z, rate) {
    const p = this.a.body.pos;
    const dx = x - p.x, dz = z - p.z, dy = y - (p.y + 1.62);
    return this.turnTo(yawTo(dx, dz), -Math.atan2(dy, Math.hypot(dx, dz)), rate);
  }

  // ------------------------------------------------------------ safety

  // Is there ground (within a safe fall) under the point dist ahead in dir?
  groundAhead(dirYaw, dist = 0.9, maxFall = 4) {
    const p = this.a.body.pos, w = this.game.world;
    const x = Math.floor(p.x - Math.sin(dirYaw) * dist), z = Math.floor(p.z - Math.cos(dirYaw) * dist);
    const y0 = Math.floor(p.y + 0.01);
    if (w.solidAt(x, y0, z) || w.solidAt(x, y0 + 1, z)) return true;   // a wall, not a cliff
    for (let y = y0 - 1; y >= y0 - maxFall; y--) {
      const b = BLOCKS[w.get(x, y, z)];
      if (b.damage) return false;
      if (b.solid || b.liquid || b.climbable) return true;
    }
    return false;
  }

  // Apply forward/strafe while refusing to step toward a drop.
  safeMove(forward, strafe, maxFall = 4) {
    const a = this.a;
    if (!a.body.onGround && !a.body.inWater) { a.input.forward = forward; a.input.strafe = strafe; return; }
    const dirYaw = a.yaw + Math.atan2(-strafe, forward);
    if ((forward || strafe) && !this.groundAhead(dirYaw, 0.75, maxFall)) {
      // Try just forward, or just strafe.
      if (forward && this.groundAhead(a.yaw, 0.75, maxFall)) { a.input.forward = forward; return; }
      if (strafe && this.groundAhead(a.yaw + Math.atan2(-strafe, 0), 0.75, maxFall)) { a.input.strafe = strafe; return; }
      a.input.sneak = true;  // stop at the edge
      return;
    }
    a.input.forward = forward;
    a.input.strafe = strafe;
  }

  // ------------------------------------------------------------ movement

  plan(x, y, z, opts = {}) {
    const game = this.game;
    const want = opts.maxNodes ?? game.navBudget ?? 2000;
    // Wide or tall bodies (big creatures) cost more per node: they get
    // proportionally fewer nodes from the shared per-tick budget.
    const D = this.dims(), cost = Math.max(1, ((2 * D.hw + 1) ** 2 * Math.ceil(D.h + 0.5)) / 6);
    const n = takeBudget(game, Math.round(want / Math.sqrt(cost)) * cost);
    if (!n) return false;
    const p = this.a.body.pos;
    const path = findPath(game.world, p, { x, y, z }, {
      near: Math.max(0, (opts.near ?? 0.6) - 0.5), partial: true, maxNodes: Math.max(50, Math.floor(n / cost)),
      parkour: game.rules.botParkour !== false && !this.a.mob && opts.parkour !== false, maxDrop: opts.maxDrop ?? (this.a.mob ? 4 : 3), ...this.dims(),
    });
    refundBudget(game, n - navStats.last * cost);
    // A route that stops short (goal unreachable or too far for the budget):
    // don't search again for a while unless the goal moves a lot.
    this.partial = !navStats.complete;
    this.path = path;
    this.pathTarget = { x, y, z };
    this.pathAge = 0;
    this.node = 0;
    return true;
  }

  goto(x, y, z, opts = {}) {
    const a = this.a, p = a.body.pos;
    const near = opts.near ?? 0.6;
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist <= near && Math.abs(y - p.y) < 2) { this.path = null; return true; }
    if (a.body.flying && a.def?.fly) return this.flyTo(x, y, z);
    // Re-plan when the target moved, the path is old or used up.
    this.pathAge++;
    const moved = this.pathTarget ? Math.hypot(this.pathTarget.x - x, this.pathTarget.z - z) + Math.abs(this.pathTarget.y - y) : 99;
    const now = this.game.tickN;
    const used = this.path && this.node >= this.path.length;
    if ((!this.path || moved > Math.max(2, dist * 0.3) || this.pathAge > 100 || used || this.repath) && !this.climbing()) {
      // Paths are expensive: spread replans over ticks (and a shared budget);
      // after a failed or partial search wait before trying again; far
      // targets that move get re-planned less often.
      const wait = this.noPathUntil > now && moved < Math.max(3, dist * 0.5);
      const minAge = this.path && !used ? Math.min(30, 4 + dist * 0.4) : 4;
      if (!wait && (this.pathAge > minAge || !this.path || this.repath) && this.plan(x, y, z, opts)) {
        this.repath = false;
        if (!this.path || !this.path.length) this.noPathUntil = now + 20 + Math.floor(Math.random() * 10);
        else if (this.partial) this.noPathUntil = now + 30 + Math.floor(Math.random() * 20);
      }
    }
    if (!this.path || !this.path.length || this.node >= this.path.length) {
      // Right under/over a goal we can't reach (a post on a roof with no way
      // up): stand still and tell the mode (bot.unreachable, bot.stuck).
      if (dist < 1.6 && Math.abs(y - p.y) > 2 && this.noPathUntil > now && !this.canBridge()) {
        this.unreachable = { x, y, z, t: now };
        this.stuck = Math.max(this.stuck, 5);
        return false;
      }
      // No route: walk straight at it (and bridge if we can and there's a gap).
      const yaw = yawTo(x - p.x, z - p.z);
      this.turnTo(yaw, 0.1);
      if (this.canBridge() && !this.groundAhead(yaw, 0.9, 3)) return this.bridge(yaw);
      this.safeMove(1, 0);
      if (a.body.collidedH && a.body.onGround) a.input.jump = true;
      return false;
    }
    this.followPath(opts);
    return false;
  }

  // Halfway up a ladder on a route that goes up: finish the climb before
  // switching plans (no dithering up and down the rungs when the goal
  // flips). Gives up after 3 s.
  climbing() {
    const b = this.a.body, n = this.path?.[this.node];
    if (!b.onLadder || !n || this.stuck >= 2) { this.climbT = 0; return false; }
    if ((n[4] ?? n[1]) < b.pos.y - 0.2 || (n[3] !== 'climb' && n[3] !== 'up')) { this.climbT = 0; return false; }
    return ++this.climbT < 60;
  }

  // Flying mobs: straight at it while the line is clear; when a wall is in
  // the way (or it keeps bumping into one) follow a walking route around it
  // (a flier can go anywhere a walker can; the runtime picks its height).
  flyTo(x, y, z) {
    const a = this.a, b = a.body, p = b.pos, w = this.game.world, now = this.game.tickN;
    if ((now + this.slot) % 5 === 0 || this.flyClear === undefined) this.flyClear = canSee(w, p.x, p.y + b.h * 0.5, p.z, x, y + 0.6, z);
    this.flyBump = b.collidedH ? (this.flyBump ?? 0) + 1 : Math.max(0, (this.flyBump ?? 0) - 1);
    let tx = x, tz = z;
    if (!this.flyClear || this.flyBump > 8) {
      const moved = this.pathTarget ? Math.hypot(this.pathTarget.x - x, this.pathTarget.z - z) : 99;
      if ((!this.path || ++this.pathAge > 60 || moved > 3 || this.node >= this.path.length) && this.noPathUntil <= now) {
        if (this.plan(x, y, z, { parkour: false, maxDrop: 12, near: 1.5 }) && !this.path?.length) this.noPathUntil = now + 30;
      }
      const path = this.path;
      if (path && path.length) {
        let n = path[this.node];
        while (n && Math.hypot(n[0] + 0.5 - p.x, n[2] + 0.5 - p.z) < 0.7) n = path[++this.node];
        if (n) { tx = n[0] + 0.5; tz = n[2] + 0.5; }
      }
    }
    const yaw = yawTo(tx - p.x, tz - p.z);
    this.turnTo(yaw, 0, 0.5);
    a.input.forward = 1;
    if (b.collidedH) { if (--this.strafeTimer <= 0) { this.strafeDir = -(this.strafeDir || 1); this.strafeTimer = 20; } a.input.strafe = this.strafeDir; }
    return false;
  }

  reached(n) {
    const p = this.a.body.pos;
    const s = n[4] ?? n[1];
    const flat = Math.hypot(n[0] + 0.5 - p.x, n[2] + 0.5 - p.z);
    if (n[3] === 'climb') return flat < 0.5 && Math.abs(s - p.y) < 0.35;
    return flat < 0.42 && Math.abs(s - p.y) < 0.75;
  }

  // Can the body walk in a straight line from here to (tx, tz) on level s?
  canWalkStraight(tx, tz, s) {
    const a = this.a, b = a.body, p = b.pos, w = this.game.world, D = this.dims();
    if (Math.abs(p.y - s) > 0.05) return false;
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const steps = Math.ceil(d / 0.3);
    for (let i = 1; i <= steps; i++) {
      const x = p.x + dx * i / steps, z = p.z + dz * i / steps;
      const f = nodeFloor(w, Math.floor(x), Math.floor(s + 0.01), Math.floor(z), D);
      if (Number.isNaN(f) || Math.abs(f - s) > 0.05) return false;
      // Body box at this sample must be clear (handles walls between cells).
      if (bodyOverlap(w, { pos: { x, y: s, z }, hw: b.hw + 0.02, h: b.h })) return false;
    }
    return true;
  }

  followPath(opts = {}) {
    const a = this.a, b = a.body, p = b.pos, w = this.game.world;
    let n = this.path[this.node];
    // Skip nodes we've already reached.
    while (n && this.reached(n)) { this.node++; n = this.path[this.node]; }
    if (!n) return;
    // Smooth corners: aim past a walk node when the next one is straight ahead and clear.
    const n2 = this.path[this.node + 1];
    if (n2 && n[3] === 'walk' && n2[3] === 'walk' && b.onGround && Math.abs((n[4] ?? n[1]) - (n2[4] ?? n2[1])) < 0.05 && Math.hypot(n[0] + 0.5 - p.x, n[2] + 0.5 - p.z) < 1.6) {
      if (this.smoothT !== this.game.tickN >> 2 || this.smoothN !== this.node) {
        this.smoothT = this.game.tickN >> 2; this.smoothN = this.node;
        this.smoothOk = this.canWalkStraight(n2[0] + 0.5, n2[2] + 0.5, n2[4] ?? n2[1]);
      }
      if (this.smoothOk) {
        this.node++; n = n2;
        // Keep looking further ahead (up to 3 more walk nodes on this level).
        for (let i = 1; i <= 3; i++) {
          const n3 = this.path[this.node + 1];
          if (!n3 || n3[3] !== 'walk' || Math.abs((n3[4] ?? n3[1]) - (n[4] ?? n[1])) > 0.05) break;
          if (!this.canWalkStraight(n3[0] + 0.5, n3[2] + 0.5, n3[4] ?? n3[1])) break;
          this.node++; n = n3;
        }
      }
    }
    const [nx, ny, nz, move] = n;
    const ns = n[4] ?? ny;
    const tx = nx + 0.5, tz = nz + 0.5;
    const dx = tx - p.x, dz = tz - p.z;
    const flat = Math.hypot(dx, dz);
    const hereId = w.get(Math.floor(p.x), Math.floor(p.y + 0.1), Math.floor(p.z));
    const here = BLOCKS[hereId];
    // Right on the node centre the direction is noise: keep facing as we are.
    let yaw = flat < 0.12 ? a.yaw : yawTo(dx, dz);
    let forward = 1;
    // Ladder: once in the ladder cell, press into the wall behind it to go up;
    // let go (stand still) to slide down.
    const onLadder = here.climbable;
    if (onLadder && move === 'climb' && flat < 0.35) {
      if (ns > p.y - 0.1) yaw = this.ladderYaw(hereId, Math.floor(p.x), Math.floor(p.y + 0.1), Math.floor(p.z)) ?? yaw;
      else forward = 0;
    }
    const precise = onLadder || move === 'climb' || move === 'jump' || move === 'swim';
    const err = this.turnTo(yaw, null, precise ? Math.max(this.d.turn, 0.9) : 0.3);
    a.pitch += ((onLadder ? -0.6 : 0.12 + Math.sin(this.game.tickN * 0.05 + this.a.id.length) * 0.08) - a.pitch) * 0.15;
    const straight = err < 0.4;
    if (precise || !forward) a.input.forward = forward ? (err < 1.2 ? 1 : 0.3) : 0;
    else {
      // WASD-style: keep moving toward the node while still turning, so the
      // path curves instead of stop-turn-go.
      // A slight weave on long straight runs: people don't walk laser lines.
      const weave = flat > 2.5 ? Math.sin(this.game.tickN * 0.09 + (this.weaveSeed ??= Math.random() * 6)) * 0.22 : 0;
      const rel = Math.atan2(Math.sin(yaw + weave - a.yaw), Math.cos(yaw + weave - a.yaw));
      const f = Math.cos(rel), s = -Math.sin(rel), k = 1 / Math.max(Math.abs(f), Math.abs(s), 1e-3);
      a.input.forward = Math.max(-1, Math.min(1, f * k));
      a.input.strafe = Math.max(-1, Math.min(1, s * k));
      if (Math.abs(rel) > 2.2) { a.input.forward *= 0.4; a.input.strafe *= 0.4; }
    }
    // Climbing: stay centred on the ladder column (sidestep while pressing
    // into the wall) so the head fits through a hatch in the floor above.
    if (onLadder && move === 'climb' && forward) {
      const cx = Math.floor(p.x) + 0.5 - p.x, cz = Math.floor(p.z) + 0.5 - p.z;
      const side = cx * Math.cos(a.yaw) - cz * Math.sin(a.yaw);
      a.input.strafe = Math.abs(side) > 0.04 ? Math.max(-1, Math.min(1, side * 6)) : 0;
    }
    // Close to a precise node (ladder, drop, narrow gap): don't overshoot.
    if (forward && flat < 0.6 && (move === 'climb' || move === 'drop') && !onLadder) { a.input.forward *= 0.5; a.input.strafe *= 0.5; }
    // Sprint on straight runs and always for gap jumps.
    a.input.sprint = (opts.sprint !== false && straight && this.game.rules.botSprint !== false && !onLadder && flat > 1.2) || move === 'jump';
    const below = BLOCKS[w.get(Math.floor(p.x), Math.floor(p.y - 0.5), Math.floor(p.z))];
    if (move === 'up' && b.onGround && flat < 1.6 && ns - p.y > b.stepHeight - 0.05) a.input.jump = true;
    if (move === 'swim' && ns > p.y - 0.2) a.input.jump = true;
    if (here.liquid && !(move === 'climb' && ns < p.y - 0.3)) a.input.jump = true;
    if (move === 'jump' && b.onGround) {
      // Jump at the very edge of the block we stand on.
      const ahead = !this.groundAhead(yaw, 0.45, 1);
      if (ahead || (below && !below.solid)) a.input.jump = true;
    }
    // Only hop a real one-block step ahead (not other bodies or tall walls).
    if (b.collidedH && b.onGround && !onLadder) {
      const fx = Math.floor(p.x - Math.sin(a.yaw) * 0.7), fz = Math.floor(p.z - Math.cos(a.yaw) * 0.7), fy = Math.floor(p.y + 0.01);
      if (w.solidAt(fx, fy, fz) && !w.solidAt(fx, fy + 1, fz) && !w.solidAt(fx, fy + 2, fz)) a.input.jump = true;
    }
  }

  // Direction to push to climb a ladder: into the wall it hangs on.
  // (The wall may start at head height on a ladder below an overhang.)
  ladderYaw(id, x, y, z) {
    const w = this.game.world;
    for (const yy of [y, y + 1]) {
      if (id >= B.LADDER && id < B.LADDER + 4) {
        const f = LADDER_FACINGS[id - B.LADDER];
        if (w.solidAt(x - f[0], yy, z - f[2])) return yawTo(-f[0], -f[2]);
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.solidAt(x + dx, yy, z + dz)) return yawTo(dx, dz);
    }
    return null;
  }

  wander(g = {}) {
    const a = this.a, p = a.body.pos;
    if (!this.wanderTo || Math.random() < 0.004 || Math.hypot(this.wanderTo.x - p.x, this.wanderTo.z - p.z) < 1.2) {
      this.wanderTo = null;
      const c = g.center ?? p;
      const r = g.radius ?? 14;
      // Pick from places we can actually reach (cheap flood), else a random surface spot.
      if (takeBudget(this.game, 300)) {
        const f = flood(this.game.world, p, { maxNodes: 300, maxCost: r * 2.2, ...this.dims(), maxDrop: 3, parkour: false });
        const ok = f?.nodes.filter((n) => n.g > Math.min(5, r * 0.4) && Math.hypot(n.x + 0.5 - c.x, n.z + 0.5 - c.z) <= r + 1) ?? [];
        if (ok.length) {
          const n = ok[Math.floor(Math.random() * ok.length)];
          this.wanderTo = { x: n.x + 0.5, y: n.s, z: n.z + 0.5 };
          this.path = f.pathTo(n); this.node = 0; this.pathTarget = { ...this.wanderTo }; this.pathAge = 0;
        }
      }
      if (!this.wanderTo) {
        for (let i = 0; i < 12; i++) {
          const x = c.x + (Math.random() - 0.5) * r * 2, z = c.z + (Math.random() - 0.5) * r * 2;
          const sy = this.game.world.surface(Math.floor(x), Math.floor(z), Math.min(this.game.world.sy - 1, Math.floor(p.y + 6)));
          if (sy > 0 && Math.abs(sy - p.y) < 6 && standable(this.game.world, Math.floor(x), sy, Math.floor(z))) { this.wanderTo = { x, y: sy, z }; break; }
        }
      }
      if (!this.wanderTo) return;
    }
    if (this.goto(this.wanderTo.x, this.wanderTo.y, this.wanderTo.z, { sprint: false, near: 1 })) this.wanderTo = null;
  }

  // Known threats near us, as positions.
  threats(range = 24, extra = null) {
    const p = this.a.body.pos, out = [];
    for (const o of this.enemies()) {
      const m = this.omniscient ? o.body.pos : this.mem.get(o.id);
      if (!m) continue;
      if (Math.hypot(m.x - p.x, m.z - p.z) < range) out.push({ x: m.x, y: m.y, z: m.z, a: o, melee: this.isMelee(o) });
    }
    if (extra) { const f = extra.body ? extra.body.pos : extra; if (!out.some((t) => t.a === extra)) out.push({ x: f.x, y: f.y, z: f.z, a: extra.body ? extra : null, melee: extra.body ? this.isMelee(extra) : true }); }
    return out;
  }

  isMelee(o) {
    if (o.mob) return !o.def?.ranged;
    const it = getItem(o.inv?.heldId?.());
    return !(it && (it.kind === 'gun' || it.kind === 'bow'));
  }

  allies() {
    const out = [];
    for (const o of this.game.actors.values()) if (o !== this.a && o.alive && !o.spectator && !this.game.isEnemy(this.a, o) && o.team === this.a.team && this.a.team >= 0) out.push(o);
    return out;
  }

  // Run to a reachable spot away from every known threat: up ladders and onto
  // high ground (melee chasers), toward teammates and map posts.
  flee(from, g = {}) {
    const a = this.a, p = a.body.pos;
    const f = from.body ? from.body.pos : from;
    const dx = p.x - f.x, dz = p.z - f.z;
    const d = Math.hypot(dx, dz) || 1;
    const th = this.threats(26, from);
    const tooClose = (q, r) => th.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < r && Math.abs(t.y - q.y) < 2.5);
    this.fleeAge = (this.fleeAge ?? 0) + 1;
    const stale = !this.fleeTo || this.fleeAge > 50 || Math.hypot(this.fleeTo.x - p.x, this.fleeTo.z - p.z) < 1.2 || tooClose(this.fleeTo, 4);
    if (stale && ((this.fleeCd = (this.fleeCd ?? 0) - 1) <= 0 || !this.fleeTo) && !(this.fleeTo && this.climbing())) {
      this.fleeCd = 6;
      const pick = takeBudget(this.game, 350) ? this.pickFlee(th, g) : null;
      if (pick) {
        this.fleeTo = pick.to; this.fleeAge = 0;
        this.path = pick.path; this.node = 0; this.pathTarget = { ...pick.to }; this.pathAge = 0;
      } else {
        this.fleeTo = { x: p.x + (dx / d) * 6, y: p.y, z: p.z + (dz / d) * 6 };
        this.fleeAge = 30;
      }
    }
    if (!this.fleeTo) return;
    this.goto(this.fleeTo.x, this.fleeTo.y, this.fleeTo.z, { sprint: true, near: 0.9 });
    // Jump around when the chaser is close (harder to hit).
    if (d < 3 && a.body.onGround && Math.random() < 0.15) a.input.jump = true;
  }

  pickFlee(th, g = {}) {
    const a = this.a, p = a.body.pos, w = this.game.world;
    const fl = flood(w, p, { maxNodes: 350, maxCost: 34, ...this.dims(), maxDrop: 3, parkour: false });
    if (!fl || fl.nodes.length < 2) return null;
    const melee = th.length ? th.filter((t) => t.melee).length >= th.length / 2 : true;
    const allies = this.allies();
    const posts = g.posts ?? this.game.map?.posts ?? null;
    const bounds = g.bounds, home = g.home;
    let best = null, bs = -Infinity;
    for (const n of fl.nodes) {
      if (n.g < 3) continue;
      const cx = n.x + 0.5, cz = n.z + 0.5;
      // Distance from the threats counts up to a point: a faster chaser
      // catches a lone runner anyway, so being with the team matters more.
      let dmin = 18;
      for (const t of th) dmin = Math.min(dmin, Math.hypot(t.x - cx, t.z - cz) + Math.abs(t.y - n.s) * (melee ? 1.6 : 0.5));
      let s = dmin - n.g * 0.22 + n.climbs * (melee ? 3 : 1) + (n.s - p.y) * (melee ? 0.9 : 0.2);
      let near = 0, closest = Infinity;
      for (const o of allies) {
        const d = Math.hypot(o.body.pos.x - cx, o.body.pos.z - cz), dy = Math.abs(o.body.pos.y - n.s);
        if (d < 6 && dy < 3) near++;
        closest = Math.min(closest, d + dy);
      }
      s += Math.min(4, near) * 2.5;
      if (allies.length && closest > 12) s -= 3;
      if (home) s -= Math.hypot(cx - home.x, cz - home.z) * 0.6 + Math.abs(n.s - home.y) * 0.4;
      if (posts) for (const q of posts) if (Math.hypot(q.x - cx, q.z - cz) < 2.5 && Math.abs(q.y - n.s) < 1.5) { s += 4; break; }
      if (bounds) s -= Math.max(0, Math.hypot(cx - bounds.x, cz - bounds.z) - bounds.r) * 3;
      // Running toward a threat to get there is bad.
      for (const t of th) {
        const tx = t.x - p.x, tz = t.z - p.z, tl = Math.hypot(tx, tz) || 1;
        const nx = cx - p.x, nz = cz - p.z, nl = Math.hypot(nx, nz) || 1;
        if ((tx * nx + tz * nz) / (tl * nl) > 0.6 && nl > tl * 0.5) s -= 12;
      }
      if (s > bs) { bs = s; best = n; }
    }
    if (!best) return null;
    return { to: { x: best.x + 0.5, y: best.s, z: best.z + 0.5 }, path: fl.pathTo(best) };
  }

  // ------------------------------------------------------------ combat

  heldKind() { return getItem(this.a.inv?.heldId())?.kind; }

  gunLoaded(it) {
    const a = this.a;
    if (it.kind === 'bow') return (a.inv?.count?.('arrow') ?? 0) > 0;
    return (a.ammo?.[it.id] ?? it.mag ?? 1) > 0;
  }
  gunUsable(it) {
    if (it.kind === 'bow') return this.gunLoaded(it);
    if (this.gunLoaded(it)) return true;
    const r = this.a.reserve?.[it.id] ?? it.reserve ?? (it.mag ?? 0) * 3;
    return r > 0;
  }
  hasGunAmmo() {
    const inv = this.a.inv;
    if (!inv) return false;
    for (let i = 0; i < 9; i++) { const it = getItem(inv.slots[i]?.id); if (it && (it.kind === 'gun' || it.kind === 'bow') && this.gunUsable(it)) return true; }
    return false;
  }

  equipBest(kind) {
    const inv = this.a.inv;
    if (!inv) return false;
    let best = -1, score = -1;
    for (let i = 0; i < 9; i++) {
      const it = getItem(inv.slots[i]?.id);
      if (!it) continue;
      let s = -1;
      if (kind === 'melee' && (it.kind === 'sword' || it.kind === 'axe')) s = (it.damage ?? 3 + it.tier) + (it.kind === 'sword' ? 1 : 0);
      if (kind === 'gun' && (it.kind === 'gun' || it.kind === 'bow') && this.gunUsable(it)) s = (it.damage ?? 4) * (it.pellets ?? 1) / Math.max(1, (it.cooldown ?? 4) / 4) + (this.gunLoaded(it) ? 20 : 0) + (i === inv.selected ? 0.5 : 0);
      if (kind === 'block' && it.kind === 'block' && BLOCKS[it.block].solid && !BLOCKS[it.block].damage) s = inv.slots[i].count;
      if (kind === 'food' && it.kind === 'food') s = it.food + (it.golden ? 10 : 0);
      if (s > score) { score = s; best = i; }
    }
    if (best >= 0 && inv.selected !== best) { inv.selected = best; inv.touch(); }
    return best >= 0;
  }

  // Use what you picked up, like a player: bring the best weapon, gun and
  // food from the backpack into the hotbar, put armor on, eat when hungry
  // or hurt and nobody is close, golden apple when it's going badly.
  selfCare() {
    const a = this.a, inv = a.inv, g = this.game;
    if (a.mob || !inv || !a.alive || a.spectator) return;
    const rank = (it, kind) => !it ? -1
      : kind === 'melee' ? ((it.kind === 'sword' || it.kind === 'axe') ? (it.damage ?? 3 + (it.tier ?? 0)) : -1)
      : kind === 'gun' ? ((it.kind === 'gun' || it.kind === 'bow') ? (it.damage ?? 4) * (it.pellets ?? 1) : -1)
      : kind === 'food' ? (it.kind === 'food' ? it.food + (it.golden ? 10 : 0) : -1) : -1;
    for (const kind of ['melee', 'gun', 'food']) {
      let hb = -1, hs = -1, bb = -1, bs = -1;
      for (let i = 0; i < inv.slots.length; i++) {
        const r = rank(getItem(inv.slots[i]?.id), kind);
        if (i < 9) { if (r > hs) { hs = r; hb = i; } } else if (r > bs) { bs = r; bb = i; }
      }
      if (bb >= 0 && bs > hs) {
        // Into an empty hotbar slot, else over the weakest non-weapon slot.
        let to = inv.slots.slice(0, 9).findIndex((x) => !x);
        if (to < 0) { to = hb >= 0 ? hb : 8; }
        const tmp = inv.slots[to]; inv.slots[to] = inv.slots[bb]; inv.slots[bb] = tmp; inv.touch();
      }
    }
    // Armor: wear the best pieces carried.
    if (g.rules.armorSlots !== false) for (let i = 0; i < inv.slots.length; i++) {
      const it = getItem(inv.slots[i]?.id);
      if (it?.kind !== 'armor') continue;
      const cur = getItem(inv.armor[it.slot]?.id);
      if ((it.defense ?? 0) > (cur?.defense ?? 0)) { const old = inv.armor[it.slot]; inv.armor[it.slot] = { id: it.id, count: 1 }; inv.slots[i] = old; inv.touch(); break; }   // one piece a second, like a player
    }
    // Eating.
    if (a.eating >= 0) return;
    const foe = this.nearestEnemy(10);
    const hungry = a.food != null && g.rules.hunger && a.food <= 14;
    const hurt = a.hp < a.maxHp * 0.5;
    const dire = a.hp < a.maxHp * 0.3 && foe;
    const hasGolden = inv.slots.some((x) => getItem(x?.id)?.golden);
    if ((dire && hasGolden) || ((hungry || hurt) && !foe)) {
      if (this.equipBest('food')) { const it = getItem(inv.heldId()); if (it?.kind === 'food' && (!dire || it.golden)) g.useItem(a, true); }
    }
  }

  // Swap to another gun that still has rounds in it (faster than reloading).
  swapLoadedGun() {
    const inv = this.a.inv;
    if (!inv) return false;
    for (let i = 0; i < 9; i++) {
      if (i === inv.selected) continue;
      const it = getItem(inv.slots[i]?.id);
      if (it && it.kind === 'gun' && this.gunLoaded(it)) { inv.selected = i; inv.touch(); return true; }
    }
    return false;
  }

  // Holding (or able to swap to) a gun with rounds in it, not mid-reload.
  readyToFire() {
    const a = this.a;
    if (!a.inv) return false;
    const it = getItem(a.inv.heldId());
    if (it && (it.kind === 'gun' || it.kind === 'bow') && a.reload <= 0 && this.gunLoaded(it)) return true;
    if (a.reload > 0) return false;
    for (let i = 0; i < 9; i++) { const o = getItem(a.inv.slots[i]?.id); if (o && o.kind === 'gun' && this.gunLoaded(o)) return true; }
    return false;
  }

  // Top off the magazine when nothing is around.
  idleReload() {
    const a = this.a;
    if (!a.inv || a.reload > 0 || (this.game.tickN + this.slot) % 20 !== 0) return;
    const it = getItem(a.inv.heldId());
    if (!it || it.kind !== 'gun') return;
    const have = a.ammo?.[it.id] ?? it.mag;
    if (have >= it.mag * 0.6) return;
    if (this.nearestEnemy(14, true)) return;
    this.game.startReload?.(a, it);
  }

  physClear(t) {
    const e = this.eye(), q = t.body.pos;
    return canSee(this.game.world, e.x, e.y, e.z, q.x, q.y + t.body.h * 0.6, q.z) || canSee(this.game.world, e.x, e.y, e.z, q.x, q.y + t.body.h * 0.9, q.z);
  }

  // Melee packs: spread out around the target instead of queueing.
  flankPoint(t, tp, dist) {
    if (dist < 4) return tp;
    const now = this.game.tickN;
    if (this.flank && this.flank.id === t.id && now < this.flank.until) return this.flank.p ?? tp;
    const pack = [];
    for (const o of this.game.actors.values()) {
      if (!o.brain || !o.alive || o.team !== this.a.team || this.game.isEnemy(this.a, o)) continue;
      if (o === this.a || (o.brain.curTarget === t && now - o.brain.curTargetT < 5)) pack.push(o);
    }
    let p = tp;
    if (pack.length >= 2) {
      const tpos = t.body.pos;
      const bearing = (o) => Math.atan2(o.body.pos.z - tpos.z, o.body.pos.x - tpos.x);
      pack.sort((u, v) => bearing(u) - bearing(v));
      const i = pack.indexOf(this.a), n = pack.length;
      let cx = 0, cz = 0;
      for (const o of pack) { cx += o.body.pos.x - tpos.x; cz += o.body.pos.z - tpos.z; }
      const base = Math.atan2(cz, cx);
      const spread = Math.min(1.25, (Math.PI * 1.8) / n);
      const ang = base + (i - (n - 1) / 2) * spread;
      const r = Math.max(2.5, Math.min(5, dist * 0.45));
      const fx = tp.x + Math.cos(ang) * r, fz = tp.z + Math.sin(ang) * r;
      const nn = nearestNode(this.game.world, fx, tp.y + 0.5, fz, this.dims(), 1);
      if (nn && Math.abs(nn.s - tp.y) < 2) p = { x: nn.x + 0.5, y: nn.s, z: nn.z + 0.5 };
    }
    this.flank = { id: t.id, p, until: now + 20 };
    return p;
  }

  fight(t, g = {}) {
    const a = this.a, p = a.body.pos;
    if (!t || !t.alive) return this.wander();
    this.curTarget = t; this.curTargetT = this.game.tickN;
    const tp = this.perceive(t);
    const dx = tp.x - p.x, dz = tp.z - p.z;
    const dist = Math.hypot(dx, dz);
    const dy = tp.y - p.y;
    const visible = dist < 48 && this.visibleNow(t);

    // Low health: back off and eat if we have food (skilled bots do this).
    if (a.hp < a.maxHp * 0.3 && a.food !== undefined && Math.random() < MELEE.retreat && dist > 2.5 && this.equipBest('food')) {
      this.game.useItem(a, true);
      return this.flee(t);
    }
    if (a.hp < a.maxHp * 0.25 && t.hp > a.hp * 1.8 && Math.random() < MELEE.retreat * 0.05 && !g.noRetreat) { this.fleeTimer = 60; }
    if (this.fleeTimer > 0) { this.fleeTimer--; return this.flee(t); }

    // Ranged weapon at medium distance (only fires with a clear shot).
    if (visible && dist > 5 && dist < 28 && !g.noGun && this.hasGunAmmo() && this.equipBest('gun')) { if (this.shootAt(t, tp)) return; }

    // Out of sight: go where we last knew it was; nothing there means search.
    if (tp.stale && Math.hypot(dx, dz) < 1.6 && Math.abs(dy) < 2) {
      this.mem.delete(t.id);
      return this.wander({ center: { x: tp.x, y: tp.y, z: tp.z }, radius: 8 });
    }
    // On the same ladder as the target, far above or below: climb toward it
    // (up: hold jump + forward into the ladder; down: let go and slide).
    if (a.body.onLadder && dist < 2 && Math.abs(dy) > 1.6) {
      this.lookAt(tp.x, tp.y + 1.2, tp.z, 0.3);
      a.input.forward = dy > 0 ? 1 : 0; a.input.strafe = 0; a.input.jump = dy > 0; a.input.sneak = false;
      if (Math.abs(dy) < 2.6) this.attackIfInReach(t, tp);
      return;
    }
    const melee = visible && dist <= 7 && Math.abs(dy) <= 1.6 && this.physClear(t);
    if (!melee) {
      if (!g.noMelee) this.equipBest('melee');
      const ap = visible ? this.flankPoint(t, tp, dist) : tp;
      this.goto(ap.x, ap.y, ap.z, { near: ap === tp ? 1.5 : 1, sprint: true });
      // Zig-zag in (harder to shoot), only on open ground in plain view.
      if (g.weave && visible && dist > 4 && dist < 22 && a.body.onGround && !a.body.onLadder && a.input.forward > 0 && this.groundAhead(a.yaw, 0.9, 2)) {
        const w = Math.sin(this.game.tickN / (5 + (this.slot % 3)) + this.slot);
        a.input.strafe = w > 0.25 ? 0.75 : w < -0.25 ? -0.75 : 0;
      }
      if (visible && dist < 9) this.attackIfInReach(t, tp, g);
      return;
    }

    // Close combat.
    if (!g.noMelee) this.equipBest('melee');
    const aimY = tp.y + Math.min(1.25, t.body.h * 0.7) + this.aimErr.pitch;
    // Zombies (g.zombie): no aim wobble, fast turns, they press right in and
    // never back off; a horde that can't land a bite isn't scary.
    const z = !!g.zombie;
    const yaw = yawTo(dx, dz) + (z ? 0 : this.aimErr.yaw);
    const pitch = -Math.atan2(aimY - (p.y + 1.62), dist);
    this.turnTo(yaw, pitch, z ? Math.max(1, this.d.turn * 2) : this.d.turn * 1.5);

    const keep = z ? 0.9 : MELEE.keep;
    let fwd = dist > keep ? 1 : dist < keep - 0.9 ? -1 : 0;
    if (this.wtap > 0 && !z) fwd = 0;
    // Close-range footwork from the learned model (trained on real players), when there is one.
    if (z || !this.learnedFoot(t, 'zombie', 4.5)) this.safeMove(fwd, z ? this.humanStrafe() * 0.4 : this.humanStrafe(), 3);
    a.input.sprint = fwd > 0 && this.wtap === 0;
    // Crit jumps now and then (same habit at every level).
    if (a.body.onGround && dist < 3.6 && dist > 1.4 && Math.random() < (this.d.crit ?? MELEE.crit) * 0.12) a.input.jump = true;
    if (a.body.collidedH && a.body.onGround) a.input.jump = true;
    this.attackIfInReach(t, tp, g);
  }

  // Strafing like a person: runs of a random length to one side, sometimes
  // the same way again, sometimes a pause, never a perfect metronome. Returns
  // the strafe input for this tick.
  humanStrafe() {
    const a = this.a;
    if (--this.strafeTimer <= 0 || (a.body.collidedH && this.strafeDir && this.strafeLen - this.strafeTimer > 4)) {
      const r = Math.random();
      if (r < (this.d.strafe ?? MELEE.strafe) * 0.75) this.strafeDir = -(this.strafeDir || (Math.random() < 0.5 ? 1 : -1));
      else if (r < (this.d.strafe ?? MELEE.strafe)) this.strafeDir = this.strafeDir || 1;
      else this.strafeDir = 0;
      this.strafeAmt = 0.6 + Math.random() * 0.4;
      this.strafeTimer = this.strafeLen = 6 + Math.floor(Math.random() * (this.strafeDir ? 26 : 14));
    }
    return this.strafeDir * (this.strafeAmt ?? 1);
  }

  // Click like a player: only when the crosshair ray (current yaw and pitch,
  // aim noise and all) hits the target within the player's reach with no
  // block in between, at a human click rate with jitter. Mobs keep their own
  // reach (def.reach) and swing at whatever they face.
  attackIfInReach(t, tp, g = {}) {
    if (g.noMelee || this.attackTimer > 0) return;
    const a = this.a, p = a.body.pos;
    if (a.mob) {
      const dx = tp.x - p.x, dz = tp.z - p.z;
      const reach = (a.def?.reach ?? 1.8) + (t.body.hw - 0.3);
      if (Math.hypot(dx, dz, (tp.y + 0.9) - (p.y + 1.62)) > reach + 0.3) return;
      if (Math.abs(angleDiff(yawTo(dx, dz), a.yaw)) > 0.6) return;
      this.attackTimer = Math.max(1, Math.round(20 / MELEE.cps * (0.8 + Math.random() * 0.5)));
      this.game.attack(a, t);
      return;
    }
    if (Math.hypot(tp.x - p.x, tp.z - p.z) > MELEE.reach + t.body.hw + 0.6) return;
    if (this.game.tickN < this.surpriseUntil) return;
    const e = this.eye();
    // Facing the target (a cone, like a player whose crosshair is on them;
    // the exact eye ray missed most swings at point-blank range) and no
    // block in between.
    const tx = t.body.pos.x - e.x, ty = t.body.pos.y + t.body.h * 0.6 - e.y, tz = t.body.pos.z - e.z, td = Math.hypot(tx, ty, tz) || 1;
    if (Math.abs(angleDiff(yawTo(tx, tz), a.yaw)) > (g.zombie ? 0.8 : 0.5)) return;
    // Ladders and plants between you don't stop a swing (two bots on a ladder used to stand there forever).
    const blk = this.game.shotRay ? this.game.shotRay(e.x, e.y, e.z, tx / td, ty / td, tz / td, td) : this.game.world.raycast(e.x, e.y, e.z, tx / td, ty / td, tz / td, td);
    if (blk && blk.dist < td - 0.4) return;
    // ...and the target's body itself within reach (the ray box is padded).
    const tb = t.body, cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    if (Math.hypot(cl(e.x, tb.pos.x - tb.hw, tb.pos.x + tb.hw) - e.x, cl(e.y, tb.pos.y, tb.pos.y + tb.h) - e.y, cl(e.z, tb.pos.z - tb.hw, tb.pos.z + tb.hw) - e.z) > MELEE.reach) return;
    // Human click timing: 0.7x-1.5x of the average gap, now and then a
    // longer pause.
    const cps = g.zombie ? MELEE.cps : (this.d.cps ?? MELEE.cps);
    this.attackTimer = Math.max(2, Math.round(20 / cps * (0.7 + Math.random() * 0.8) + (!g.zombie && Math.random() < 0.1 ? 4 : 0)));
    const hit = this.game.attack(a, t);
    if (hit && Math.random() < (this.d.wtap ?? MELEE.wtap)) this.wtap = 2 + Math.floor(Math.random() * 2);
  }

  // Would a bullet from our eye reach (x, y, z) on target t? Uses the same
  // block ray as the gun (game.shotRay if the runtime has one, else
  // World.raycast like fireGun), and no teammate may stand in the line.
  clearShot(t, x, y, z, from = this.eye()) {
    const dx = x - from.x, dy = y - from.y, dz = z - from.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.5) return true;
    const dir = { x: dx / d, y: dy / d, z: dz / d };
    const hit = this.game.shotRay ? this.game.shotRay(from.x, from.y, from.z, dir.x, dir.y, dir.z, d) : this.game.world.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, d);
    if (hit && hit.dist < d - 0.45) return false;
    const r = this.game.rayActor?.(this.a, from, dir, d - 0.2);
    if (r && r.actor !== t && !this.game.isEnemy(this.a, r.actor)) return false;
    return true;
  }

  // A part of the target we can hit right now (head, chest, legs) or null.
  aimPoint(t, tp) {
    const h = t.body.h;
    for (const f of [0.55, 0.85, 0.2]) if (this.clearShot(t, tp.x, tp.y + h * f, tp.z)) return { x: tp.x, y: tp.y + h * f, z: tp.z };
    return null;
  }

  // home (optional): the team's spot; backing off and drifting stay near it.
  shootAt(t, tp = null, home = null, hold = false) {
    const a = this.a, p = a.body.pos;
    if (!t || !t.alive || !a.inv) return false;
    tp = tp ?? this.perceive(t);
    let it = getItem(a.inv.heldId());
    if (!it || (it.kind !== 'gun' && it.kind !== 'bow') || !this.gunUsable(it)) { if (!this.equipBest('gun')) return false; it = getItem(a.inv.heldId()); }
    if (!it || (it.kind !== 'gun' && it.kind !== 'bow')) return false;
    const dist = Math.hypot(tp.x - p.x, tp.z - p.z);
    const melee = this.isMelee(t);
    // Empty / reloading: reload behind cover (or swap to a loaded gun when
    // this one can't reload at all; a running reload can't be cancelled).
    if (it.kind === 'gun' && (a.reload > 0 || !this.gunLoaded(it))) {
      if (!(a.reload <= 0 && this.swapLoadedGun())) {
        if (!this.gunLoaded(it) && a.reload <= 0) this.game.startReload?.(a, it);
        if (melee && dist < 5) { this.flee(t, home ? { home } : {}); return true; }
        this.takeCover(t);
        return true;
      }
      it = getItem(a.inv.heldId());
    }
    const visible = this.visibleNow(t) && !tp.stale;
    const aim = visible ? this.aimPoint(t, tp) : null;
    if (!aim) {
      if (hold) { this.lookAt(tp.x, tp.y + 1.4, tp.z, this.d.turn); if (home && Math.hypot(home.x - p.x, home.z - p.z) > 2.5) this.goto(home.x, home.y, home.z, { near: 1.2 }); return true; }
      this.peek(t, tp, dist); return true;
    }
    this.cover = null;
    // Lead the target by its velocity over the projectile flight time.
    const flight = it.kind === 'gun' ? 0 : dist / 2.6;
    const lx = aim.x + (this.seen?.vx ?? 0) * flight * this.d.lead;
    const lz = aim.z + (this.seen?.vz ?? 0) * flight * this.d.lead;
    const drop = it.kind === 'bow' ? dist * dist * 0.004 : 0;
    const err = this.lookAt(lx + this.aimErr.yaw * dist * 0.3, aim.y + drop + this.aimErr.pitch * dist * 0.2, lz, this.d.turn * 1.4);
    // Keep a good distance while shooting (more from melee rushers), strafe a bit.
    const range = it.range ?? 40;
    const keepMin = melee ? 7 : 5, keepMax = Math.min(18, range * 0.7);
    // A rusher closing in on the same level: back off along a real escape
    // route (around furniture, toward teammates, up stairs) while still
    // aiming at it, instead of walking backwards into a wall.
    const closing = melee && dist < keepMin + 1 && Math.abs(tp.y - p.y) < 2.5 && !this.highAbove(t);
    const kiting = closing && this.kite(t, home);
    if (kiting === 'climb') return true;          // turned to climb a ladder: no aim this tick
    if (!kiting && home && !closing && Math.hypot(home.x - p.x, home.z - p.z) > 3.5) {
      // Drifted off the team's spot: sidle back while still aiming.
      if (!this.goHome || this.goHome.until < this.game.tickN || Math.hypot(this.goHome.x - home.x, this.goHome.z - home.z) > 1) {
        this.goHome = { x: home.x, z: home.z, until: this.game.tickN + 40, r: null };
        if (takeBudget(this.game, 200)) {
          const path = findPath(this.game.world, p, home, { maxNodes: 200, near: 2, partial: false, parkour: false, maxDrop: 3, ...this.dims() });
          refundBudget(this.game, 200 - navStats.last);
          if (path?.length) this.goHome.r = { to: { x: home.x, y: home.y, z: home.z }, path, i: 0 };
        }
      }
      if (!this.goHome.r || this.steerRoute(this.goHome.r) !== true) this.safeMove(0, 0);
    } else if (!kiting) {
      const fwd = dist < keepMin && !this.highAbove(t) ? -1 : dist > keepMax && !hold ? 1 : 0;
      // Hold a high post: don't wander off a roof edge to strafe.
      if (!this.learnedFoot(t, 'survivor', 16)) this.safeMove(fwd, this.humanStrafe() * 0.7, fwd < 0 ? 2 : 3);
      if (a.body.collidedH && a.body.onGround && fwd !== 0) a.input.jump = true;
    }
    // Fire only if the barrel's real line (current yaw/pitch) reaches the target.
    if (err < 0.08 + 0.02 * (1 - this.d.aim) && dist <= range + 2 && this.game.tickN >= this.surpriseUntil) {
      const e = this.eye();
      const dirx = -Math.sin(a.yaw) * Math.cos(a.pitch), diry = -Math.sin(a.pitch), dirz = -Math.cos(a.yaw) * Math.cos(a.pitch);
      const d3 = Math.hypot(aim.x - e.x, aim.y - e.y, aim.z - e.z);
      if (this.clearShot(t, e.x + dirx * d3, e.y + diry * d3, e.z + dirz * d3, e)) this.game.useItem(a, true);
    }
    return true;
  }

  // Are we safely above a melee enemy (it would need a ladder or a long way
  // round to reach us)? Then hold the high ground instead of backing off.
  highAbove(t) {
    const p = this.a.body.pos, q = t.body.pos;
    return p.y - q.y > 2.2 && Math.hypot(p.x - q.x, p.z - q.z) < 12;
  }

  // Back away from a rusher along an escape route while facing it.
  // Returns true (moving), 'climb' (turned to climb a ladder on the route)
  // or false (no route: caller does its own thing).
  kite(t, home = null) {
    const a = this.a, now = this.game.tickN;
    const th = this.threats(26, t);
    let r = this.kiteR;
    const unsafe = r && th.some((h) => Math.hypot(h.x - r.to.x, h.z - r.to.z) < 3.5 && Math.abs(h.y - r.to.y) < 2.5);
    if (!r || now > r.until || r.i >= r.path.length || unsafe) {
      // Re-pick at most every 8 ticks; an old (but still safe) route is kept meanwhile.
      if ((this.kiteCd ?? 0) <= now) {
        this.kiteCd = now + 8;
        const pick = takeBudget(this.game, 300) ? this.pickFlee(th, home ? { home } : {}) : null;
        r = this.kiteR = pick && pick.path.length ? { to: pick.to, path: pick.path, i: 0, until: now + 45 } : null;
      } else if (!r || unsafe || r.i >= r.path.length) r = this.kiteR = null;
    }
    if (!r) return false;
    const res = this.steerRoute(r);
    if (!res) this.kiteR = null;
    return res;
  }

  // Move along a route { path, i, to } while facing wherever we're aiming
  // (WASD relative to the current yaw). Ladders, gap jumps and swims need
  // facing the way, so those nodes are followed normally ('climb').
  // Returns true, 'climb', or false when the route is used up.
  steerRoute(r) {
    const a = this.a;
    let n = r.path[r.i];
    while (n && this.reached(n)) n = r.path[++r.i];
    if (!n) return false;
    if (n[3] === 'climb' || n[3] === 'jump' || n[3] === 'swim') {
      this.path = r.path; this.node = r.i; this.pathTarget = { ...r.to }; this.pathAge = 0;
      this.followPath({ sprint: true });
      r.i = this.node;
      return 'climb';
    }
    // String-pull one node ahead when the line is clear.
    const n2 = r.path[r.i + 1];
    const b = a.body, p = b.pos;
    if (n2 && n[3] === 'walk' && n2[3] === 'walk' && Math.abs((n[4] ?? n[1]) - (n2[4] ?? n2[1])) < 0.05 && Math.hypot(n[0] + 0.5 - p.x, n[2] + 0.5 - p.z) < 1.4 &&
      this.canWalkStraight(n2[0] + 0.5, n2[2] + 0.5, n2[4] ?? n2[1])) { r.i++; n = n2; }
    const ns = n[4] ?? n[1];
    const dx = n[0] + 0.5 - p.x, dz = n[2] + 0.5 - p.z;
    const rel = angleDiff(yawTo(dx, dz), a.yaw);
    const f = Math.cos(rel), s = -Math.sin(rel), k = 1 / Math.max(Math.abs(f), Math.abs(s), 1e-3);
    a.input.forward = Math.max(-1, Math.min(1, f * k));
    a.input.strafe = Math.max(-1, Math.min(1, s * k));
    a.input.sprint = a.input.forward >= 0.8;
    if (n[3] === 'up' && b.onGround && Math.hypot(dx, dz) < 1.6 && ns - p.y > b.stepHeight - 0.05) a.input.jump = true;
    if (b.collidedH && b.onGround) a.input.jump = true;
    return true;
  }

  // We know where it is but have no clear shot: step to a spot nearby that
  // has one (around a corner, away from a window), else close the distance.
  peek(t, tp, dist) {
    const a = this.a, p = a.body.pos, now = this.game.tickN;
    if (!this.peekTo || this.peekTo.id !== t.id || now > this.peekTo.until) {
      this.peekTo = { id: t.id, until: now + 25, to: null, path: null };
      if (takeBudget(this.game, 120)) {
        const fl = flood(this.game.world, p, { maxNodes: 120, maxCost: 9, ...this.dims(), maxDrop: 2, parkour: false });
        const h = t.body.h, melee = this.isMelee(t);
        let best = null, bs = Infinity;
        for (const n of fl?.nodes ?? []) {
          if (n.g < 0.5) continue;
          const e = { x: n.x + 0.5, y: n.s + 1.62, z: n.z + 0.5 };
          const dd = Math.hypot(e.x - tp.x, e.z - tp.z);
          if (melee && dd < 5) continue;
          const sc = n.g + (melee ? Math.max(0, 8 - dd) : 0);
          if (sc >= bs) continue;
          if (this.clearShot(t, tp.x, tp.y + h * 0.55, tp.z, e) || this.clearShot(t, tp.x, tp.y + h * 0.85, tp.z, e)) { bs = sc; best = n; }
        }
        if (best) { this.peekTo.to = { x: best.x + 0.5, y: best.s, z: best.z + 0.5 }; this.peekTo.path = fl.pathTo(best); this.path = this.peekTo.path; this.node = 0; this.pathTarget = { ...this.peekTo.to }; this.pathAge = 0; }
      }
    }
    const to = this.peekTo.to;
    if (to) { this.goto(to.x, to.y, to.z, { near: 0.5, sprint: false }); this.lookAt(tp.x, tp.y + 1.4, tp.z, this.d.turn); return; }
    // Nowhere close: get nearer (melee targets: keep some distance).
    if (this.isMelee(t) && dist < 9) return this.flee(t);
    this.goto(tp.x, tp.y, tp.z, { near: Math.min(10, Math.max(3, dist - 4)), sprint: true });
  }

  // Get out of sight of every known threat (to reload), near where we are.
  takeCover(t) {
    const a = this.a, p = a.body.pos, now = this.game.tickN, w = this.game.world;
    const th = this.threats(32, t);
    if (!this.cover || now > this.cover.until || th.some((q) => Math.hypot(q.x - this.cover.x, q.z - this.cover.z) < 4)) {
      this.cover = { x: p.x, y: p.y, z: p.z, until: now + 30, none: true };
      if (takeBudget(this.game, 160)) {
        const fl = flood(w, p, { maxNodes: 160, maxCost: 14, ...this.dims(), maxDrop: 3, parkour: false });
        let best = null, bs = Infinity;
        for (const n of fl?.nodes ?? []) {
          const cx = n.x + 0.5, cz = n.z + 0.5;
          let dmin = 99;
          for (const q of th) dmin = Math.min(dmin, Math.hypot(q.x - cx, q.z - cz));
          if (dmin < 5) continue;
          const sc = n.g - Math.min(dmin, 16) * 0.3;
          if (sc >= bs) continue;
          // Hidden if no threat's eye sees our chest or head there.
          let hidden = true;
          for (const q of th) {
            if (canSeeVisual(w, q.x, q.y + 1.6, q.z, cx, n.s + 1.0, cz) || canSeeVisual(w, q.x, q.y + 1.6, q.z, cx, n.s + 1.6, cz)) { hidden = false; break; }
          }
          if (hidden) { bs = sc; best = n; }
        }
        if (best) {
          this.cover = { x: best.x + 0.5, y: best.s, z: best.z + 0.5, until: now + 60 };
          this.path = fl.pathTo(best); this.node = 0; this.pathTarget = { x: this.cover.x, y: this.cover.y, z: this.cover.z }; this.pathAge = 0;
        }
      }
    }
    if (this.cover.none) {
      // No cover around: keep away from rushers.
      if (this.isMelee(t)) return this.flee(t);
      return;
    }
    const tp = this.mem.get(t.id) ?? t.body.pos;
    if (this.goto(this.cover.x, this.cover.y, this.cover.z, { near: 0.5, sprint: true })) this.lookAt(tp.x, tp.y + 1.4, tp.z, this.d.turn);
  }

  // ------------------------------------------------------------ team goals

  // 'survive': hold a defensible post as a team and fight from it. Shoot what
  // we can see from our spot, back off toward the group (never away from it)
  // when something gets close, reload behind teammates or cover, and move
  // together to another post when this one is overrun (postSpot).
  survive(g = {}) {
    const a = this.a, p = a.body.pos;
    const spot = this.postSpot(g);
    const home = spot ? { x: spot.post.x, y: spot.post.y, z: spot.post.z } : null;
    const t = this.nearestEnemy(g.range ?? 60);
    if (t) {
      const tp = this.perceive(t);
      const dist = Math.hypot(tp.x - p.x, tp.z - p.z), dy = Math.abs(tp.y - p.y);
      const melee = this.isMelee(t);
      const visible = this.visibleNow(t);
      if (melee && dist < 4.5 && dy < 2.5 && !this.highAbove(t)) {
        // Loaded and in sight: keep firing while backing off toward the team
        // (shootAt kites). Cornered or it's coming up a ladder below us:
        // point blank. Empty: fall back behind the others.
        if (visible && this.readyToFire() && dist > 1.8) { if (this.shootAt(t, tp, home)) return; }
        if (this.hasGunAmmo() && (this.stuck > 2 || tp.y < p.y - 1)) { if (this.shootAt(t, tp, home)) return; }
        return this.flee(t, { ...g, home });
      }
      if (visible && dist < 45 && this.hasGunAmmo()) { if (this.shootAt(t, tp, home)) return; }
      // Heard (not seen) close by on our level: fall back toward the team.
      if (melee && dist < 8 && dy < 3) return this.flee(t, { ...g, home });
    }
    if (this.hasGunAmmo()) this.equipBest('gun');
    this.idleReload();
    if (!spot) return this.wander({ radius: 10 });
    if (Math.hypot(spot.x - p.x, spot.z - p.z) > 0.9 || Math.abs(spot.y - p.y) > 1.2) return this.goto(spot.x, spot.y, spot.z, { near: 0.7, sprint: true });
    // On post: watch the most likely direction (last known enemy, else the
    // way out of the post, sweeping slowly like a player would).
    const m = t ? this.mem.get(t.id) : null;
    if (m) this.lookAt(m.x, m.y + 1.4, m.z, this.d.turn * 0.6);
    else {
      const out = Math.atan2(p.z - spot.post.z, p.x - spot.post.x) + Math.sin(this.game.tickN / 60 + this.slot) * 0.9;
      this.lookAt(p.x + Math.cos(out) * 8, p.y + 1.4, p.z + Math.sin(out) * 8, 0.12);
    }
  }

  // The team's post (shared by teammates) and this bot's own spot near it.
  postSpot(g = {}) {
    const game = this.game, a = this.a, now = game.tickN;
    const posts = g.posts ?? game.map?.posts ?? this.autoPosts();
    if (!posts || !posts.length) return null;
    game.botPosts = game.botPosts ?? new Map();
    let tp = game.botPosts.get(a.team);
    const allies = [a, ...this.allies()];
    const th = this.threats(40);
    const overrun = (q) => th.filter((t) => Math.hypot(t.x - q.x, t.z - q.z) < 5 && Math.abs(t.y - q.y) < 2.5).length >= 2;
    if (!tp || now > tp.until || overrun(tp.post)) {
      let cx = 0, cz = 0;
      for (const o of allies) { cx += o.body.pos.x; cz += o.body.pos.z; }
      cx /= allies.length; cz /= allies.length;
      let best = null, bs = -Infinity;
      for (const q of posts) {
        let s = -Math.hypot(q.x - cx, q.z - cz) * 0.25 + (q.y - (game.map?.gy ?? q.y)) * 0.6 + (q.score ?? 0);
        for (const t of th) s -= Math.max(0, 12 - Math.hypot(t.x - q.x, t.z - q.z)) * 0.8;
        if (tp && q === tp.post) s += overrun(q) ? -20 : 3;
        if (s > bs) { bs = s; best = q; }
      }
      tp = { post: best, until: now + 900 + Math.floor(Math.random() * 400) };
      game.botPosts.set(a.team, tp);
    }
    // Our own spot: around the post, one per teammate.
    const q = tp.post;
    if (!this.mySpot || this.mySpot.post !== q) {
      const i = allies.filter((o) => o.brain).sort((u, v) => u.brain.slot - v.brain.slot).indexOf(a);
      const ang = i * 2.39996, r = i === 0 ? 0 : 1.2 + Math.min(2.5, i * 0.35);
      const n = nearestNode(game.world, q.x + Math.cos(ang) * r, q.y, q.z + Math.sin(ang) * r, this.dims(), 1) ?? nearestNode(game.world, q.x, q.y, q.z, this.dims(), 1);
      this.mySpot = { post: q, x: n ? n.x + 0.5 : q.x, y: n ? n.s : q.y, z: n ? n.z + 0.5 : q.z };
    }
    return this.mySpot;
  }

  // Posts for maps that don't list any: high, reachable nodes with walls
  // around (found once per game by flooding from this bot).
  autoPosts() {
    const game = this.game;
    if (game.botAutoPosts) return game.botAutoPosts;
    if (!takeBudget(game, 2500)) return null;
    const p = this.a.body.pos, w = game.world;
    const fl = flood(w, p, { maxNodes: 2500, ...this.dims(), maxDrop: 3, parkour: false });
    if (!fl) return null;
    let ground = Infinity;
    for (const n of fl.nodes) ground = Math.min(ground, n.s);
    const cand = [];
    for (const n of fl.nodes) {
      const up = n.s - ground;
      if (up < 2.5) continue;
      let walls = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (blockProfile(w.get(n.x + dx, Math.floor(n.s + 0.6), n.z + dz)).solid) walls++;
      cand.push({ x: n.x + 0.5, y: n.s, z: n.z + 0.5, score: up * 0.5 + walls * 0.8 + n.climbs * 2 });
    }
    cand.sort((u, v) => v.score - u.score);
    const out = [];
    for (const c of cand) { if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) > 7)) out.push(c); if (out.length >= 12) break; }
    game.botAutoPosts = out;
    return out;
  }

  // 'hunt': chase whoever we know about (flanking with the pack), search the
  // last known spot, roam when there's nothing to go on.
  hunt(g = {}) {
    const t = g.target ?? this.nearestEnemy(g.range ?? 200);
    if (t) return this.fight(t, { noRetreat: true, ...g });
    return this.wander({ radius: g.radius ?? 30, center: g.center });
  }

  // ------------------------------------------------------------ building

  canBridge() {
    return this.game.rules.build && this.a.inv && this.a.inv.findIndex((s, it) => it?.kind === 'block' && BLOCKS[it.block].solid) >= 0;
  }

  // Sneak forward and put a block under the edge, like a player bridging.
  bridge(yaw) {
    const a = this.a, p = a.body.pos;
    this.equipBest('block');
    a.input.sneak = true;
    a.input.forward = 0.6;
    const fx = Math.floor(p.x - Math.sin(yaw) * 0.85), fz = Math.floor(p.z - Math.cos(yaw) * 0.85);
    const fy = Math.floor(p.y + 0.01) - 1;
    const w = this.game.world;
    if (!w.solidAt(fx, fy, fz)) {
      a.pitch += (1.2 - a.pitch) * 0.5;
      if (this.bridging-- <= 0) {
        const held = getItem(a.inv.heldId());
        if (held?.kind === 'block' && this.game.placeBlock(a, fx, fy, fz, held.block)) this.bridging = 3;
      }
    }
  }

  // Not moving while trying to: jump, slide along the wall, re-plan, back
  // off, break through (build modes), and finally snap to the nearest open
  // cell centre.
  checkStuck() {
    const a = this.a, b = a.body, p = b.pos;
    const trying = a.input.forward !== 0 || a.input.strafe !== 0;
    this.wantsMove = trying;
    if (this.stuck >= 2 && b.onGround && trying) a.input.jump = true;
    if ((this.game.tickN + this.slot) % 10 === 0) {
      // Hopping in place against a wall is not progress: height only counts
      // when it really changed (climbing, dropping).
      const dyAbs = Math.abs(p.y - this.lastPos.y);
      const moved = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) + (dyAbs > 0.6 ? dyAbs : 0);
      if (trying && moved < 0.3) this.stuck++;
      else {
        this.stuck = Math.max(0, this.stuck - (moved > 1 ? 2 : 1));
        if (b.onGround && moved > 0.3) this.lastGood = { x: p.x, y: p.y, z: p.z };
      }
      this.lastPos = { ...p };
      if (!trying) return;
      if (b.onLadder && moved > 0.3) return;      // climbing: fine
      if (this.stuck === 1 && b.collidedH) { this.unstick = 6; this.unstickDir = Math.random() < 0.5 ? -1 : 1; this.unstickBack = false; }
      if (this.stuck === 3) { this.path = null; this.repath = true; this.wanderTo = null; this.fleeTo = null; this.peekTo = null; this.cover = null; this.flank = null; }
      if ((this.stuck === 4 || this.stuck === 7) && !b.onLadder) { this.unstick = 12; this.unstickDir = -this.unstickDir || 1; this.unstickBack = true; }
      if (this.stuck >= 5 && this.game.rules.build && this.stuck % 2 === 1) {
        // Break the block in front of the face.
        const fx = Math.floor(p.x - Math.sin(a.yaw) * 0.8), fz = Math.floor(p.z - Math.cos(a.yaw) * 0.8);
        for (const y of [Math.floor(p.y + 1), Math.floor(p.y)]) {
          const bl = BLOCKS[this.game.world.get(fx, y, fz)];
          if (bl.solid && Number.isFinite(bl.hardness) && bl.hardness < 5 && !this.game.world.protectedAt?.(fx, y, fz)) { this.game.breakBlock(a, fx, y, fz, true); break; }
        }
      }
      if (this.stuck >= 10) {
        // Last resort (5 s without progress): hop to the nearest open cell
        // centre we could walk straight to (never through a fence or pane).
        const n = nearestNode(this.game.world, p.x, p.y, p.z, this.dims(), 1, true);
        if (n && Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z) + Math.abs(n.s - p.y) < 1.8) {
          const fly = b.flying;
          b.teleport(n.x + 0.5, n.s, n.z + 0.5);
          b.flying = fly;
          this.game.botStats = this.game.botStats ?? { ejects: 0, snaps: 0 };
          this.game.botStats.snaps++;
        }
        this.stuck = 2;
        this.path = null;
        this.repath = true;
      }
    }
  }
}
