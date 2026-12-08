// Helpers: big games share the host's work with a few players' computers.
// Only Raid uses this (modes/openraid.js installs it).
//
// One browser hosting a big open world has two jobs that grow with the
// number of players: uploading a snapshot of everyone to every player (about
// 8 KB, ten times a second, per player) and thinking for every bot. Past
// ~25-30 players a single home connection and laptop can't keep up.
//
//  - Off by default. With up to `threshold` players (20) nothing changes.
//  - It switches on when there are more players than that, or when the host
//    is falling behind (a tick takes too long, or snapshots queue up on the
//    links). The host then picks a few helpers among the players: a quick
//    connection (round trip measured by the browser) and a machine with time
//    to spare (each player reports its own frame time and work time).
//  - Relays: the host sends each helper one copy of the snapshot and of every
//    broadcast; the helper passes them straight on to its group of players
//    over its own links (no waiting, no buffering). Players still send their
//    moves and actions to the host directly, so the host stays in charge.
//    Broadcasts carry a sequence number, so a player who switches path (its
//    helper left, lagged, or the groups were rebalanced) asks the host for
//    anything it missed and never applies anything twice.
//  - Bots: the host hands groups of bots to helpers. A helper runs their
//    brains and bodies and sends their positions to the host every tick,
//    and what they do (hit, shoot, eat, build, loot) as requests. The host
//    still decides everything that is a rule: damage, deaths, loot,
//    inventories. It checks every move (no teleporting, no walking into
//    walls) and takes the bots back the moment a helper leaves or goes quiet.
//    Bots near a player stay on the host, or go to that player's own machine
//    when it is a helper with a quick connection.
//  - It switches off again once there are `threshold` players or fewer and
//    the host keeps up; helpers hand everything back.
//
// For testing, localStorage 'bp-helpers' can hold options, e.g.
//   {"threshold":2,"helpers":2,"relaxed":true}
// (relaxed: any player can be a helper, whatever its ping and frame time).
import { Bot } from './bot.js';
import { Link } from '../net/transport.js';
import { getItem } from '../engine/game/items.js';
import { BLOCKS } from '../engine/world/blocks.js';

const DEFAULTS = {
  threshold: 20,      // players (host included) before helpers are needed
  helpers: 0,         // fixed number of helpers (0 = one per ~7 players, at most maxHelpers)
  groupSize: 6,       // players relayed by one helper
  maxHelpers: 6,      // (6 x 6 relayed + 6 helpers + the host: room for Raid's 40)
  hostShare: 0.3,     // share of the awake bots the host keeps (the ones nearest players)
  maxPing: 150,       // ms round trip to the host, for a helper
  maxFrame: 34,       // ms per frame (about 30 fps or better), for a helper
  lagTick: 38,        // ms: a host tick this slow (of 50) means it is falling behind
  botBudget: 12,      // ms per tick a helper may spend on bots before it gets fewer
  relaxed: false,
  log: false,
};

const RING = 900;            // broadcasts kept for players who missed some (~30 s)
const STALE_RELAY_MS = 2000; // a relay this quiet (while the host is not) has failed
const BOT_QUIET = 14;        // ticks without word from a helper about its bots: take them back
const NEAR = 48;             // blocks: a bot this close to a player counts as "near"

function readDebug() {
  try { return JSON.parse(localStorage.getItem('bp-helpers') || '{}') || {}; } catch { return {}; }
}

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const stackKey = (s) => (s ? JSON.stringify(s) : '');

// The same items, only moved around (slots and armour together)?
function samePieces(a, b) {
  if (a.length !== b.length) return false;
  const count = new Map();
  for (const s of a) { const k = stackKey(s); count.set(k, (count.get(k) ?? 0) + 1); }
  for (const s of b) { const k = stackKey(s); const n = count.get(k); if (!n) return false; count.set(k, n - 1); }
  return true;
}

export function installHelpers(g, hooks = {}) {
  if (g.hx) return g.hx;
  const hx = (g.hx = new Helpers(g, hooks));
  g.tickHooks.push(() => hx.tick());
  g.frameHooks.push((dt) => hx.frame(dt));
  // Time every simulation step (how far behind the host is falling).
  const step = g.step;
  g.step = function (...args) {
    const t0 = performance.now();
    const r = step.apply(this, args);
    hx.noteTick(performance.now() - t0);
    return r;
  };
  // A host moving a helper's bot (respawn, border, wake-up) tells the helper.
  const teleport = g.teleport;
  g.teleport = function (a, ...rest) {
    const r = teleport.call(this, a, ...rest);
    if (a?.hxBy && this.role === 'host') hx.correct(a);
    return r;
  };
  for (const name of ['knock', 'shove']) {
    const fn = g[name];
    g[name] = function (t, ...rest) {
      const r = fn.call(this, t, ...rest);
      if (t?.hxBy && this.role === 'host') hx.pushed(t);
      return r;
    };
  }
  // Block changes go through the relays too (one message for everyone).
  g.relayBlocks = (rows) => hx.relayBlocks(rows);
  return hx;
}

class Helpers {
  constructor(g, hooks) {
    this.g = g;
    this.hooks = hooks;
    this.cfg = { ...DEFAULTS, ...(hooks.config ?? {}), ...readDebug() };
    this.role = null;
    this.tickMs = 0;           // average step time (ms)
    this.tickMax = 0;
    this.frameMs = 16;         // average frame time (ms)
    this.botMs = 0;            // average time spent on helper bots per tick (ms)
    this.resetHost();
    this.resetClient();
  }

  log(...a) { if (this.cfg.log) console.log('[helpers]', ...a); }

  noteTick(ms) {
    this.tickMs += (ms - this.tickMs) * 0.05;
    this.tickMax = Math.max(this.tickMax * 0.995, ms);
  }
  frame(dt) { if (dt > 0 && dt < 1) this.frameMs += (dt * 1000 - this.frameMs) * 0.05; }

