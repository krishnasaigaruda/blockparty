// Host migration: an online game keeps going when the host leaves.
//
//  - Successor order: the host numbers players as they join and every few
//    seconds tells everyone the order (earliest joiner first, ties by peer id).
//    So all clients agree on who takes over next.
//  - Backup: every ~2.5 s the host sends the next two in line a compact copy
//    of the game (actors, inventories, scores, the mode's rules state, time,
//    chests, drops). World edits don't need to be in it: every client already
//    keeps the same edit list the host has (each block change reaches them).
//  - Takeover: when the host goes quiet or its link closes, the successor
//    claims the room's peer id (retrying while the PeerJS server frees it),
//    turns the backup into host state and opens the room again. Everyone else
//    reconnects to the same room id with a "rejoin" hello and keeps their
//    player. If nobody can take over within ~25 s, the game ends as before.
//
// Modes can save their rules state themselves with
//   saveState(g) -> plain JSON   and   loadState(g, json)
// Without them, g.data is copied generically: Sets, Maps, typed arrays and
// actor references survive (as arrays, entries and ids), class instances
// such as meshes are left out.
import { Actor, ActorView } from './actor.js';
import { Bot } from './bot.js';
import { connect, openPeer } from '../net/transport.js';
import { HostNet } from './net.js';
import { publicCard } from '../net/profilecard.js';
import { myCode } from '../net/friends.js';
import { fullLook, getProfile } from '../profile.js';

export const BACKUP_EVERY = 50;        // ticks between backups (2.5 s)
const ORDER_EVERY = 40;                // ticks between successor-order messages
const QUIET_MS = 5000;                 // no word from the host for this long = gone
const GIVE_UP_MS = 25000;              // takeover window
const STEP_MS = 7000;                  // the 2nd in line tries after this, the 3rd after twice it...
const REJOIN_WAIT_MS = 15000;          // new host: how long it holds places for players to come back

// ------------------------------------------------------------ generic copy

// Turns a value into plain JSON. `skipped` (optional) collects the paths of
// things that couldn't be copied (class instances), for debugging.
export function pack(v, skipped = null, path = '', stack = new Set()) {
  if (v === null || v === undefined) return v ?? null;
  const ty = typeof v;
  if (ty === 'string' || ty === 'boolean') return v;
  if (ty === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
  if (ty !== 'object') return undefined;   // functions, symbols
  if (v instanceof Actor) return { $a: v.id };
  if (stack.has(v)) { skipped?.push(`${path} (loop)`); return undefined; }
  stack.add(v);
  try {
    if (Array.isArray(v)) return v.map((x, i) => { const p = pack(x, skipped, `${path}[${i}]`, stack); return p === undefined ? null : p; });
    if (v instanceof Set) return { $set: [...v].map((x, i) => pack(x, skipped, `${path}<${i}>`, stack) ?? null) };
    if (v instanceof Map) return { $map: [...v].map(([k, x]) => [pack(k, skipped, path, stack) ?? null, pack(x, skipped, `${path}{${k}}`, stack) ?? null]) };
    if (ArrayBuffer.isView(v)) return { $ta: v.constructor.name, d: Array.from(v) };
    if (v.isVector3) return { $v3: [v.x, v.y, v.z] };
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) { skipped?.push(`${path} (${v.constructor?.name ?? 'object'})`); return undefined; }
    const o = {};
    for (const k of Object.keys(v)) { const p = pack(v[k], skipped, `${path}.${k}`, stack); if (p !== undefined) o[k] = p; }
    return o;
  } finally {
    stack.delete(v);
  }
}

// The way back: actor ids become the actors of this game again (or null).
export function unpack(v, actors) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => unpack(x, actors));
  if ('$a' in v) return actors.get(v.$a) ?? null;
  if ('$n' in v) return Number(v.$n);
  if ('$set' in v) return new Set(v.$set.map((x) => unpack(x, actors)));
  if ('$map' in v) return new Map(v.$map.map(([k, x]) => [unpack(k, actors), unpack(x, actors)]));
  if ('$ta' in v) { const T = globalThis[v.$ta]; return T ? T.from(v.d) : v.d; }
  if ('$v3' in v) return { x: v.$v3[0], y: v.$v3[1], z: v.$v3[2] };
  const o = {};
  for (const k of Object.keys(v)) o[k] = unpack(v[k], actors);
  return o;
}

// Keys of g.data that every machine builds for itself (recipe lists, what an
// oven looks like on this screen): never copied, and kept on the new host.
const LOCAL_KEYS = new Set(['recipes', 'ovenViews', 'viewSig', 'viewKey']);

// g.data as plain JSON, without the local keys (and a mode's own `stateSkip`).
export function packData(g, skip = []) {
  const d = g.data;
  if (!d || typeof d !== 'object') return pack(d ?? null);
  const out = {};
  for (const k of Object.keys(d)) {
    if (LOCAL_KEYS.has(k) || skip.includes(k)) continue;
    const p = pack(d[k], null, k);
    if (p !== undefined) out[k] = p;
  }
  return out;
}
// Back into g.data, on top of what this machine already has there.
export function unpackData(g, json) {
  const d = unpack(json ?? null, g.actors);
  if (!d || typeof d !== 'object' || Array.isArray(d)) { g.data = d ?? g.data ?? {}; return g.data; }
  g.data = Object.assign(g.data && typeof g.data === 'object' ? g.data : {}, d);
  return g.data;
}

// Mode state: the mode's own hooks, or a copy of g.data.
export function saveModeState(g) {
  if (g.mode.saveState) return g.mode.saveState(g);
  return { data: packData(g, g.mode.stateSkip) };
}
export function loadModeState(g, s) {
  if (g.mode.loadState) { g.mode.loadState(g, s); return; }
  unpackData(g, s?.data);
}

// ------------------------------------------------------------ host side

// Who takes over: humans other than the host, earliest joiner first.
export function successorOrder(g) {
  const list = [...g.actors.values()].filter((a) => a.human && a !== g.me && a.peer && g.net?.links?.has(a.peer));
  list.sort((a, b) => (a.joinSeq ?? 1e9) - (b.joinSeq ?? 1e9) || (a.peer < b.peer ? -1 : a.peer > b.peer ? 1 : 0));
  return list;
}

// Everything the next host needs, as plain JSON.
export function buildBackup(g) {
  const actors = [];
  for (const a of g.actors.values()) {
    const b = a.body;
    actors.push({
      info: a.info(), peer: a === g.me ? null : a.peer, joinSeq: a.joinSeq ?? null,
      hp: a.hp, maxHp: a.maxHp, alive: a.alive, spectator: a.spectator, hidden: a.hidden,
      score: a.score, kills: a.kills, deaths: a.deaths, food: a.food, saturation: a.saturation,
      speedMul: a.speedMul, jumpBoost: a.jumpBoost, respawnAt: a.respawnAt ?? null, effects: pack(a.effects ?? null),
      pos: [+b.pos.x.toFixed(2), +b.pos.y.toFixed(2), +b.pos.z.toFixed(2)], yaw: +a.yaw.toFixed(2), canFly: !!b.canFly, flying: !!b.flying,
      inv: a.inv ? { slots: a.inv.slots, armor: a.inv.armor, sel: a.inv.selected } : null,
      data: pack(a.data ?? {}), skill: a.brain?.diffName ?? null, prof: a.prof ?? null,
    });
  }
  let mode = null;
  try { mode = saveModeState(g); } catch (e) { console.warn('[migrate] mode state', e); }
  return {
    t: 'hmb', tick: g.tickN, state: g.state, time: g.timeOfDay, lobbyLeft: g.lobbyLeft ?? 0, lobbyKind: g.lobbyKind ?? null,
    rules: pack(g.rules), bans: [...(g.bans ?? [])], forceBots: !!g.forceBots, bots: !!g.opts.bots, difficulty: g.difficulty,
    hostId: g.me.id, actors, mode, joinSeq: g.joinSeq ?? 0,
    chests: [...g.chests.entries()].filter(([, v]) => v?.some?.(Boolean)), drops: [...g.drops.values()], dropId: g.dropId,
    mods: g.mods?.manifests?.map((m) => m.id) ?? [],
  };
}

// Called every host tick: the successor order and the backups.
export function hostMigrationTick(g) {
  if (g.role !== 'host' || !g.net) return;
  const due = g.tickN % ORDER_EVERY === 0 || g.hmDirty;
  if (due) {
    g.hmDirty = false;
    const order = successorOrder(g).map((a) => a.id);
    g.net.broadcast({ t: 'hm', host: g.me.id, room: g.peer?.id ?? null, order });
  }
  if (g.tickN % BACKUP_EVERY === 25) {
    // A big backup (a world full of mobs) goes half as often.
    if (g.hmRest > 0) { g.hmRest--; return; }
    const next = successorOrder(g).slice(0, 2);
    if (!next.length) return;
    let msg;
    try { msg = buildBackup(g); } catch (e) { console.warn('[migrate] backup', e); return; }
    const size = JSON.stringify(msg).length;
    g.hmBackupSize = size;
    if (size > 80000) g.hmRest = 1;
    // The next in line every time, the one after that every other time.
    g.hmTurn = (g.hmTurn ?? 0) + 1;
    next.forEach((a, i) => { if (i === 0 || g.hmTurn % 2 === 0) g.net.send(a.peer, msg); });
  }
}