  tick() {
    const g = this.g;
    if (g.role !== this.role) {
      // Became the host (migration) or lost it: start over in the new role.
      if (this.role === 'host') this.stopHost(true);
      if (this.role === 'client') this.resetClient();
      this.role = g.role;
      if (g.role === 'host') { this.resetHost(); this.cooldownUntil = g.tickN + 100; }
    }
    if (g.role === 'host') this.hostTick();
    else if (g.role === 'client') this.clientTick();
  }

  // ================================================================ host

  resetHost() {
    this.on = false;
    this.why = '';
    this.sess = Math.floor(Math.random() * 2 ** 30);
    this.seq = 0;
    this.ring = [];
    this.helpers = new Map();    // peer -> { members: Set, bots: Set, lastHxm, botLagUntil, quotaK }
    this.memberOf = new Map();   // peer -> helper peer (confirmed: the host no longer sends it the stream)
    this.pending = new Map();    // peer -> helper peer (told to connect, not confirmed yet)
    this.failed = new Map();     // `${peer}>${helper}` -> tick until which not to try again
    this.reports = new Map();    // peer -> { ft, tk, n, at }
    this.lagFor = 0;
    this.calmFor = 0;
    this.wrapUntil = 0;
    this.cooldownUntil = 0;
    this.patched = null;
    this.sent = { direct: 0, relay: 0 };   // rough bytes the host put on the wire for the stream
  }

  hostTick() {
    const g = this.g;
    if (!g.net || g.state !== 'playing') return;
    if (g.tickN % 20 === 0) this.evaluate();
    if (!this.on) {
      if (this.patched && g.tickN >= this.wrapUntil) this.unpatch();
      return;
    }
    if (g.tickN % 40 === 0) this.rebalance();
    // Bots on helpers: liveness, inventories, status, landings.
    const statusDue = g.tickN % 10 === 0;
    for (const [hid, h] of this.helpers) {
      const link = g.net.links.get(hid);
      if (!link) { this.dropHelper(hid); continue; }
      if (h.bots.size && g.tickN - h.lastHxm > BOT_QUIET) {
        this.log('helper quiet, taking its bots back', hid.slice(0, 6));
        h.botLagUntil = g.tickN + 30 * 20;
        this.takeBack(hid, [...h.bots], false);
        continue;
      }
      const rows = [];
      for (const id of [...h.bots]) {
        const a = g.actors.get(id);
        if (!a || a.hxBy !== hid) { h.bots.delete(id); continue; }
        if (a.body.landedFrom > 0) a.body.landedFrom = 0;   // (a landing counts once, in lifeTick)
        // One bot silent for a while (lost on the helper): back to the host.
        if (g.tickN - a.hxAt > BOT_QUIET * 2) { this.takeBack(hid, [id], true); continue; }
        if (a.inv && a.inv.version !== a.hxInvV) { a.hxInvV = a.inv.version; link.send({ t: 'hxv', id, s: a.inv.slots, a: a.inv.armor, n: a.inv.selected }); }
        if (statusDue) rows.push(this.statusRow(a));
      }
      if (statusDue && rows.length) link.send({ t: 'hxs', b: rows, d: this.hooks.share?.(g) ?? null });
    }
  }

  statusRow(a) {
    return [a.id, a.food, a.eating, a.lastHurtBy?.id ?? 0, Math.min(9999, this.g.tickN - (a.lastHurtAt ?? -1e9)), a.reload, a.gunCd, a.ammo, a.reserve ?? null, a.maxHp, a.speedMul];
  }

  // Players over the limit, or the host falling behind: switch on.
  evaluate() {
    const g = this.g, cfg = this.cfg;
    const humans = g.humanCount();
    const clients = this.clientIds();
    let backed = 0;
    for (const l of g.net.links.values()) if ((l.fast?.bufferedAmount ?? 0) > 32 * 1024 || (l.conn?.dataChannel?.bufferedAmount ?? 0) > 128 * 1024) backed++;
    const backlog = g.net.links.size ? backed / g.net.links.size : 0;
    const lagging = this.tickMs > cfg.lagTick || backlog > 0.25;
    this.lagFor = lagging ? this.lagFor + 20 : 0;
    if (!this.on) {
      const crowd = humans > cfg.threshold;
      if (clients.length >= 2 && g.tickN >= this.cooldownUntil && (crowd || this.lagFor >= 60)) this.enable(crowd ? 'players' : 'load');
      return;
    }
    // Back to a size one host carries, and keeping up: hand everything back.
    const calm = humans <= cfg.threshold && this.tickMs < cfg.lagTick * 0.6 && backlog < 0.1;
    this.calmFor = calm ? this.calmFor + 20 : 0;
    if (clients.length < 2 || this.calmFor >= (this.why === 'load' ? 400 : 200)) this.disable();
  }

  clientIds() {
    const g = this.g, out = [];
    for (const id of g.net.links.keys()) { const a = g.actors.get(`p-${id}`); if (a?.human) out.push(id); }
    return out;
  }

  enable(why) {
    const g = this.g;
    this.on = true;
    this.why = why;
    this.calmFor = 0;
    this.sess = Math.floor(Math.random() * 2 ** 30);
    this.seq = 0;
    this.ring = [];
    this.patch();
    this.log('on:', why, 'players', g.humanCount(), 'tick ms', this.tickMs.toFixed(1));
    this.onAt = g.tickN;
    this.rebalance();
  }

  disable() {
    const g = this.g;
    this.log('off: players', g.humanCount(), 'tick ms', this.tickMs.toFixed(1));
    this.stopHost(false);
    this.on = false;
    // Keep numbering broadcasts a little longer, so a player still getting
    // the last relayed ones never applies one twice.
    this.wrapUntil = g.tickN + 60;
    // Load came back once: wait before it may switch on for load again.
    this.cooldownUntil = g.tickN + (this.why === 'load' ? 600 : 0);
  }

  // Everything back to the host: bots, players' streams, helpers released.
  stopHost(gone) {
    const g = this.g;
    for (const [hid, h] of this.helpers) {
      this.takeBack(hid, [...h.bots], !gone);
      if (!gone) g.net?.send(hid, { t: 'hxg', group: null });
    }
    if (!gone) for (const id of new Set([...this.memberOf.keys(), ...this.pending.keys()])) g.net?.send(id, { t: 'hxj', via: null });
    this.helpers.clear();
    this.memberOf.clear();
    this.pending.clear();
    if (gone) this.unpatch();
  }