// ------------------------------------------------------------ client side

// The client keeps the latest order, backup and room id, and notices a host
// that went quiet (a crashed tab never closes its links properly).
export function clientMigrationMessage(g, m) {
  if (m.t === 'hm') { g.hmOrder = m.order ?? []; g.hmHost = m.host; if (m.room) g.hmRoom = m.room; return true; }
  if (m.t === 'hmb') { g.hmBackup = m; g.hmBackupAt = performance.now(); return true; }
  if (m.t === 'rewelcome') return true;   // (handled by rejoin's own listener)
  return false;
}

export function watchHost(g) {
  g.hostHeardAt = performance.now();
  g.net.link.onData(() => { g.hostHeardAt = performance.now(); });
  clearInterval(g.hostWatch);
  g.hostWatch = setInterval(() => {
    if (g.disposed || g.role !== 'client' || g.migrating || g.state === 'ended') return;
    if (performance.now() - g.hostHeardAt > QUIET_MS) { try { g.net.link.close(); } catch { /* gone */ } }
  }, 500);
}

// Full-screen note while the host switches.
function overlay(g, text) {
  let el = document.getElementById('hm-overlay');
  if (!text) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'hm-overlay';
    el.style.cssText = 'position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(10,14,30,.55);color:#fff;font:700 22px system-ui,sans-serif;text-shadow:0 2px 0 #0008;pointer-events:none;text-align:center;padding:16px';
    document.body.appendChild(el);
  }
  el.textContent = text;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The host is gone. Returns true if the game carries on (as host or client).
export async function migrate(g, why) {
  if (g.migrating) return true;
  const room = g.hmRoom;
  if (!room || !g.peer || g.peer.destroyed) return false;
  g.migrating = true;
  const t0 = performance.now();
  const oldHost = g.hmHost;
  overlay(g, 'Host left, switching host…');
  console.log('[migrate] host lost:', why || 'closed');
  // Whoever is still here, in the host's order.
  const alive = (g.hmOrder ?? []).filter((id) => id === g.myId || g.actors.has(id));
  const k = alive.indexOf(g.myId);
  try {
    while (performance.now() - t0 < GIVE_UP_MS && !g.disposed) {
      const waited = performance.now() - t0;
      // My turn to try being the host (the first in line right away, the
      // others only if nobody has taken over after a while).
      if (k >= 0 && waited >= k * STEP_MS && g.hmBackup) {
        try {
          const peer = await openPeer(room);
          // Past this point I am the host, even if part of the backup won't load.
          try { becomeHost(g, peer, oldHost); } catch (e) { console.warn('[migrate] restore', e); }
          g.hmSwitchMs = Math.round(performance.now() - t0);
          console.log(`[migrate] I am the host now (${g.hmSwitchMs} ms)`);
          return true;
        } catch (e) {
          if (e.type !== 'unavailable-id') console.warn('[migrate] claim failed', e.type ?? e.message);
        }
      }
      // Somebody may already hold the room: try to rejoin it.
      if (k !== 0 || waited > 3000) {
        if (await rejoin(g, room, oldHost)) {
          g.hmSwitchMs = Math.round(performance.now() - t0);
          console.log(`[migrate] rejoined the new host (${g.hmSwitchMs} ms)`);
          return true;
        }
      }
      await sleep(k === 0 ? 700 : 1000);
    }
    return false;
  } finally {
    g.migrating = false;
    overlay(g, null);
  }
}