  patch() {
    const net = this.g.net;
    if (this.patched === net) return;
    this.unpatch();
    net.broadcast = (msg, except) => this.broadcast(msg, except);
    net.broadcastFast = (msg) => this.broadcastFast(msg);
    this.patched = net;
  }
  unpatch() {
    if (!this.patched) return;
    delete this.patched.broadcast;
    delete this.patched.broadcastFast;
    this.patched = null;
  }

  // Is this player's stream going through a helper right now?
  relayed(id) {
    const hid = this.memberOf.get(id);
    return !!hid && this.on && this.helpers.has(hid) && this.g.net.links.has(hid);
  }

  broadcast(msg, except = null) {
    const w = { t: 'hxb', e: this.sess, s: ++this.seq, m: msg };
    if (except) w.x = except;
    this.ring.push(w);
    if (this.ring.length > RING) this.ring.shift();
    const size = this.cfg.log ? JSON.stringify(w).length : 0;
    for (const [id, l] of this.g.net.links) {
      if (id === except || this.relayed(id)) continue;
      l.send(w);
      this.sent.direct += size;
    }
  }

  broadcastFast(msg) {
    const size = this.cfg.log ? JSON.stringify(msg).length : 0;
    for (const [id, l] of this.g.net.links) {
      if (this.relayed(id)) continue;
      l.sendFast(msg);
      this.sent.direct += size;
    }
  }

  relayBlocks(rows) {
    if (this.g.role !== 'host' || !this.patched) return false;
    this.broadcast({ t: 'blks', b: rows.flat() });
    return true;
  }

  // Send a player what it missed (after `last`, or the given numbers).
  resend(id, last, list = null) {
    const link = this.g.net.links.get(id);
    if (!link) return;
    const want = list ? new Set(list) : null;
    for (const w of this.ring) if (want ? want.has(w.s) : w.s > last) link.send(w);
  }

  // Who helps, who is relayed by whom, which bots run where.
  rebalance() {
    const g = this.g, cfg = this.cfg, links = g.net.links;
    const clients = this.clientIds();
    const pingOf = (id) => links.get(id)?.ping ?? 60;
    const fit = (id) => {
      if (cfg.relaxed) return true;
      const r = this.reports.get(id);
      return !!r && g.tickN - r.at < 200 && pingOf(id) <= cfg.maxPing && r.ft <= cfg.maxFrame && !links.get(id)?.relay;
    };
    const need = Math.min(clients.length, cfg.helpers || Math.max(1, Math.min(cfg.maxHelpers, Math.round(clients.length / (cfg.groupSize + 1)))));
    // Keep the helpers we have while they're still fit; add the best others.
    const score = (id) => pingOf(id) + (this.reports.get(id)?.ft ?? 30) * 2 + (this.reports.get(id)?.tk ?? 0) * 3;
    for (const hid of [...this.helpers.keys()]) if (!links.has(hid) || !fit(hid)) this.dropHelper(hid, true);
    const others = clients.filter((id) => !this.helpers.has(id) && fit(id)).sort((a, b) => score(a) - score(b));
    while (this.helpers.size < need && others.length) {
      const id = others.shift();
      this.helpers.set(id, { members: new Set(), bots: new Set(), lastHxm: g.tickN, botLagUntil: 0, quotaK: 1, sentGroup: null });   // (null: always tell a new helper, even with no group yet)
      this.memberOf.delete(id); this.pending.delete(id);
      this.log('helper picked', id.slice(0, 6), 'ping', pingOf(id));
    }
    while (this.helpers.size > need) {
      const worst = [...this.helpers.keys()].sort((a, b) => score(b) - score(a))[0];
      this.dropHelper(worst, true);
    }
    this.assignMembers(clients, pingOf);
    this.assignBots(pingOf);
  }

  assignMembers(clients, pingOf) {
    const g = this.g, cfg = this.cfg;
    const hs = [...this.helpers.keys()];
    for (const h of this.helpers.values()) h.members.clear();
    const at = (id) => this.memberOf.get(id) ?? this.pending.get(id);
    const tried = (id, hid) => (this.failed.get(`${id}>${hid}`) ?? 0) > g.tickN;
    for (const id of clients) if (!this.helpers.has(id) && hs.includes(at(id)) && !tried(id, at(id))) this.helpers.get(at(id)).members.add(id);
    for (const id of clients) {
      if (this.helpers.has(id)) continue;
      let hid = at(id);
      const cur = this.helpers.get(hid);
      if (cur && cur.members.has(id) && cur.members.size <= cfg.groupSize) continue;
      cur?.members.delete(id);
      const pick = hs.filter((h) => !tried(id, h) && this.helpers.get(h).members.size < cfg.groupSize)
        .sort((a, b) => this.helpers.get(a).members.size - this.helpers.get(b).members.size || pingOf(a) - pingOf(b))[0];
      if (pick) this.helpers.get(pick).members.add(id);
    }
    // Tell helpers their groups first, then the players where to connect.
    for (const [hid, h] of this.helpers) {
      const list = [...h.members].sort();
      const sig = list.join(',');
      if (sig !== h.sentGroup) { h.sentGroup = sig; g.net.send(hid, { t: 'hxg', group: list }); }
    }
    for (const id of clients) {
      if (this.helpers.has(id)) continue;
      const want = [...this.helpers].find(([, h]) => h.members.has(id))?.[0] ?? null;
      if (want === at(id)) continue;
      if (this.memberOf.has(id)) { this.memberOf.delete(id); this.resend(id, this.seq - 60); }   // direct again until the new relay is confirmed
      if (want) this.pending.set(id, want); else this.pending.delete(id);
      g.net.send(id, { t: 'hxj', via: want });
    }
  }

  // Bots: the ones nearest players stay here (or go to that player's machine
  // when it helps and has a quick connection); the rest are spread over the
  // helpers, each preferring the helper whose player is closest.
  assignBots(pingOf) {
    const g = this.g, cfg = this.cfg;
    const ok = [...this.helpers].filter(([hid, h]) => g.net.links.has(hid) && h.botLagUntil <= g.tickN);
    const humans = [...g.actors.values()].filter((a) => a.human && a.alive && !a.spectator);
    const bots = [];
    for (const a of g.actors.values()) {
      if (a.kind !== 'bot' || !a.brain) continue;
      const busy = a.data.asleep || a.data.unplaced || g.veh?.seatOf?.(a) || !a.alive;
      if (busy) { if (a.hxBy && (a.data.asleep || g.veh?.seatOf?.(a))) this.takeBack(a.hxBy, [a.id], true); continue; }
      let best = null, bd = Infinity;
      for (const h of humans) { const d = Math.hypot(h.body.pos.x - a.body.pos.x, h.body.pos.z - a.body.pos.z); if (d < bd) { bd = d; best = h; } }
      bots.push({ a, d: bd, near: best });
    }
    if (!ok.length) { for (const { a } of bots) if (a.hxBy) this.takeBack(a.hxBy, [a.id], true); return; }
    bots.sort((x, y) => x.d - y.d);
    const hostCap = Math.round(bots.length * cfg.hostShare);
    const rest = bots.length - hostCap;
    const share = ok.reduce((s, [, h]) => s + h.quotaK, 0) || 1;
    const quota = new Map(ok.map(([hid, h]) => [hid, Math.ceil(rest * h.quotaK / share) + 1]));
    const load = new Map(ok.map(([hid]) => [hid, 0]));
    const plan = new Map();
    let onHost = 0;
    const helperOfHuman = (h) => (h && h !== g.me && h.peer && quota.has(h.peer) ? h.peer : null);
    for (const { a, d, near } of bots) {
      let to = null;
      if (d < NEAR) {
        // Near a player: that player's own machine if it helps and is quick, else the host.
        const own = helperOfHuman(near);
        if (own && pingOf(own) <= 80 && load.get(own) < quota.get(own)) to = own;
        else if (onHost < hostCap || near === g.me) to = 'host';
      } else if (onHost < hostCap && !a.hxBy) to = 'host';
      if (!to) {
        // Keep where it is if that's still fine (no needless handovers).
        if (a.hxBy && load.has(a.hxBy) && load.get(a.hxBy) < quota.get(a.hxBy)) to = a.hxBy;
        else {
          const own = helperOfHuman(near);
          if (own && load.get(own) < quota.get(own)) to = own;
          else to = [...load].filter(([hid]) => load.get(hid) < quota.get(hid)).sort((x, y) => x[1] / quota.get(x[0]) - y[1] / quota.get(y[0]))[0]?.[0] ?? 'host';
        }
      }
      if (to === 'host') onHost++; else load.set(to, load.get(to) + 1);
      plan.set(a, to);
    }
    // Hand over the differences.
    const adds = new Map(), drops = new Map();
    for (const [a, to] of plan) {
      const from = a.hxBy ?? 'host';
      if (from === to) continue;
      if (from !== 'host') { (drops.get(from) ?? drops.set(from, []).get(from)).push(a.id); this.release(a); }
      if (to !== 'host') (adds.get(to) ?? adds.set(to, []).get(to)).push(a);
    }
    for (const [hid, ids] of drops) if (!adds.has(hid)) g.net.send(hid, { t: 'hxa', add: [], drop: ids });
    for (const [hid, list] of adds) {
      const h = this.helpers.get(hid);
      const add = list.map((a) => this.handOver(a, hid, h));
      g.net.send(hid, { t: 'hxa', add, drop: drops.get(hid) ?? [] });
    }
  }

  handOver(a, hid, h) {
    const g = this.g, b = a.body;
    a.hxBy = hid;
    a.hxE = (a.hxE ?? 0) + 1;
    a.hxAt = g.tickN;
    a.hxInvV = a.inv?.version;
    h.bots.add(a.id);
    return {
      id: a.id, e: a.hxE, p: [r3(b.pos.x), r3(b.pos.y), r3(b.pos.z)], v: [r3(b.vel.x), r3(b.vel.y), r3(b.vel.z)], r: [r2(a.yaw), r2(a.pitch)],
      sk: a.brain?.diffName ?? g.difficulty, inv: a.inv ? { s: a.inv.slots, a: a.inv.armor, n: a.inv.selected } : null, st: this.statusRow(a),
      fly: !!b.flying,
    };
  }

  // The host thinks for this bot again (from where the helper last had it).
  release(a) {
    if (!a.hxBy) return;
    this.helpers.get(a.hxBy)?.bots.delete(a.id);
    a.hxBy = null;
    a.hxE = (a.hxE ?? 0) + 1;
    if (a.brain) { a.brain.path = null; a.brain.lastPos = { ...a.body.pos }; }
  }

  takeBack(hid, ids, tell) {
    const g = this.g;
    const done = [];
    for (const id of ids) { const a = g.actors.get(id); if (a?.hxBy === hid) { this.release(a); done.push(id); } else this.helpers.get(hid)?.bots.delete(id); }
    if (tell && done.length && g.net?.links.has(hid)) g.net.send(hid, { t: 'hxa', add: [], drop: done });
  }

  // A helper is gone or no longer wanted: its players get the stream from
  // the host again (with whatever they may have missed), its bots come home.
  dropHelper(hid, tell = false) {
    const g = this.g, h = this.helpers.get(hid);
    if (!h) return;
    this.helpers.delete(hid);
    this.takeBack(hid, [...h.bots], tell);
    if (tell) g.net.send(hid, { t: 'hxg', group: null });
    for (const [id, via] of [...this.memberOf, ...this.pending]) {
      if (via !== hid) continue;
      const was = this.memberOf.has(id);
      this.memberOf.delete(id); this.pending.delete(id);
      if (was) this.resend(id, this.seq - 60);
      if (g.net.links.has(id)) g.net.send(id, { t: 'hxj', via: null });
    }
    this.log('helper dropped', hid.slice(0, 6));
  }