// Connect to the room again with my existing peer (so my id, and with it my
// player, stays the same) and say "rejoin".
async function rejoin(g, room, oldHost) {
  let link;
  try { link = await connect(g.peer, room, 4000); } catch { return false; }
  const p = getProfile();
  const answer = await new Promise((res) => {
    const t = setTimeout(() => res(null), 5000);
    link.onData((m) => {
      if (m.t === 'rewelcome') { clearTimeout(t); res(m); }
      else if (m.t === 'reject') { clearTimeout(t); res({ rejected: m.why }); }
    });
    link.onClose(() => { clearTimeout(t); res(null); });
    link.send({ t: 'hello', rejoin: true, id: g.myId, name: g.me.name, look: fullLook(p), cos: g.myCos(), level: p.level, prof: publicCard(myCode()) });
  });
  if (!answer || answer.rejected) { try { link.close(); } catch { /* gone */ } return false; }
  g.attachClientLink(link);
  // Match the new host's list of players: drop who is gone, add who is new.
  const keep = new Set(answer.actors.map((i) => i.id));
  for (const a of [...g.actors.values()]) if (!keep.has(a.id) && a !== g.me) g.removeActor(a);
  for (const info of answer.actors) {
    const a = g.actors.get(info.id);
    if (!a) g.addActor(new Actor(info));
    else if (a !== g.me) Object.assign(a, { name: info.name, team: info.team, look: info.look, cos: info.cos, color: info.color, disguise: info.disguise, spectator: info.spectator });
  }
  if (oldHost && oldHost !== g.myId) { const h = g.actors.get(oldHost); if (h) g.removeActor(h); }
  g.state = answer.state;
  if (answer.time != null) g.setTime(answer.time);
  g.snaps = [];
  g.sentInv = -1;       // send my inventory again
  g.voice?.resync?.();
  return true;
}

// ------------------------------------------------------------ taking over