  // The host moved one of a helper's bots: the helper takes the new spot.
  correct(a) {
    const b = a.body;
    a.hxE = (a.hxE ?? 0) + 1;
    a.hxAt = this.g.tickN;
    this.g.net?.send(a.hxBy, { t: 'hxt', id: a.id, e: a.hxE, p: [r3(b.pos.x), r3(b.pos.y), r3(b.pos.z)], v: [r3(b.vel.x), r3(b.vel.y), r3(b.vel.z)], r: [r2(a.yaw), r2(a.pitch)] });
  }
  pushed(a) {
    const v = a.body.vel;
    this.g.net?.send(a.hxBy, { t: 'hxn', id: a.id, v: [r3(v.x), r3(v.y), r3(v.z)], k: a.body.kbT ?? 0 });
  }

  // A player left: if it was helping, everything it carried comes back.
  leave(a) {
    if (this.g.role !== 'host' || !a?.peer) return;
    if (this.helpers.has(a.peer)) this.dropHelper(a.peer);
    this.memberOf.delete(a.peer); this.pending.delete(a.peer); this.reports.delete(a.peer);
  }

  // Messages from players (host side). True when handled.
  hostMsg(link, a, m) {
    const g = this.g;
    switch (m.t) {
      case 'hxr': this.reports.set(link.id, { ft: +m.ft || 99, tk: +m.tk || 0, n: m.n | 0, at: g.tickN });
        { const h = this.helpers.get(link.id); if (h) h.quotaK = (+m.tk || 0) > this.cfg.botBudget ? Math.max(0.25, h.quotaK * 0.7) : Math.min(1, h.quotaK + 0.1); }
        return true;
      case 'hxk': {   // a player connected to its helper (or couldn't)
        if (m.ok && this.pending.get(link.id) === m.via) { this.pending.delete(link.id); this.memberOf.set(link.id, m.via); }
        else if (!m.ok) {
          const was = this.memberOf.get(link.id) ?? this.pending.get(link.id);
          if (was && was === m.via) { this.memberOf.delete(link.id); this.pending.delete(link.id); this.helpers.get(was)?.members.delete(link.id); this.failed.set(`${link.id}>${was}`, g.tickN + 600); }
          this.resend(link.id, Number.isFinite(m.last) ? m.last : this.seq - 60);
        }
        return true;
      }
      case 'hxq': if (Array.isArray(m.s)) this.resend(link.id, 0, m.s.slice(0, 400)); return true;
      case 'hxm': this.botStates(link, m.b); return true;
      case 'hxi': if (Array.isArray(m.l)) for (const it of m.l.slice(0, 400)) this.intent(link, it); return true;
      case 'hxv': this.botInventory(link, m); return true;
      default: return false;
    }
  }

  mine(link, id) {
    const a = this.g.actors.get(id);
    return a && a.hxBy === link.id ? a : null;
  }

  // Positions from a helper: checked, then taken as the bot's.
  botStates(link, rows) {
    const g = this.g, h = this.helpers.get(link.id);
    if (!h || !Array.isArray(rows)) return;
    h.lastHxm = g.tickN;
    for (const r of rows) {
      const a = this.mine(link, r?.[0]);
      if (!a || r[1] !== a.hxE) continue;
      const [, , x, y, z, vx, vy, vz, yaw, pitch, f, sel] = r;
      if (![x, y, z, vx, vy, vz, yaw, pitch].every(Number.isFinite)) continue;
      const b = a.body, dt = Math.max(1, g.tickN - a.hxAt);
      const dh = Math.hypot(x - b.pos.x, z - b.pos.z), dy = y - b.pos.y;
      const wall = (yy) => BLOCKS[g.world.get(Math.floor(x), Math.floor(yy), Math.floor(z))]?.solid && BLOCKS[g.world.get(Math.floor(x), Math.floor(yy), Math.floor(z))]?.height >= 1;
      if (dh > 1.2 * dt + 1.5 || dy > 1.2 * dt + 1.5 || dy < -(4 * dt + 2) || (wall(y + 0.6) && wall(y + 1.5))) {
        a.hxBad = (a.hxBad ?? 0) + 1;
        if (g.tickN - (a.hxFixAt ?? -99) > 10) { a.hxFixAt = g.tickN; this.correct(a); }
        continue;
      }
      b.prev.x = b.pos.x; b.prev.y = b.pos.y; b.prev.z = b.pos.z;
      b.pos.x = x; b.pos.y = y; b.pos.z = z;
      b.vel.x = vx; b.vel.y = vy; b.vel.z = vz;
      a.yaw = yaw; a.pitch = pitch;
      b.sneaking = !!(f & 1); b.sprinting = !!(f & 2); b.flying = !!(f & 4); b.onGround = !!(f & 8);
      if (f & 16) a.swing = 1;
      b.inWater = !!(f & 32);
      if (a.inv && Number.isInteger(sel) && sel >= 0 && sel < 9) a.inv.selected = sel;
      a.hxAt = g.tickN;
    }
  }

  // What a helper's bot wants to do; the host does it (or not) by the rules.
  intent(link, it) {
    const g = this.g;
    if (!Array.isArray(it)) return;
    const a = this.mine(link, it[1]);
    if (!a || !a.alive) return;
    const p = a.body.pos;
    const reach = (x, y, z, r) => Math.hypot(x + 0.5 - p.x, y + 0.5 - (p.y + 1.2), z + 0.5 - p.z) < r;
    switch (it[0]) {
      case 'hit': { const t = g.actors.get(it[2]); if (t) g.attack(a, t, { remote: true }); break; }
      case 'use': {
        if (Number.isFinite(it[2])) a.yaw = it[2];
        if (Number.isFinite(it[3])) a.pitch = it[3];
        if (a.inv && Number.isInteger(it[4]) && it[4] >= 0 && it[4] < 9) a.inv.selected = it[4];
        g.useItem(a, true);
        break;
      }
      case 'eat': if (a.inv && Number.isInteger(it[2]) && it[2] >= 0 && it[2] < 9) a.inv.selected = it[2]; if (['food', 'potion'].includes(getItem(a.inv?.heldId())?.kind)) g.useItem(a, true); break;
      case 'rl': { const gun = getItem(a.inv?.heldId()); if (gun?.kind === 'gun') g.startReload(a, gun); break; }
      case 'place': if (reach(it[2], it[3], it[4], 6)) g.placeBlock(a, it[2] | 0, it[3] | 0, it[4] | 0, it[5] | 0); break;
      case 'brk': if (reach(it[2], it[3], it[4], 6)) g.breakBlock(a, it[2] | 0, it[3] | 0, it[4] | 0, true); break;
      case 'chat': if (g.tickN - (a.hxChatAt ?? -999) > 60) { a.hxChatAt = g.tickN; g.chat(a, String(it[2] ?? '').slice(0, 60)); } break;
      case 'fx': { const fx = it[2]; if (fx && ((fx.k === 'emote' && fx.id === a.id) || (fx.k === 'sound' && typeof fx.name === 'string'))) g.fxAll(fx); break; }
      case 'loot': this.hooks.loot?.(g, a, String(it[2] ?? '')); break;
      case 'land': if (Number.isFinite(it[2]) && it[2] > 0 && it[2] < 400) a.body.landedFrom = it[2]; break;
      default: break;
    }
  }

  // A helper's bot moved things around in its bag: fine if it's the same
  // items. Anything else is answered with the host's own copy.
  botInventory(link, m) {
    const a = this.mine(link, m.id);
    if (!a?.inv || !Array.isArray(m.s) || !Array.isArray(m.a)) return;
    const inv = a.inv;
    if (m.s.length === inv.slots.length && m.a.length === inv.armor.length && samePieces([...inv.slots, ...inv.armor], [...m.s, ...m.a])) {
      // Armour slots only take armour of the right kind.
      const okArmor = m.a.every((s, i) => !s || getItem(s.id)?.slot === i);
      if (okArmor) {
        inv.slots = m.s; inv.armor = m.a;
        if (Number.isInteger(m.n) && m.n >= 0 && m.n < 9) inv.selected = m.n;
        inv.touch();
        a.hxInvV = inv.version;
        return;
      }
    }
    a.hxInvV = -1;   // (sends the host's copy on the next tick)
  }

  // ================================================================ client

  resetClient() {
    for (const id of this.local ?? []) { const a = this.g.actors.get(id); if (a) this.stopBot(a); }
    for (const l of this.relays?.values() ?? []) { try { l.close(); } catch { /* gone */ } }
    try { this.relayLink?.close(); } catch { /* gone */ }
    this.local = new Set();      // bots this machine runs for the host
    this.group = null;           // helper: peers it relays to (null = not a helper)
    this.relays = new Map();     // helper: peer -> Link
    this.via = null;             // player: the helper relaying to it
    this.relayLink = null;
    this.relayAt = 0;
    this.hostLink = null;
    this.seen = new Set();
    this.seenSess = null;
    this.maxS = -1;
    this.intents = [];
    this.shared = null;
    this.gapTimer = null;
    this.proxy = null;
    this.botMs = 0;
  }

  // A new link to the host (the host changed): start clean on it. Checked on
  // every message too, so the new host's first orders aren't wiped later.
  syncLink() {
    const link = this.g.net?.link;
    if (!link || link === this.hostLink) return link;
    if (this.hostLink) this.resetClient();
    this.hostLink = link;
    // Pass the stream on before handling it here (the least delay).
    link.handlers.unshift((m) => { if (this.hostLink === link && this.group) this.forward(m); });
    return link;
  }

  clientTick() {
    const g = this.g;
    const link = this.syncLink();
    if (!link || g.migrating) return;
    if (g.tickN % 40 === 0) g.net.send({ t: 'hxr', ft: Math.round(this.frameMs * 10) / 10, tk: Math.round(this.botMs * 10) / 10, n: this.local.size });
    // A relay that stopped passing things on (while the host still talks).
    if (this.relayLink && this.relayAt && performance.now() - this.relayAt > STALE_RELAY_MS && performance.now() - (g.hostHeardAt ?? 0) < 1000) {
      this.log('relay went quiet');
      this.relayFailed(this.via);
    }
    if (this.local.size) this.runBots();
  }

  forward(m) {
    if (m.t === 'snap') { for (const [id, l] of this.relays) if (this.group.has(id)) l.sendFast(m); }
    else if (m.t === 'hxb') { for (const [id, l] of this.relays) if (this.group.has(id)) l.send(m); }
  }

  // Messages from the host (and relayed ones). True when handled.
  clientMsg(m) {
    const g = this.g;
    if (!m.t?.startsWith('hx')) return false;
    if (g.role === 'client') this.syncLink();
    switch (m.t) {
      case 'hxb': this.numbered(m); return true;
      case 'hxg': this.setGroup(m.group); return true;
      case 'hxj': this.setVia(m.via ?? null); return true;
      case 'hxa': this.botsAssigned(m); return true;
      case 'hxt': { const a = g.actors.get(m.id); if (a?.hxLocal) { a.body.teleport(m.p[0], m.p[1], m.p[2]); a.body.vel.x = m.v[0]; a.body.vel.y = m.v[1]; a.body.vel.z = m.v[2]; a.yaw = m.r[0]; a.pitch = m.r[1]; a.hxE = m.e; if (a.hxBrain) a.hxBrain.path = null; } return true; }
      case 'hxn': { const a = g.actors.get(m.id); if (a?.hxLocal) { const v = a.body.vel; v.x = m.v[0]; v.y = m.v[1]; v.z = m.v[2]; a.body.kbT = m.k; a.body.onGround = false; } return true; }
      case 'hxv': { const a = g.actors.get(m.id); if (a?.hxLocal && a.inv) { a.inv.slots = m.s; a.inv.armor = m.a; if (Number.isInteger(m.n)) a.inv.selected = m.n; a.inv.touch(); a.hxInvV = a.inv.version; } return true; }
      case 'hxs': this.status(m); return true;
      default: return false;
    }
  }