function becomeHost(g, roomPeer, oldHost) {
  const bk = g.hmBackup;
  g.role = 'host';
  g.migrated = true;
  g.clientPeer = g.peer;            // my own peer stays open: my player id and voice calls use it
  g.peer = roomPeer;
  clearInterval(g.hostWatch);
  try { g.net?.link?.close(); } catch { /* gone */ }
  // The room opens right away (host code below already sends on g.net).
  // Joiners are only taken once the state is rebuilt (this runs in one go).
  g.net = new HostNet(roomPeer, {
    info: () => ({ t: 'info', state: g.joinable() ? 'waiting' : 'in-game', players: g.humanCount(), max: g.maxPlayers(), mode: g.mode.id }),
    join: (link, m) => g.hostJoin(link, m),
    message: (link, m) => g.hostMessage(link, m),
    leave: (link) => g.hostLeave(link),
  });
  // Positions and health from the newest snapshot beat the backup's.
  const live = new Map();
  for (const a of g.actors.values()) live.set(a.id, { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z, yaw: a.yaw, hp: a.hp, alive: a.alive });
  // Actors: everyone this machine still sees, minus the old host. The client
  // heard every arrival and departure, so it knows who is here better than a
  // backup up to 2.5 s old; the backup fills in their game state.
  const oldId = oldHost ?? bk.hostId;
  const gone = g.actors.get(oldId);
  if (gone && gone !== g.me) { g.actors.delete(oldId); g.views.get(oldId)?.dispose(); g.views.delete(oldId); }
  const want = new Map(bk.actors.filter((r) => r.info.id !== oldId && g.actors.has(r.info.id)).map((r) => [r.info.id, r]));
  for (const a of g.actors.values()) {
    const r = want.get(a.id);
    if (a !== g.me && a.human) a.peer = r?.peer ?? a.id.slice(2);
    if (!r) { a.joinSeq = 1e6; continue; }   // arrived after the last backup: as they are
    if (a !== g.me) Object.assign(a, { name: r.info.name, team: r.info.team, look: r.info.look, cos: r.info.cos, color: r.info.color, disguise: r.info.disguise, level: r.info.level });
    a.joinSeq = r.joinSeq;
    if (r.prof && !a.prof) a.prof = r.prof;
  }
  // Every actor's game state.
  for (const [id, r] of want) {
    const a = g.actors.get(id);
    const L = live.get(id);
    a.maxHp = r.maxHp; a.spectator = r.spectator; a.hidden = r.hidden;
    a.score = r.score; a.kills = r.kills; a.deaths = r.deaths;
    a.speedMul = r.speedMul; a.jumpBoost = r.jumpBoost; a.respawnAt = r.respawnAt ?? undefined;
    if (a !== g.me) {
      a.hp = L ? Math.min(L.hp, r.maxHp) : r.hp; a.alive = L ? L.alive : r.alive;
      a.food = r.food; a.saturation = r.saturation;
      a.effects = unpack(r.effects, g.actors) ?? a.effects;
      const p = L ?? { x: r.pos[0], y: r.pos[1], z: r.pos[2], yaw: r.yaw };
      a.body.teleport(p.x, p.y, p.z); a.yaw = p.yaw;
      a.body.canFly = r.canFly; a.body.flying = r.flying;
      if (a.inv && r.inv) { a.inv.slots = r.inv.slots; a.inv.armor = r.inv.armor; a.inv.selected = r.inv.sel ?? 0; a.inv.touch?.(); }
    } else {
      a.hp = Math.min(a.hp, r.maxHp);
    }
  }
  // Per-actor mode data (after every actor exists, so references resolve).
  for (const [id, r] of want) {
    const a = g.actors.get(id);
    const d = unpack(r.data, g.actors) ?? {};
    a.data = a === g.me ? { ...a.data, ...d } : d;
  }
  // Bots and mobs think on this machine now.
  for (const a of g.actors.values()) {
    if (a.kind === 'bot' || a.kind === 'mob') { a.brain = new Bot(g, a, want.get(a.id)?.skill ?? g.difficulty); if (a.def?.fly) a.body.canFly = true; }
  }
  // Game-wide state.
  // The host's clock, so timers in the backup (respawns, cooldowns) still line up.
  g.tickN = bk.tick + Math.round((performance.now() - (g.hmBackupAt ?? performance.now())) / 50);
  g.state = bk.state;
  g.lobbyLeft = bk.lobbyLeft; g.lobbyKind = bk.lobbyKind;
  Object.assign(g.rules, unpack(bk.rules, g.actors) ?? {});
  g.bans = new Set(bk.bans ?? []);
  g.forceBots = bk.forceBots;
  if (bk.bots) g.opts.bots = true;
  g.difficulty = bk.difficulty ?? g.difficulty;
  g.joinSeq = bk.joinSeq ?? 0;
  g.chests = new Map(bk.chests ?? []);
  g.drops = new Map((bk.drops ?? []).map((d) => [d.id, d]));
  g.dropId = Math.max(g.dropId ?? 1, bk.dropId ?? 1);
  if (bk.time != null) g.setTime(bk.time);
  try { loadModeState(g, bk.mode); } catch (e) { console.warn('[migrate] mode state', e); g.data ??= {}; }
  // Dead players and bots waiting to respawn come back on this host's clock.
  for (const a of g.actors.values()) if (!a.alive && !a.spectator && a.respawnAt != null) g.scheduleRespawn(a);
  // Saved worlds aren't written from a migrated host (it would overwrite this
  // player's own save of the world with the same slot).
  g.saveKey = null;
  g.mods = g.mods ?? g.relayMods?.() ?? null;
  g.stopBg?.();
  g.stopBg = g.startBgTicker?.();
  g.hmBackup = null;
  g.hmDirty = true;
  // The old host's player is gone.
  const old = bk.actors.find((r) => r.info.id === oldId);
  if (old) g.systemChat(`<b>${String(old.info.name).replace(/[<>&]/g, '')}</b> left the game · <b>${String(g.me.name).replace(/[<>&]/g, '')}</b> is the host now`);
  try { if (old) g.mode.onLeave?.(g, new Actor(old.info)); } catch (e) { console.warn('[migrate] onLeave', e); }
  // Keep the game full, as when anyone leaves: a bot takes their place.
  try {
    if (old && g.state === 'playing' && g.mode.bots !== false && g.mode.refillBots !== false && g.botsAllowed()) { const b = g.spawnBot(); g.mode.onJoin?.(g, b); }
  } catch (e) { console.warn('[migrate] refill', e); }
  // Players who don't come back in time leave for good.
  setTimeout(() => {
    if (g.disposed || g.role !== 'host') return;
    for (const a of [...g.actors.values()]) {
      if (a.human && a.peer && a !== g.me && !g.net.links.has(a.peer)) g.hostLeave({ id: a.peer });
    }
  }, REJOIN_WAIT_MS);
  g.voice?.resync?.();
  g.hud?.showTip?.('The host left. You are the host now.', 5);
}

// New host: a player coming back after the switch keeps their player.
export function hostRejoin(g, link, m) {
  let a = g.actors.get(`p-${link.id}`);
  if (a && m.name && a.name !== String(m.name)) a = null;
  if (!a || !a.human) return false;
  a.peer = link.id;
  link.send({
    t: 'rewelcome', you: a.id, state: g.state, code: g.roomCode, slot: g.roomSlot, room: g.peer?.id,
    actors: [...g.actors.values()].map((x) => x.info()), time: g.timeOfDay,
  });
  // (their own inventory is newer than the backup's: they send it again)
  g.net.send(a.peer, { t: 'me', hp: a.hp, max: a.maxHp, alive: a.alive, spec: a.spectator, speed: a.speedMul });
  g.hmDirty = true;
  return true;
}