  // A numbered broadcast: once each, whichever way it came; ask for gaps.
  numbered(w) {
    const g = this.g;
    if (w.e !== this.seenSess) { this.seenSess = w.e; this.seen = new Set(); this.firstS = w.s; this.maxS = w.s - 1; }
    if (this.seen.has(w.s) || w.s <= this.maxS - 2000) return;
    this.seen.add(w.s);
    if (w.s > this.maxS + 1 && !this.gapTimer) this.gapTimer = setTimeout(() => this.askGaps(), 500);
    if (w.s > this.maxS) this.maxS = w.s;
    if (this.seen.size > 3000) { const floor = this.maxS - 2000; for (const s of this.seen) if (s < floor) this.seen.delete(s); }
    if (w.x && w.x === g.peer?.id) return;
    g.clientMessage(w.m);
  }
  askGaps() {
    this.gapTimer = null;
    const miss = [];
    for (let s = Math.max(this.firstS, this.maxS - 900); s < this.maxS && miss.length < 400; s++) if (!this.seen.has(s)) miss.push(s);
    if (miss.length) this.g.net?.send({ t: 'hxq', s: miss });
  }

  // ---------------------------------------------------------------- relays

  // Helper: who to relay to (null = stop helping).
  setGroup(list) {
    const g = this.g;
    if (!Array.isArray(list)) {
      this.group = null;
      for (const l of this.relays.values()) { try { l.close(); } catch { /* gone */ } }
      this.relays.clear();
      for (const id of [...this.local]) { const a = g.actors.get(id); if (a) this.stopBot(a); }
      return;
    }
    this.group = new Set(list);
    for (const [id, l] of this.relays) if (!this.group.has(id)) { try { l.close(); } catch { /* gone */ } this.relays.delete(id); }
    this.listen();
  }

  listen() {
    const peer = this.g.peer;
    if (!peer || peer.hxListening) return;
    peer.hxListening = true;
    peer.on('connection', (conn) => {
      if (!conn.metadata?.bpx) return;   // (not a relay connection)
      const accept = () => {
        if (!this.group || this.g.role !== 'client') { try { conn.close(); } catch { /* gone */ } return; }
        const l = new Link(conn);
        try { this.relays.get(conn.peer)?.close(); } catch { /* gone */ }
        this.relays.set(conn.peer, l);
        l.onClose(() => { if (this.relays.get(conn.peer) === l) this.relays.delete(conn.peer); });
      };
      if (conn.open) accept(); else conn.on('open', accept);
    });
  }

  // Player: get the stream from this helper (null = from the host again).
  setVia(hid) {
    const g = this.g;
    if (hid === this.via && (this.relayLink || !hid)) return;
    const old = this.relayLink;
    this.relayLink = null;
    this.via = hid;
    try { old?.close(); } catch { /* gone */ }
    if (!hid || !g.peer) return;
    const conn = g.peer.connect(hid, { reliable: true, serialization: 'json', metadata: { bpx: 1 } });
    let done = false;
    const fail = () => { if (done) return; done = true; try { conn.close(); } catch { /* gone */ } if (this.via === hid) this.relayFailed(hid); };
    const timer = setTimeout(fail, 8000);
    conn.on('error', fail);
    conn.on('open', () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (this.via !== hid) { try { conn.close(); } catch { /* gone */ } return; }
      const l = new Link(conn);
      this.relayLink = l;
      this.relayAt = performance.now();
      l.onData((m) => {
        if (this.relayLink !== l) return;
        this.relayAt = performance.now();
        if (m.t === 'snap') g.clientMessage(m);
        else if (m.t === 'hxb') this.numbered(m);
      });
      l.onClose(() => { if (this.relayLink === l) this.relayFailed(hid); });
      g.net?.send({ t: 'hxk', via: hid, ok: true, last: this.maxS });
    });
  }

  relayFailed(hid) {
    const l = this.relayLink;
    this.relayLink = null;
    this.via = null;
    try { l?.close(); } catch { /* gone */ }
    this.g.net?.send({ t: 'hxk', via: hid, ok: false, last: this.maxS });
  }

  // ---------------------------------------------------------------- bots

  makeProxy() {
    const g = this.g, hx = this;
    const send = (it) => hx.intents.push(it);
    const over = {
      get data() { return hx.shared; },
      veh: null,
      // Melee: the host checks reach and sight and does the damage.
      attack(a, t) {
        if (!a.hxLocal) return false;
        if (!t?.alive || t.spectator) return false;
        if (Math.hypot(t.body.pos.x - a.body.pos.x, t.body.pos.y - a.body.pos.y, t.body.pos.z - a.body.pos.z) > 4.5) return false;
        send(['hit', a.id, t.id]);
        a.swing = 1;
        return true;
      },
      useItem(a, first) {
        if (!a.hxLocal) return false;
        const it = getItem(a.inv?.heldId());
        if (!it) return false;
        if (it.kind === 'food' || it.kind === 'potion') { if (a.eating < 0) a.eating = 0; return true; }   // (sent as 'eat' below)
        if (it.kind === 'armor') return g.useItem.call(this, a, first);          // a swap in the bag (sent as a rearrangement)
        if (it.kind === 'gun') {
          // Guess the cooldown and magazine here; the host keeps the real ones.
          if (a.gunCd > 0 || a.reload > 0) return true;
          if ((a.ammo[it.id] ?? it.mag) <= 0) { over.startReload(a, it); return true; }
          a.ammo[it.id] = (a.ammo[it.id] ?? it.mag) - 1;
          a.gunCd = it.cooldown;
          a.swing = 0.6;
        }
        send(['use', a.id, r3(a.yaw), r3(a.pitch), a.inv.selected]);
        return true;
      },
      startReload(a, it) {
        if (!a.hxLocal || a.reload > 0) return;
        if ((a.ammo[it.id] ?? it.mag) >= it.mag) return;
        a.reload = it.reloadTicks; a.reloadItem = it.id;
        send(['rl', a.id]);
      },
      placeBlock(a, x, y, z, id) { if (!a.hxLocal) return false; send(['place', a.id, x, y, z, id]); return true; },
      breakBlock(a, x, y, z) { if (!a.hxLocal) return false; send(['brk', a.id, x, y, z]); return true; },
      chat(a, text) { if (a.hxLocal) send(['chat', a.id, String(text).slice(0, 60)]); },
      fxAll(fx) { if (fx?.k === 'emote' || fx?.k === 'sound') { const a = g.actors.get(fx.id ?? ''); send(['fx', a?.hxLocal ? a.id : hx.lastBot, fx]); } },
      // Chests live on the host: ask it to loot this one for the bot.
      chestSlots(key) { if (hx.lastBot) send(['loot', hx.lastBot, key]); return []; },
      sendInv() {},
      syncMe() {},
      give() { return 0; },
      teleport(a, x, y, z, yaw) { a.body.teleport(x, y, z); if (yaw != null) a.yaw = yaw; },
    };
    return new Proxy(g, {
      get: (t, k) => (k in over ? over[k] : Reflect.get(t, k)),
      set: (t, k, v) => Reflect.set(t, k, v),
    });
  }

  botsAssigned(m) {
    const g = this.g;
    for (const id of m.drop ?? []) { const a = g.actors.get(id); if (a) this.stopBot(a); this.local.delete(id); }
    if (!this.group && m.add?.length) return;   // (not helping any more)
    this.proxy ??= this.makeProxy();
    for (const s of m.add ?? []) {
      const a = g.actors.get(s.id);
      if (!a || a.human || a === g.me) continue;
      a.body.teleport(s.p[0], s.p[1], s.p[2]);
      a.body.vel.x = s.v[0]; a.body.vel.y = s.v[1]; a.body.vel.z = s.v[2];
      a.yaw = s.r[0]; a.pitch = s.r[1];
      a.body.flying = !!s.fly;
      if (a.inv && s.inv) { a.inv.slots = s.inv.s; a.inv.armor = s.inv.a; a.inv.selected = s.inv.n ?? 0; a.inv.touch(); a.hxInvV = a.inv.version; }
      this.applyStatus(a, s.st);
      a.hxLocal = true;
      a.hxE = s.e;
      a.hxEat = false;
      a.hxBrain = new Bot(this.proxy, a, s.sk ?? 'normal');
      this.local.add(a.id);
    }
  }

  stopBot(a) {
    a.hxLocal = false;
    a.hxBrain = null;
    this.local.delete(a.id);
  }

  status(m) {
    const g = this.g;
    if (m.d !== undefined) this.shared = m.d;
    for (const row of m.b ?? []) { const a = g.actors.get(row[0]); if (a?.hxLocal) this.applyStatus(a, row); }
  }

  applyStatus(a, row) {
    if (!row) return;
    const g = this.g;
    const [, food, eating, hurtBy, hurtAgo, reload, gunCd, ammo, reserve, maxHp, speedMul] = row;
    a.food = food;
    if (eating < 0) { a.eating = -1; a.hxEat = false; } else a.eating = eating;
    a.lastHurtBy = hurtBy ? g.actors.get(hurtBy) ?? null : null;
    a.lastHurtAt = g.tickN - hurtAgo;
    a.reload = reload; a.gunCd = gunCd;
    a.ammo = ammo ?? {}; a.reserve = reserve ?? undefined;
    a.maxHp = maxHp; a.speedMul = speedMul;
  }

  // Each tick: think and move this machine's bots, tell the host.
  runBots() {
    const g = this.g, t0 = performance.now();
    const rows = [], pos = [];
    for (const id of [...this.local]) {
      const a = g.actors.get(id);
      if (!a || !a.hxLocal) { this.local.delete(id); continue; }
      this.lastBot = id;
      try { a.hxBrain.tick(); } catch (e) { console.warn('[helpers] bot', e); }
      g.gunTick(a);
      g.simBody(a);
      const b = a.body;
      if (a.eating >= 0 && !a.hxEat) { a.hxEat = true; this.intents.push(['eat', id, a.inv.selected]); }
      if (b.landedFrom > 2) this.intents.push(['land', id, r2(b.landedFrom)]);
      if (a.inv && a.inv.version !== a.hxInvV) { a.hxInvV = a.inv.version; g.net.send({ t: 'hxv', id, s: a.inv.slots, a: a.inv.armor, n: a.inv.selected }); }
      const f = (b.sneaking ? 1 : 0) | (b.sprinting ? 2 : 0) | (b.flying ? 4 : 0) | (b.onGround ? 8 : 0) | (a.swing > 0.9 ? 16 : 0) | (b.inWater ? 32 : 0);
      rows.push([id, a.hxE, r3(b.pos.x), r3(b.pos.y), r3(b.pos.z), r3(b.vel.x), r3(b.vel.y), r3(b.vel.z), r3(a.yaw), r3(a.pitch), f, a.inv?.selected ?? 0]);
      pos.push(b.pos);
    }
    this.lastBot = null;
    // Land under this machine's bots, wherever they are in the world.
    if (pos.length) g.world.stream?.(pos, 3, 1.5, 'helper-bots');
    if (this.intents.length) { g.net.send({ t: 'hxi', l: this.intents }); this.intents = []; }
    for (let i = 0; i < rows.length; i += 60) g.net.sendFast({ t: 'hxm', b: rows.slice(i, i + 60) });
    this.botMs += (performance.now() - t0 - this.botMs) * 0.1;
  }

  // ---------------------------------------------------------------- numbers

  stats() {
    const g = this.g;
    return {
      role: g.role, on: this.on, why: this.why, tickMs: +this.tickMs.toFixed(2), tickMax: +this.tickMax.toFixed(1), frameMs: +this.frameMs.toFixed(1),
      helpers: [...(this.helpers?.entries() ?? [])].map(([id, h]) => ({ id: id.slice(0, 8), members: h.members.size, bots: h.bots.size })),
      members: this.memberOf?.size ?? 0, pending: this.pending?.size ?? 0,
      local: this.local?.size ?? 0, group: this.group ? this.group.size : null, relays: this.relays?.size ?? 0, via: this.via, relayOpen: !!this.relayLink,
      botMs: +this.botMs.toFixed(2), seq: this.seq, maxS: this.maxS,
    };
  }
}
