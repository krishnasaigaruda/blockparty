// COMMAND BLOCKS: the scripting engine behind Custom Games.
//
// Every command block holds a little JavaScript program. When a custom game
// runs, the host loads all of them into ONE Web Worker sandbox: no page, no
// network, no storage, no eval. Scripts register event handlers (onJoin,
// onTick, onStep...) and call actions (tp, give, title, fill, win...). Each
// game tick the host sends the worker the players and what happened; the
// worker answers with a list of actions, which the host checks and applies.
// A script stuck in an endless loop is stopped by a watchdog.
//
// Also here: the code editor panel that opens when you right-click a command
// block while making a game, and the API reference shown beside it.
import { B, BLOCKS } from '../engine/world/blocks.js';
import { ITEMS } from '../engine/game/items.js';
import { TEAMS } from '../engine/config.js';
import { ICON } from '../ui/icons.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s_\-'.]/g, '');
const MAX_ACTIONS = 800;          // per tick
const MAX_FILL = 32768;           // cells in one fill
const MAX_MOBS = 40;
const SOUNDS = new Set(['ding', 'coin', 'levelup', 'win', 'lose', 'pop', 'click', 'deny', 'tick', 'go', 'boom', 'whoosh', 'hit', 'splash', 'roar', 'hatch', 'kill', 'hurt', 'place', 'break']);
const TIMES = { day: 0.3, morning: 0.28, noon: 0.5, afternoon: 0.6, sunset: 0.73, evening: 0.76, night: 0.9, midnight: 0 };
const RULES = new Set(['pvp', 'build', 'breakBlocks', 'fall', 'respawn', 'fly', 'showNames']);

// The names scripts use for every function (also what the editor colours).
export const API_NAMES = [
  'onStart', 'onTick', 'onJoin', 'onLeave', 'onChat', 'onClick', 'onBlockClick', 'onStep', 'onRespawn', 'onDeath',
  'tp', 'give', 'clear', 'title', 'msg', 'actionbar', 'setblock', 'fill', 'blockAt', 'spawn', 'setTeam', 'teamOf', 'teamPlayers',
  'win', 'endGame', 'heal', 'damage', 'kill', 'setSpawn', 'setScore', 'addScore', 'getScore', 'board', 'status', 'sound', 'burst',
  'setTime', 'setRule', 'speed', 'fly', 'after', 'every', 'cancel', 'players', 'player', 'random', 'vars', 'here', 'log',
  'addBot', 'bots', 'spawnVehicle', 'removeVehicles',
  'onUse', 'onBreak', 'onPlace', 'onMobDeath',   // mod hooks (src/mods); never fire in plain custom games
];

// ------------------------------------------------------------ names

let NAMES = null;
// Mods add or remove blocks and items (src/mods/registry.js): build again.
export function resetNameTables() { NAMES = null; }
// Block and item names scripts can use: 'gold_block', 'Gold Block', 'red_fluff',
// 'stairs_stone:2' (a facing), 'diamond_sword', 'Jump Pad'... spaces, case and
// underscores don't matter.
export function nameTables() {
  if (NAMES) return NAMES;
  const teams = TEAMS.map((t) => t.name.toLowerCase());
  const blockName = [];
  for (const [k, id] of Object.entries(B)) if (BLOCKS[id] && blockName[id] == null) blockName[id] = k.toLowerCase();
  for (let i = 0; i < 8; i++) { blockName[B.FLUFF + i] = `${teams[i]}_fluff`; blockName[B.CLAY + i] = `${teams[i]}_clay`; }
  for (let id = 0; id < BLOCKS.length; id++) {
    const b = BLOCKS[id];
    if (!b || blockName[id] != null) continue;
    if (b.modKey) { blockName[id] = b.modKey; continue; }   // mod blocks: "modid:key"
    if (b.modMissing) continue;
    const base = b.variantOf !== id ? b.variantOf : id > B.LADDER && id < B.LADDER + 4 ? B.LADDER : null;
    blockName[id] = base != null ? `${blockName[base]}:${id - base}` : norm(b.name);
  }
  const blocks = {};
  for (let id = 0; id < blockName.length; id++) if (blockName[id] != null) blocks[norm(blockName[id])] ??= id;
  for (let id = 0; id < BLOCKS.length; id++) { const b = BLOCKS[id]; if (b && b.variantOf === id) blocks[norm(b.name)] ??= id; }
  blocks.fluff ??= B.FLUFF; blocks.clay ??= B.CLAY; blocks.wool ??= B.FLUFF;
  const items = {};
  for (const [k, it] of Object.entries(ITEMS)) { items[norm(k)] = k; items[norm(it.name)] ??= k; }
  for (const [k, id] of Object.entries(blocks)) if (id) items[k] ??= `block:${id}`;
  NAMES = { blockName, blocks, items, teams, itemList: Object.keys(ITEMS) };
  return NAMES;
}

export const blockNameOf = (id) => nameTables().blockName[id] ?? 'air';

// ------------------------------------------------------------ the sandbox (runs inside the worker)

// Stringified into the worker: it must not use anything from this module.
function sandboxMain() {
  const post = self.postMessage.bind(self);
  const listen = self.addEventListener.bind(self);
  const RealFunction = Function;
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const scrub = (k) => {
    for (let o = self; o; o = Object.getPrototypeOf(o)) { try { if (hasOwn(o, k)) delete o[k]; } catch (e) { /* locked */ } }
    try { Object.defineProperty(self, k, { value: undefined, writable: false, configurable: false }); } catch (e) { /* locked */ }
  };
  const replace = (k, value) => {
    for (let o = self; o; o = Object.getPrototypeOf(o)) { try { if (hasOwn(o, k)) delete o[k]; } catch (e) { /* locked */ } }
    try { Object.defineProperty(self, k, { value, writable: false, configurable: false }); } catch (e) { /* locked */ }
  };
  // No network, storage, other workers, fonts or messaging for scripts.
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport', 'importScripts', 'indexedDB', 'IDBFactory',
    'caches', 'CacheStorage', 'Worker', 'SharedWorker', 'BroadcastChannel', 'MessageChannel', 'navigator', 'FontFace', 'fonts', 'Notification',
    'cookieStore', 'storageBuckets', 'postMessage', 'onmessage', 'Request', 'Response', 'serviceWorker', 'RTCPeerConnection', 'RTCDataChannel',
    'webkitRequestFileSystem', 'webkitRequestFileSystemSync', 'requestFileSystem', 'FileSystemHandle', 'FileSystemFileHandle', 'StorageManager',
    'reportError', 'requestAnimationFrame', 'close']) scrub(k);

  const PARAMS = ['onStart', 'onTick', 'onJoin', 'onLeave', 'onChat', 'onClick', 'onBlockClick', 'onStep', 'onRespawn', 'onDeath',
    'tp', 'give', 'clear', 'title', 'msg', 'actionbar', 'setblock', 'fill', 'blockAt', 'spawn', 'setTeam', 'teamOf', 'teamPlayers',
    'win', 'endGame', 'heal', 'damage', 'kill', 'setSpawn', 'setScore', 'addScore', 'getScore', 'board', 'status', 'sound', 'burst',
    'setTime', 'setRule', 'speed', 'fly', 'after', 'every', 'cancel', 'players', 'player', 'random', 'vars', 'here', 'log',
    'addBot', 'bots', 'spawnVehicle', 'removeVehicles', 'onUse', 'onBreak', 'onPlace', 'onMobDeath'];

  let W = null, N = null;
  const H = { start: [], tick: [], join: [], leave: [], chat: [], blockClick: [], step: [], respawn: [], death: [], use: [], break: [], place: [], mobDeath: [] };
  const clicks = new Map();
  const scripts = new Map();
  let out = [], logs = [], errs = [];
  let cur = null, lastAt = null, tickN = 0, timerSeq = 1;
  const timers = new Map();
  const vars = {};
  const P = new Map();
  let gone = new Map();

  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[\s_\-'.]/g, '');
  const lineOf = (e) => { const m = /<anonymous>:(\d+):(\d+)/.exec(String((e && e.stack) || '')); return m ? Math.max(1, Number(m[1]) - 2) : null; };
  function report(key, e) {
    const s = scripts.get(key);
    let msg = String((e && e.message) || e);
    const nd = /^(\w+) is not defined$/.exec(msg);
    if (nd && (nd[1] === 'p' || nd[1] === 'player' || nd[1] === 'killer')) msg += ` - "${nd[1]}" only exists inside a handler like onJoin((${nd[1]}) => { ... }). Put this line between its { and }.`;
    else if (nd) msg += ' - check the spelling, or define it first with let.';
    errs.push({ k: key, line: lineOf(e), msg: msg.slice(0, 300) });
    if (s && ++s.errors >= 25 && !s.off) { s.off = true; errs.push({ k: key, line: null, msg: 'This command block made too many errors and was switched off. Fix it and test again.' }); }
  }
  function call(key, fn, args) {
    const s = scripts.get(key);
    if (!s || s.off) return;
    if (key !== lastAt) { lastAt = key; post({ t: 'at', k: key }); }
    const prev = cur;
    cur = key;
    try { fn.apply(null, args); } catch (e) { report(key, e); }
    cur = prev;
  }

  // ---- checking arguments
  const num = (v, what) => { const n = Number(v); if (!Number.isFinite(n)) throw new TypeError(`${what} should be a number, got ${String(v)}`); return n; };
  const int = (v, what) => Math.floor(num(v, what));
  const text = (v, max) => String(v == null ? '' : v).slice(0, max);
  function pid(p) {
    if (p instanceof Player) return p.id;
    if (typeof p === 'string') {
      if (P.has(p)) return p;
      const n = p.toLowerCase();
      for (const x of P.values()) if (x.name.toLowerCase() === n) return x.id;
    }
    throw new TypeError(`No such player: ${String(p && p.name || p)}`);
  }
  const target = (p) => (p == null || p === 'all' || p === '@a' ? null : pid(p));
  function blockId(b) {
    if (typeof b === 'number' && Number.isInteger(b) && b >= 0 && b < 65536 && N.blockName[b] != null) return b;
    const s = String(b == null ? '' : b);
    if (N.blocks[norm(s)] != null) return N.blocks[norm(s)];   // whole name first: mod blocks are "modid:key"
    const [base, f] = s.split(':');
    const id = N.blocks[norm(base)];
    if (id == null) throw new TypeError(`Unknown block "${s}"`);
    if (f != null) {
      const k = N.blocks[`${norm(base)}:${Number(f)}`];
      if (k == null) throw new TypeError(`"${base}" has no facing ${f}`);
      return k;
    }
    return id;
  }
  function itemId(i) {
    const s = String(i == null ? '' : i);
    if (/^block:\d+$/.test(s)) return s;
    const id = N.items[norm(s)];
    if (!id) throw new TypeError(`Unknown item "${s}"`);
    return id;
  }
  function teamIndex(t) {
    if (t == null || t === 'none' || t === -1) return -1;
    if (typeof t === 'number' && t >= 0 && t < N.teams.length) return Math.floor(t);
    const k = N.teams.indexOf(String(t).toLowerCase());
    if (k < 0) throw new TypeError(`Unknown team "${String(t)}" (teams: ${N.teams.join(', ')})`);
    return k;
  }
  // Mods in endless worlds (Survival) have no world copy: W.free, and blocks
  // the script set or was told about live in a sparse map instead.
  const idx = (x, y, z) => (W.free ? `${x},${y},${z}` : (y * W.sz + z) * W.sx + x);
  const inW = (x, y, z) => (W.free ? y >= 0 && y < W.sy : x >= 0 && y >= 0 && z >= 0 && x < W.sx && y < W.sy && z < W.sz);
  const wget = (k) => (W.free ? (W.m.get(k) ?? 0) : W.d[k]);
  const wset = (k, id) => { if (W.free) { if (W.m.size > 200000) W.m.clear(); W.m.set(k, id); } else W.d[k] = id; };

  // ---- players
  class Player {
    constructor(id) { this.id = id; this.name = ''; this.x = 0; this.y = 0; this.z = 0; this.yaw = 0; this.team = null; this.hp = 20; this.maxHp = 20; this.alive = true; this.held = null; this.score = 0; this.kills = 0; this.deaths = 0; this.onGround = true; this.isBot = false; }
    tp(x, y, z, yaw) { A.tp(this, x, y, z, yaw); }
    give(item, n) { A.give(this, item, n); }
    clear() { A.clear(this); }
    title(main, sub, sec, color) { A.title(this, main, sub, sec, color); }
    msg(t) { A.msg(this, t); }
    actionbar(t, sec) { A.actionbar(this, t, sec); }
    heal(n) { A.heal(this, n); }
    damage(n) { A.damage(this, n); }
    kill() { A.kill(this); }
    setTeam(t) { A.setTeam(this, t); }
    setSpawn(x, y, z, yaw) { A.setSpawn(this, x, y, z, yaw); }
    setScore(n) { A.setScore(this, n); }
    addScore(n) { A.addScore(this, n); }
    speed(m) { A.speed(this, m); }
    fly(on) { A.fly(this, on); }
    canBuild(on = true) { A.canBuild(this, on); }
    canBreak(on = true) { A.canBreak(this, on); }
    botDo(what) { A.botDo(this, what); }
    botGoto(x, y, z) { A.botGoto(this, x, y, z); }
    win(t) { A.win(this, t); }
    get pos() { return { x: this.x, y: this.y, z: this.z }; }
    get block() { return A.blockAt(Math.floor(this.x), Math.floor(this.y - 0.1), Math.floor(this.z)); }
    toString() { return this.name; }
  }
  const getP = (id) => P.get(id) || gone.get(id) || null;

  // ---- the API
  const A = {
    tp(p, x, y, z, yaw) { out.push(['tp', pid(p), num(x, 'x'), num(y, 'y'), num(z, 'z'), yaw == null ? null : num(yaw, 'yaw')]); },
    give(p, item, n = 1) { out.push(['give', pid(p), itemId(item), Math.max(1, Math.min(999, int(n, 'count')))]); },
    clear(p) { out.push(['clear', pid(p)]); },
    title(p, main, sub = '', sec = 3, color = '#ffffff') { if (arguments.length < 2) { main = p; p = null; } out.push(['title', target(p), text(main, 80), text(sub, 160), Math.max(0.5, Math.min(20, num(sec, 'seconds'))), text(color, 24)]); },
    msg(p, t) { if (arguments.length < 2) { t = p; p = null; } out.push(['msg', target(p), text(t, 240)]); },
    actionbar(p, t, sec = 2) { if (arguments.length < 2) { t = p; p = null; } out.push(['action', target(p), text(t, 160), Math.max(0.5, Math.min(20, num(sec, 'seconds')))]); },
    setblock(x, y, z, b) {
      const X = int(x, 'x'), Y = int(y, 'y'), Z = int(z, 'z'), id = blockId(b);
      if (!inW(X, Y, Z)) return;
      wset(idx(X, Y, Z), id);
      out.push(['set', X, Y, Z, id]);
    },
    fill(x1, y1, z1, x2, y2, z2, b) {
      const c = [int(x1, 'x1'), int(y1, 'y1'), int(z1, 'z1'), int(x2, 'x2'), int(y2, 'y2'), int(z2, 'z2')];
      const id = blockId(b);
      const BIG = 1e9;
      const lo = [W.free ? Math.min(c[0], c[3]) : Math.max(0, Math.min(c[0], c[3])), Math.max(0, Math.min(c[1], c[4])), W.free ? Math.min(c[2], c[5]) : Math.max(0, Math.min(c[2], c[5]))];
      const hi = [Math.min(W.free ? BIG : W.sx - 1, Math.max(c[0], c[3])), Math.min(W.sy - 1, Math.max(c[1], c[4])), Math.min(W.free ? BIG : W.sz - 1, Math.max(c[2], c[5]))];
      if (lo[0] > hi[0] || lo[1] > hi[1] || lo[2] > hi[2]) return;
      const vol = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1);
      if (vol > 32768) throw new RangeError(`fill is too big (${vol} blocks, the most is 32768)`);
      for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (let x = lo[0]; x <= hi[0]; x++) wset(idx(x, y, z), id);
      out.push(['fill', lo[0], lo[1], lo[2], hi[0], hi[1], hi[2], id]);
    },
    blockAt(x, y, z) { const X = int(x, 'x'), Y = int(y, 'y'), Z = int(z, 'z'); return inW(X, Y, Z) ? (N.blockName[wget(idx(X, Y, Z))] || 'air') : 'air'; },
    // Vehicles (game/vehicles.js): 'car', 'supercar', 'pickup', 'van', 'truck', 'offroader', 'motorbike', 'boat', 'heli', 'plane'.
    spawnVehicle(kind, x, y, z, yaw = 0) {
      const k = String(kind).toLowerCase();
      if (!N.vehicles.includes(k)) throw new TypeError(`Unknown vehicle "${String(kind)}" (try: ${N.vehicles.join(', ')})`);
      out.push(['vspawn', k, num(x, 'x'), num(y, 'y'), num(z, 'z'), num(yaw, 'yaw')]);
    },
    removeVehicles(x, y, z, r) {
      if (x === undefined) { out.push(['vclear']); return; }
      out.push(['vclear', num(x, 'x'), num(y, 'y'), num(z, 'z'), num(r ?? 8, 'radius')]);
    },
    spawn(kind, x, y, z) {
      const k = String(kind).toLowerCase();
      if (!N.mobs.includes(k)) throw new TypeError(`Unknown mob "${String(kind)}" (try: ${N.mobs.slice(0, 8).join(', ')}...)`);
      out.push(['spawn', k, num(x, 'x'), num(y, 'y'), num(z, 'z')]);
    },
    setTeam(p, t) { const id = pid(p), k = teamIndex(t); const pl = P.get(id); if (pl) pl.team = k < 0 ? null : N.teams[k]; out.push(['team', id, k]); },
    teamOf(p) { const pl = getP(pid(p)); return pl ? pl.team : null; },
    teamPlayers(t) { const k = teamIndex(t); return [...P.values()].filter((p) => p.team === (k < 0 ? null : N.teams[k])); },
    win(who, t = '') {
      if (Array.isArray(who)) out.push(['win', { p: who.map(pid) }, text(t, 140)]);
      else if (who instanceof Player || (typeof who === 'string' && (P.has(who) || [...P.values()].some((x) => x.name.toLowerCase() === who.toLowerCase())))) out.push(['win', { p: [pid(who)] }, text(t, 140)]);
      else out.push(['win', { team: teamIndex(who) }, text(t, 140)]);
    },
    endGame(t = '') { out.push(['end', text(t, 140)]); },
    heal(p, n = 20) { out.push(['heal', pid(p), Math.max(0, num(n, 'amount'))]); },
    damage(p, n) { out.push(['damage', pid(p), Math.max(0, num(n, 'amount'))]); },
    kill(p) { out.push(['kill', pid(p)]); },
    setSpawn(p, x, y, z, yaw) { out.push(['spawnpt', pid(p), num(x, 'x'), num(y, 'y'), num(z, 'z'), yaw == null ? null : num(yaw, 'yaw')]); },
    setScore(p, n) { const id = pid(p), v = Math.round(num(n, 'score')); const pl = P.get(id); if (pl) pl.score = v; out.push(['score', id, v]); },
    addScore(p, n = 1) { const id = pid(p); const pl = P.get(id); A.setScore(id, (pl ? pl.score : 0) + num(n, 'amount')); },
    getScore(p) { const pl = getP(pid(p)); return pl ? pl.score : 0; },
    board(title) { out.push(['board', title == null || title === false ? null : text(title, 40)]); },
    status(t) { out.push(['status', t == null ? '' : text(t, 140)]); },
    sound(name, x, y, z) { out.push(['sound', String(name), x == null ? null : [num(x, 'x'), num(y, 'y'), num(z, 'z')]]); },
    burst(x, y, z, color = '#ffd23f', n = 16) { out.push(['burst', num(x, 'x'), num(y, 'y'), num(z, 'z'), text(color, 24), Math.max(1, Math.min(80, int(n, 'count')))]); },
    setTime(t) { out.push(['time', typeof t === 'number' ? t : String(t)]); },
    setRule(name, value) { out.push(['rule', String(name), value]); },
    speed(p, m = 1) { out.push(['speed', pid(p), Math.max(0.2, Math.min(3, num(m, 'speed')))]); },
    fly(p, on = true) { out.push(['fly', pid(p), !!on]); },
    canBuild(p, on = true) { out.push(['perm', pid(p), 'build', !!on]); },
    canBreak(p, on = true) { out.push(['perm', pid(p), 'break', !!on]); },
    botDo(p, what) {
      const w = String(what).toLowerCase();
      if (!['fight', 'follow', 'wander', 'idle', 'flee'].includes(w)) throw new TypeError(`botDo: use 'fight', 'follow', 'wander', 'flee' or 'idle' (not "${String(what)}")`);
      out.push(['botdo', pid(p), w]);
    },
    botGoto(p, x, y, z) { out.push(['botgoto', pid(p), num(x, 'x'), num(y, 'y'), num(z, 'z')]); },
    addBot(name = '', what = null) { out.push(['addbot', text(name, 16), what == null ? null : String(what).toLowerCase()]); },
    bots() { return [...P.values()].filter((p) => p.isBot); },
    after(sec, fn) {
      if (typeof fn !== 'function') throw new TypeError('after(seconds, function) needs a function');
      if (timers.size > 400) throw new RangeError('Too many timers');
      const id = timerSeq++;
      timers.set(id, { k: cur, fn, at: tickN + Math.max(1, Math.round(num(sec, 'seconds') * 20)), every: 0 });
      return id;
    },
    every(sec, fn) {
      if (typeof fn !== 'function') throw new TypeError('every(seconds, function) needs a function');
      if (timers.size > 400) throw new RangeError('Too many timers');
      const id = timerSeq++;
      const step = Math.max(1, Math.round(num(sec, 'seconds') * 20));
      timers.set(id, { k: cur, fn, at: tickN + step, every: step });
      return id;
    },
    cancel(id) { timers.delete(id); },
    players() { return [...P.values()]; },
    player(q) { if (q instanceof Player) return q; const s = String(q).toLowerCase(); return P.get(q) || [...P.values()].find((p) => p.name.toLowerCase() === s) || [...P.values()].find((p) => p.name.toLowerCase().startsWith(s)) || null; },
    random(a, b) {
      if (Array.isArray(a)) return a[Math.floor(Math.random() * a.length)];
      if (a == null) return Math.random();
      if (b == null) { b = a; a = 0; }
      return Math.floor(num(a, 'min') + Math.random() * (num(b, 'max') - num(a, 'min') + 1));
    },
    log(...a) { logs.push({ k: cur, text: a.map((v) => (typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })())).join(' ').slice(0, 300) }); },
  };
  // Tick-based timers stand in for the browser's.
  replace('setTimeout', (fn, ms = 0) => A.after(Math.max(0.05, Number(ms) / 1000 || 0.05), fn));
  replace('setInterval', (fn, ms = 50) => A.every(Math.max(0.05, Number(ms) / 1000 || 0.05), fn));
  replace('clearTimeout', (id) => A.cancel(id));
  replace('clearInterval', (id) => A.cancel(id));

  function modReg(list, name, key) {
    return (a, b) => {
      const fn = typeof a === 'function' ? a : b, only = typeof a === 'function' ? null : norm(a);
      if (typeof fn !== 'function') throw new TypeError(`${name}(...) needs a function, e.g. ${name}((p, what) => { })`);
      list.push({ k: key, fn, only });
    };
  }

  function apiFor(key, sc) {
    const reg = (list, name) => (fn) => { if (typeof fn !== 'function') throw new TypeError(`${name}(...) needs a function`); list.push({ k: key, fn }); };
    const own = {
      onStart: reg(H.start, 'onStart'), onTick: reg(H.tick, 'onTick'), onJoin: reg(H.join, 'onJoin'), onLeave: reg(H.leave, 'onLeave'),
      onChat: reg(H.chat, 'onChat'), onBlockClick: reg(H.blockClick, 'onBlockClick'), onStep: reg(H.step, 'onStep'),
      onRespawn: reg(H.respawn, 'onRespawn'), onDeath: reg(H.death, 'onDeath'),
      // Mod hooks: onUse(fn) or onUse('modid:item', fn); the same for
      // onBreak / onPlace (a block name) and onMobDeath (a mob kind).
      onUse: modReg(H.use, 'onUse', key), onBreak: modReg(H.break, 'onBreak', key), onPlace: modReg(H.place, 'onPlace', key), onMobDeath: modReg(H.mobDeath, 'onMobDeath', key),
      onClick: (fn) => { if (typeof fn !== 'function') throw new TypeError('onClick(...) needs a function'); if (!clicks.has(key)) clicks.set(key, []); clicks.get(key).push(fn); },
      vars, here: Object.freeze({ x: sc.x, y: sc.y, z: sc.z }),
    };
    return PARAMS.map((n) => (n in own ? own[n] : A[n]));
  }

  function compile(sc) {
    const code = String(sc.code || '');
    if (/\bimport\b/.test(code)) throw new SyntaxError('"import" is not allowed in command blocks');
    return RealFunction(...PARAMS, code);
  }

  // After compiling: nothing can turn text into code any more.
  function lockEval() {
    const no = function () { throw new Error('Making code from text is turned off in command blocks'); };
    for (const C of [Function, (async function () {}).constructor, (function* () {}).constructor, (async function* () {}).constructor]) {
      try { Object.defineProperty(C.prototype, 'constructor', { value: no, writable: false, configurable: false }); } catch (e) { /* locked */ }
    }
    for (const k of ['eval', 'Function']) replace(k, no);
  }

  function updatePlayers(list) {
    const next = new Map();
    for (const r of list) {
      const p = P.get(r[0]) || new Player(r[0]);
      p.name = r[1]; p.x = r[2]; p.y = r[3]; p.z = r[4]; p.yaw = r[5];
      p.team = r[6] >= 0 ? N.teams[r[6]] : null; p.hp = r[7]; p.maxHp = r[8]; p.alive = !!r[9]; p.held = r[10];
      p.score = r[11]; p.kills = r[12]; p.deaths = r[13]; p.onGround = !!r[14]; p.isBot = !!r[15];
      next.set(p.id, p);
    }
    gone = new Map();
    for (const [id, p] of P) if (!next.has(id)) gone.set(id, p);
    P.clear();
    for (const [id, p] of next) P.set(id, p);
  }

  function each(list, args) { for (const h of list.slice()) call(h.k, h.fn, args); }
  function dispatch(ev) {
    const [name, a, b, c, d, e] = ev;
    const p = typeof a === 'string' ? getP(a) : null;
    switch (name) {
      case 'start': each(H.start, []); break;
      case 'join': if (p) each(H.join, [p]); break;
      case 'leave': if (p) each(H.leave, [p]); break;
      case 'chat': if (p) each(H.chat, [p, String(b)]); break;
      case 'blockClick': if (p) each(H.blockClick, [p, b, c, d, e]); break;
      case 'step': if (p) each(H.step, [p, b, c, d, e]); break;
      case 'respawn': if (p) each(H.respawn, [p]); break;
      case 'death': if (p) each(H.death, [p, b ? getP(b) : null, c || '']); break;
      // Mod events: [name, playerId|null, what, x, y, z]
      case 'use': case 'break': case 'place': case 'mobDeath': {
        const what = String(b == null ? '' : b);
        for (const h of H[name].slice()) if (!h.only || h.only === norm(what)) call(h.k, h.fn, name === 'use' ? [p, what] : name === 'mobDeath' ? [what, c, d, e, p] : [p, c, d, e, what]);
        if (name !== 'use' && name !== 'mobDeath' && typeof c === 'number') { const k = idx(c, d, e); if (inW(c, d, e)) wset(k, name === 'break' ? 0 : (N.blocks[norm(what)] || 0)); }
        break;
      }
      case 'click': { const who = getP(b); const fns = clicks.get(a); if (who && fns) for (const fn of fns.slice()) call(a, fn, [who]); break; }
      default: break;
    }
  }

  function runTimers() {
    for (const [id, t] of [...timers]) {
      if (t.at > tickN || !timers.has(id)) continue;
      if (t.every) t.at += t.every; else timers.delete(id);
      call(t.k, t.fn, []);
    }
  }

  function flush(t) { post({ t, n: tickN, a: out, logs, errs }); out = []; logs = []; errs = []; lastAt = null; }

  listen('message', (e) => {
    const m = e.data;
    if (m.t === 'init') {
      W = m.free ? { free: true, sx: 0, sy: m.sy, sz: 0, m: new Map() } : { sx: m.sx, sy: m.sy, sz: m.sz, d: new Uint16Array(m.data) };
      N = m.names;
      tickN = m.n | 0;
      const ready = [];
      for (const sc of m.scripts) {
        scripts.set(sc.key, { name: sc.name, errors: 0, off: false });
        try { ready.push([sc, compile(sc)]); } catch (err) {
          errs.push({ k: sc.key, line: null, msg: `${err && err.name === 'SyntaxError' ? 'Syntax error' : 'Error'}: ${err && err.message}` });
          scripts.get(sc.key).off = true;
        }
      }
      lockEval();
      for (const [sc, fn] of ready) call(sc.key, fn, apiFor(sc.key, sc));
      flush('ready');
      return;
    }
    if (m.t === 'tick') {
      tickN = m.n;
      for (const [x, y, z, id] of m.blk) if (inW(x, y, z)) wset(idx(x, y, z), id);
      updatePlayers(m.p);
      for (const ev of m.ev) dispatch(ev);
      each(H.tick, []);
      runTimers();
      flush('out');
    }
  });
}

// ------------------------------------------------------------ the host side

// Runs one game's command blocks. o: { onError({k,line,msg}), onLog({k,text}),
// onWin(actors, text, team), onEnd(text), onState() }.
export class ScriptHost {
  constructor(game, o = {}) {
    this.g = game;
    this.o = o;
    this.worker = null;
    this.events = [];
    this.blk = [];
    this.busy = false;
    this.dead = false;
    this.applying = false;
    this.seq = 0;
    this.status = '';
    this.boardTitle = null;
    this.scoresUsed = false;
    this.mobs = new Set();
    this.scriptNames = new Map();
  }

  async start(scripts) {
    for (const s of scripts) this.scriptNames.set(s.key, s.name);
    let mobs = [];
    try { mobs = Object.keys((await import('./mobs.js')).MOBS); } catch (e) { console.warn('[cmd] mob list', e); }
    if (this.dead) return;
    this.mobs = new Set(mobs);
    let vehicles = [];
    try { vehicles = (await import('./vehicles.js')).VEHICLE_KINDS; } catch (e) { console.warn('[cmd] vehicle list', e); }
    const names = nameTables();
    const url = URL.createObjectURL(new Blob([`(${sandboxMain.toString()})();`], { type: 'text/javascript' }));
    this.url = url;
    const w = new Worker(url);
    this.worker = w;
    w.onmessage = (e) => this.onMessage(e.data);
    w.onerror = (e) => { e.preventDefault?.(); this.fail(`The script engine stopped: ${e.message || 'unknown error'}`); };
    const world = this.g.world;
    const free = !world.data || !world.sx;   // endless world (mods in Survival): no copy
    const data = free ? new Uint16Array(0) : world.data.slice();
    w.postMessage({ t: 'init', n: this.g.tickN, scripts, free, sx: world.sx, sy: world.sy, sz: world.sz, data: data.buffer,
      names: { blocks: names.blocks, blockName: names.blockName, items: names.items, teams: names.teams, mobs, vehicles } }, [data.buffer]);
    this.busy = true;
    this.sentAt = performance.now();
  }

  event(...ev) { if (!this.dead) this.events.push(ev); }
  blockChanged(x, y, z, id) { if (!this.applying && !this.dead && this.worker) this.blk.push([x, y, z, id]); }

  // Once per game tick (host).
  tick() {
    if (!this.worker || this.dead) return;
    if (this.busy) { this.watch(); return; }
    const g = this.g, p = [];
    for (const a of g.actors.values()) {
      if (!a.human && a.kind !== 'bot') continue;
      const q = a.body.pos;
      p.push([a.id, a.name, +q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2), +a.yaw.toFixed(2), a.team ?? -1, Math.ceil(a.hp), a.maxHp, a.alive && !a.spectator ? 1 : 0,
        g.heldOf?.(a) ?? null, a.score | 0, a.kills | 0, a.deaths | 0, a.body.onGround ? 1 : 0, a.kind === 'bot' ? 1 : 0]);
    }
    if (this.blk.length > 20000) this.blk = [];   // a huge change: the worker keeps its copy, rare
    this.worker.postMessage({ t: 'tick', n: g.tickN, p, ev: this.events, blk: this.blk });
    this.events = [];
    this.blk = [];
    this.busy = true;
    this.sentAt = performance.now();
  }

  // A reply late by seconds means a script is stuck. Starting the engine can
  // be slow on a busy computer, so it gets longer. Two checks in a row (with
  // time for waiting messages to arrive in between) before giving up.
  watch() {
    const limit = this.seq === 0 ? 20000 : 6000;
    if (this.stuckTimer || performance.now() - this.sentAt < limit) return;
    const seq = this.seq;
    const check = (n) => {
      this.stuckTimer = setTimeout(() => {
        this.stuckTimer = null;
        if (this.dead || !this.busy || seq !== this.seq || performance.now() - this.sentAt < limit) return;
        if (n < 2) { check(n + 1); return; }
        const name = this.scriptNames.get(this.at);
        this.fail(`${name ? `"${name}"` : 'A script'} ran for too long and every command block was stopped. Is there a loop that never ends?`, this.at);
      }, 1000);
    };
    check(0);
  }

  fail(msg, key = null) {
    if (this.dead) return;
    this.o.onError?.({ k: key, line: null, msg, fatal: true });
    this.stop();
  }

  stop() {
    this.dead = true;
    clearTimeout(this.stuckTimer);
    try { this.worker?.terminate(); } catch { /* gone */ }
    this.worker = null;
    if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
  }

  onMessage(m) {
    if (this.dead || !m) return;
    if (m.t === 'at') { this.at = m.k; return; }
    if (m.t !== 'ready' && m.t !== 'out') return;
    this.busy = false;
    this.seq++;
    for (const e of m.errs ?? []) this.o.onError?.(e);
    for (const l of m.logs ?? []) this.o.onLog?.(l);
    if (m.a?.length) this.apply(m.a);
  }

  actor(id) { const a = this.g.actors.get(id); return a && (a.human || a.kind === 'bot') ? a : null; }

  apply(list) {
    const g = this.g;
    const changed = [];
    this.applying = true;
    try {
      let n = 0;
      for (const act of list) {
        if (++n > MAX_ACTIONS) { this.o.onError?.({ k: null, line: null, msg: `More than ${MAX_ACTIONS} actions in one tick: the rest were skipped` }); break; }
        try { this.run(act, changed); } catch (e) { console.warn('[cmd] action failed', act?.[0], e); }
        if (g.state === 'ended' || this.dead) break;
      }
    } finally { this.applying = false; }
    if (changed.length) this.sendBlocks(changed);
  }

  sendBlocks(list) {
    const g = this.g;
    if (g.role !== 'host' || !g.net) return;
    for (let i = 0; i < list.length; i += 2800) g.net.broadcast({ t: 'cgblk', b: list.slice(i, i + 2800) });
  }

  run(act, changed) {
    const g = this.g, w = g.world;
    const [op] = act;
    const fin = (v) => Number.isFinite(v);
    switch (op) {
      case 'tp': {
        const a = this.actor(act[1]);
        const [x, y, z, yaw] = act.slice(2);
        if (!a || ![x, y, z].every(fin)) return;
        a.body.vel.x = a.body.vel.y = a.body.vel.z = 0;
        g.teleport(a, Math.max(-50, Math.min(w.sx + 50, x)), Math.max(-20, Math.min(w.sy + 60, y)), Math.max(-50, Math.min(w.sz + 50, z)), fin(yaw) ? yaw : null);
        return;
      }
      case 'give': {
        const a = this.actor(act[1]);
        if (!a || !this.o.validItem?.(act[2])) return;
        g.give(a, act[2], Math.max(1, Math.min(999, act[3] | 0)));
        return;
      }
      case 'clear': { const a = this.actor(act[1]); if (a) g.clearInventory(a); return; }
      case 'title': {
        const a = act[1] == null ? null : this.actor(act[1]);
        if (act[1] != null && !a) return;
        g.title(a, String(act[2]), esc(act[3]), Math.max(0.5, Math.min(20, +act[4] || 3)), safeColor(act[5]));
        return;
      }
      case 'msg': {
        const html = `<span class="cb-say">${esc(act[2])}</span>`;
        if (act[1] == null) g.systemChat(html);
        else { const a = this.actor(act[1]); if (a) g.tell(a, html); }
        return;
      }
      case 'action': {
        const a = act[1] == null ? null : this.actor(act[1]);
        if (act[1] != null && !a) return;
        g.action(a, esc(act[2]), Math.max(0.5, Math.min(20, +act[3] || 2)));
        return;
      }
      case 'set': {
        const [, x, y, z, id] = act;
        if (!w.inBounds(x, y, z) || !BLOCKS[id]) return;
        if (w.get(x, y, z) === id) return;
        w.set(x, y, z, id, false);
        changed.push(x, y, z, id);
        return;
      }
      case 'fill': {
        const [, x0, y0, z0, x1, y1, z1, id] = act;
        if (![x0, y0, z0, x1, y1, z1].every(Number.isInteger) || !BLOCKS[id]) return;
        if ((Math.abs(x1 - x0) + 1) * (Math.abs(y1 - y0) + 1) * (Math.abs(z1 - z0) + 1) > MAX_FILL) return;
        this.o.fill?.(x0, y0, z0, x1, y1, z1, id);
        return;
      }
      case 'spawn': {
        const [, kind, x, y, z] = act;
        if (!this.mobs.has(kind) || ![x, y, z].every(fin)) return;
        let live = 0;
        for (const a of g.actors.values()) if (a.mob && a.alive) live++;
        if (live >= MAX_MOBS) return;
        try { g.spawnMob(kind, x, y, z); } catch (e) { console.warn('[cmd] spawn', kind, e); }
        return;
      }
      case 'vspawn': {
        const [, kind, x, y, z, yaw] = act;
        if (!g.veh || ![x, y, z].every(fin) || g.veh.list.size >= 40) return;
        g.veh.spawn(kind, x, y, z, fin(yaw) ? yaw : 0);
        return;
      }
      case 'vclear': {
        if (!g.veh) return;
        const [, x, y, z, rad] = act;
        for (const v of [...g.veh.list.values()]) if (x === undefined || Math.hypot(v.x - x, v.y - y, v.z - z) <= rad) g.veh.remove(v);
        return;
      }
      case 'team': {
        const a = this.actor(act[1]);
        if (!a) return;
        a.team = act[2] >= 0 && act[2] < TEAMS.length ? act[2] : -1;
        g.updateActor(a);
        return;
      }
      case 'win': {
        const who = act[1] ?? {};
        let winners = [], team = null;
        if (Array.isArray(who.p)) winners = who.p.map((id) => this.actor(id)).filter(Boolean);
        else if (Number.isInteger(who.team) && who.team >= 0) { team = who.team; winners = [...g.actors.values()].filter((a) => a.human && a.team === team); }
        this.o.onWin?.(winners, String(act[2] ?? ''), team);
        return;
      }
      case 'end': this.o.onEnd?.(String(act[1] ?? '')); return;
      case 'heal': { const a = this.actor(act[1]); if (a && fin(act[2])) g.heal(a, act[2]); return; }
      case 'damage': { const a = this.actor(act[1]); if (a && fin(act[2]) && act[2] > 0) g.damage(a, act[2], 'script'); return; }
      case 'kill': { const a = this.actor(act[1]); if (a?.alive) g.damage(a, 10000, 'script'); return; }
      case 'spawnpt': {
        const a = this.actor(act[1]);
        const [x, y, z, yaw] = act.slice(2);
        if (a && [x, y, z].every(fin)) a.data.cgSpawn = { x, y, z, yaw: fin(yaw) ? yaw : null };
        return;
      }
      case 'score': { const a = this.actor(act[1]); if (a && fin(act[2])) { a.score = Math.round(act[2]); this.scoresUsed = true; } return; }
      case 'board': this.boardTitle = act[1] == null ? null : String(act[1]); this.scoresUsed = act[1] != null || this.scoresUsed; return;
      case 'status': this.status = String(act[1] ?? ''); return;
      case 'sound': {
        if (!SOUNDS.has(act[1])) return;
        const at = Array.isArray(act[2]) && act[2].every(fin) ? { x: act[2][0], y: act[2][1], z: act[2][2] } : null;
        g.fxAll(at ? { k: 'sound', name: act[1], at, r: 32 } : { k: 'sound', name: act[1] });
        return;
      }
      case 'burst': {
        const [, x, y, z, color, n] = act;
        if (![x, y, z].every(fin)) return;
        g.fxAll({ k: 'burst', x, y, z, rgb: rgbOf(color), n: Math.max(1, Math.min(80, n | 0)), o: { spread: 0.6, speed: 4 } });
        return;
      }
      case 'time': {
        const v = typeof act[1] === 'number' ? act[1] : TIMES[String(act[1]).toLowerCase()];
        if (fin(v)) g.setTime(((v % 1) + 1) % 1);
        return;
      }
      case 'rule': {
        const [, name, value] = act;
        if (RULES.has(name)) this.o.setRule?.(name, value);
        return;
      }
      case 'speed': { const a = this.actor(act[1]); if (a && fin(act[2])) { a.speedMul = Math.max(0.2, Math.min(3, act[2])); g.syncMe?.(a); } return; }
      case 'perm': {
        const a = this.actor(act[1]);
        if (!a || (act[2] !== 'build' && act[2] !== 'break')) return;
        (a.data.scriptPerm ??= {})[act[2]] = !!act[3];
        return;
      }
      case 'botdo': { const a = this.actor(act[1]); if (a?.brain) { a.data.cgDo = String(act[2]); a.data.cgGoto = null; } return; }
      case 'botgoto': { const a = this.actor(act[1]); if (a?.brain && [act[2], act[3], act[4]].every(fin)) a.data.cgGoto = { x: act[2], y: act[3], z: act[4] }; return; }
      case 'addbot': this.o.addBot?.(act[1] || null, act[2]); return;
      case 'fly': {
        const a = this.actor(act[1]);
        if (!a) return;
        g.setPlayerRules(a, { fly: !!act[2] });
        if (!act[2] && a === g.me) { a.body.flying = false; a.body.canFly = false; }
        return;
      }
      default: break;
    }
  }
}

function safeColor(c) {
  const s = String(c ?? '').trim();
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return s;
  const named = { red: '#ff4b4b', blue: '#3f7bff', green: '#4fd65a', yellow: '#ffd23f', gold: '#ffd23f', aqua: '#3fe0e0', white: '#ffffff', pink: '#ff7ad9', gray: '#8a8f9c', orange: '#ff9a3f', purple: '#b06bff' };
  return named[s.toLowerCase()] ?? '#ffffff';
}
function rgbOf(c) {
  const h = safeColor(c).slice(1);
  const f = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6);
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}

// ------------------------------------------------------------ help for the editor

export const DEFAULT_SCRIPT = `// This command block runs when your game is played.
// Right-click it while making the game to change it.
// Press G, then TEST, to try it out.

onJoin((p) => {
  p.title('Welcome!', 'Have fun, ' + p.name, 3, '#ffd23f');
});
`;

// Shown in the editor beside the code. snippet = what a click inserts.
export const API_DOCS = [
  { group: 'Events', items: [
    ['onStart(() => { })', 'The game begins.', 'onStart(() => {\n  \n});\n'],
    ['onJoin((p) => { })', 'A player joins (everyone gets this when the game starts).', 'onJoin((p) => {\n  \n});\n'],
    ['onTick(() => { })', '20 times every second.', 'onTick(() => {\n  \n});\n'],
    ['onStep((p, x, y, z, block) => { })', 'A player steps onto a block, e.g. block === \'finish\'.', "onStep((p, x, y, z, block) => {\n  if (block === 'finish') win(p);\n});\n"],
    ['onClick((p) => { })', 'Someone right-clicks THIS command block (make a button).', 'onClick((p) => {\n  \n});\n'],
    ['onBlockClick((p, x, y, z, block) => { })', 'Someone right-clicks any block.', 'onBlockClick((p, x, y, z, block) => {\n  \n});\n'],
    ['onChat((p, text) => { })', 'Someone says something in chat.', 'onChat((p, text) => {\n  \n});\n'],
    ['onDeath((p, killer) => { })', 'A player is knocked out (killer can be null).', 'onDeath((p, killer) => {\n  \n});\n'],
    ['onRespawn((p) => { })', 'A player comes back after being knocked out.', 'onRespawn((p) => {\n  \n});\n'],
    ['onLeave((p) => { })', 'A player leaves.', 'onLeave((p) => {\n  \n});\n'],
  ] },
  { group: 'Players', items: [
    ['p.title(text, sub, seconds, color)', 'Big text in the middle of one screen. title(null, ...) shows everyone.', "p.title('Go!', 'Good luck', 2, '#5bd23c');\n"],
    ['p.msg(text)', 'A chat message to one player. msg(text) tells everyone.', "p.msg('Hello ' + p.name);\n"],
    ['p.actionbar(text)', 'Small text above the hotbar. actionbar(text) for all.', "p.actionbar('Keep going!');\n"],
    ['p.give(item, count)', "Items like 'diamond_sword', 'bread', 'stone' or 'Jump Pad'.", "p.give('wood_sword', 1);\n"],
    ['p.clear()', 'Empty their inventory.', 'p.clear();\n'],
    ['p.tp(x, y, z, yaw)', 'Teleport. yaw turns them (0 = north).', 'p.tp(here.x + 0.5, here.y + 2, here.z + 0.5);\n'],
    ['p.setSpawn(x, y, z)', 'Where they come back after a fall or knock-out (checkpoints).', 'p.setSpawn(x + 0.5, y + 1, z + 0.5);\n'],
    ['p.setTeam(team)', "'red', 'blue', 'green', 'yellow', 'aqua', 'white', 'pink', 'gray' or null.", "p.setTeam('red');\n"],
    ['p.setScore(n) / p.addScore(n)', 'Scores show on the side board.', 'p.addScore(1);\n'],
    ['p.heal(n) / p.damage(n) / p.kill()', 'Health is 20.', 'p.heal(20);\n'],
    ['p.speed(x) / p.fly(true)', 'Walk speed (0.2 to 3) and flying.', 'p.speed(1.5);\n'],
    ['p.name  p.x  p.y  p.z  p.team  p.score  p.alive  p.held  p.isBot', 'What you can read about a player.', ''],
    ['players() / player(name)', 'Everyone in the game, or one player.', 'for (const p of players()) {\n  \n}\n'],
    ['p.canBuild(on) / p.canBreak(on)', 'Let this player place / break blocks or not (false = not allowed).', 'p.canBuild(false);\np.canBreak(false);\n'],
  ] },
  { group: 'Bots', items: [
    ['addBot(name, what)', 'Add a bot player. what: fight, follow, wander, flee or idle.', "addBot('Guard', 'fight');\n"],
    ['bots()', 'Every bot in the game (p.isBot is true for them).', 'for (const b of bots()) {\n  b.botDo(\'follow\');\n}\n'],
    ['p.botDo(what)', "Change what a bot does: 'fight', 'follow', 'wander', 'flee', 'idle'.", "p.botDo('wander');\n"],
    ['p.botGoto(x, y, z)', 'Send a bot somewhere (it walks there, then stays).', 'p.botGoto(64, 11, 70);\n'],
  ] },
  { group: 'World', items: [
    ['setblock(x, y, z, block)', "Place a block ('air' removes).", "setblock(here.x, here.y + 1, here.z, 'gold_block');\n"],
    ['fill(x1, y1, z1, x2, y2, z2, block)', 'Fill a box (up to 32768 blocks).', "fill(here.x - 2, here.y + 1, here.z - 2, here.x + 2, here.y + 1, here.z + 2, 'glass');\n"],
    ['blockAt(x, y, z)', "The block's name there, e.g. 'stone' or 'air'.", "if (blockAt(x, y, z) === 'air') {\n  \n}\n"],
    ['spawn(mob, x, y, z)', "Creatures: 'zombie', 'skeleton', 'spider', 'cow', 'raptor'...", "spawn('zombie', here.x + 0.5, here.y + 1, here.z + 0.5);\n"],
    ['spawnVehicle(kind, x, y, z, yaw)', "Park a vehicle: 'car', 'supercar', 'pickup', 'van', 'truck', 'offroader', 'motorbike', 'boat', 'heli', 'plane'.", "spawnVehicle('car', here.x + 0.5, here.y + 1, here.z + 3);\n"],
    ['removeVehicles(x, y, z, radius)', 'Remove vehicles near a spot (no arguments: every vehicle).', 'removeVehicles(here.x, here.y, here.z, 10);\n'],
    ['burst(x, y, z, color, count)', 'A puff of coloured particles.', "burst(here.x + 0.5, here.y + 1.5, here.z + 0.5, '#ffd23f', 30);\n"],
    ['here', 'Where this command block is: here.x, here.y, here.z.', ''],
  ] },
  { group: 'Game', items: [
    ['win(player | team | [players], text)', 'Ends the game: they win, everyone else loses.', "win(p, p.name + ' wins!');\n"],
    ['endGame(text)', 'Ends the game with no winner.', "endGame('Time is up!');\n"],
    ['status(text)', 'The bar at the top of everyone\'s screen.', "status('Reach the top!');\n"],
    ['board(title)', 'Show the score board with this title.', "board('Points');\n"],
    ['sound(name)', 'ding, coin, levelup, win, lose, pop, go, boom, whoosh, splash, roar, tick...', "sound('ding');\n"],
    ['setTime(t)', "'day', 'sunset', 'night' or 0 to 1.", "setTime('night');\n"],
    ['setRule(name, value)', 'pvp, build, breakBlocks, fall, respawn (seconds, or false), fly.', "setRule('pvp', true);\n"],
  ] },
  { group: 'Timers and memory', items: [
    ['after(seconds, () => { })', 'Do something once, later.', 'after(3, () => {\n  \n});\n'],
    ['every(seconds, () => { })', 'Do something again and again. Returns an id.', 'every(1, () => {\n  \n});\n'],
    ['cancel(id)', 'Stop a timer.', 'cancel(id);\n'],
    ['vars', 'Shared by every command block: vars.round = 1', 'vars.round = 1;\n'],
    ['random(a, b) / random(list)', 'A whole number from a to b, or a random pick.', 'random(1, 6)'],
    ['log(...)', 'Print to the chat while testing.', "log('here!', p.name);\n"],
  ] },
];

export const EXAMPLES = [
  { name: 'Welcome and a kit', code: `onJoin((p) => {
  p.title('Welcome!', 'Grab your gear', 3, '#ffd23f');
  p.give('stone_sword', 1);
  p.give('bread', 8);
  p.give('stone', 32);
});
` },
  { name: 'Checkpoints and a finish', code: `const reached = {};

onStep((p, x, y, z, block) => {
  if (block === 'checkpoint') {
    const key = p.id + ':' + x + ',' + z;
    if (!reached[key]) {
      reached[key] = true;
      p.setSpawn(x + 0.5, y + 1, z + 0.5);
      p.actionbar('Checkpoint!');
      sound('ding');
    }
  }
  if (block === 'finish') win(p, p.name + ' made it first!');
});
` },
  { name: 'Countdown timer', code: `let left = 120;

onStart(() => {
  every(1, () => {
    left--;
    status('Time left: ' + left);
    if (left === 10) title(null, '10 seconds!', '', 1.5, '#ff4b4b');
    if (left <= 0) endGame('Time is up!');
  });
});
` },
  { name: 'Button that opens a door', code: `// Right-click this command block to open the wall in front of it.
let open = false;

onClick((p) => {
  open = !open;
  fill(here.x + 1, here.y, here.z - 1, here.x + 1, here.y + 2, here.z + 1, open ? 'air' : 'stone_tiles');
  sound(open ? 'whoosh' : 'click');
});
` },
  { name: 'Red vs Blue teams', code: `let n = 0;

onJoin((p) => {
  const team = n++ % 2 === 0 ? 'red' : 'blue';
  p.setTeam(team);
  p.title('Team ' + team, 'Fight for your team!', 3, team === 'red' ? '#ff4b4b' : '#3f7bff');
  p.give('wood_sword', 1);
});

onDeath((p, killer) => {
  if (killer) killer.addScore(1);
  if (killer && killer.score >= 10) win(killer.team, 'Team ' + killer.team + ' wins!');
});
` },
  { name: 'Chat commands', code: `onChat((p, text) => {
  if (text === '!top') p.tp(here.x + 0.5, 50, here.z + 0.5);
  if (text === '!heal') p.heal(20);
});
` },
];

// ------------------------------------------------------------ syntax check (main thread, never runs the code)

// { line, msg } for the first syntax error, or null. Only parses: a Function
// that is never called. The line is found by growing prefixes of the code.
export function syntaxCheck(code) {
  const tryParse = (src) => { try { new Function(...API_NAMES, src); return null; } catch (e) { return e instanceof SyntaxError ? e.message : null; } };
  if (/\bimport\b/.test(code)) {
    const line = code.split('\n').findIndex((l) => /\bimport\b/.test(l)) + 1;
    return { line, msg: '"import" is not allowed in command blocks' };
  }
  const full = tryParse(code);
  if (!full) return null;
  const lines = code.split('\n');
  // A missing } or ) only shows at the very end.
  if (/end of input/i.test(full)) {
    let last = lines.length;
    while (last > 1 && !lines[last - 1].trim()) last--;
    return { line: last, msg: `${full} (a } or ) is missing somewhere above)` };
  }
  let line = null;
  for (let i = 1; i <= Math.min(lines.length, 600); i++) {
    if (tryParse(lines.slice(0, i).join('\n')) === full) { line = i; break; }
  }
  return { line, msg: full };
}

// ------------------------------------------------------------ highlighting

const KEYWORDS = 'const|let|var|function|return|if|else|for|while|do|break|continue|new|of|in|typeof|instanceof|switch|case|default|true|false|null|undefined|this|try|catch|finally|throw|async|await';
const HL = new RegExp(`(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$))|('(?:\\\\.|[^'\\\\\\n])*'?|"(?:\\\\.|[^"\\\\\\n])*"?|\`(?:\\\\.|[^\`\\\\])*\`?)|\\b(\\d+(?:\\.\\d+)?)\\b|\\b(${KEYWORDS})\\b|\\b(${API_NAMES.join('|')})\\b|(\\.\\s*[A-Za-z_$][\\w$]*(?=\\s*\\())`, 'g');
export function highlight(code) {
  let out = '', last = 0;
  HL.lastIndex = 0;
  for (let m = HL.exec(code); m; m = HL.exec(code)) {
    if (m[0] === '') { HL.lastIndex++; continue; }
    out += esc(code.slice(last, m.index));
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : m[4] ? 'k' : m[5] ? 'a' : 'm';
    out += `<i class="hl-${cls}">${esc(m[0])}</i>`;
    last = m.index + m[0].length;
  }
  return `${out + esc(code.slice(last))}\n`;
}

// ------------------------------------------------------------ the editor panel

// Opens over the game. o: { key, name, code, pos: {x,y,z}, errors: [{line,msg}],
// onSave({ name, code }), onTest({ name, code }), onClose() }.
// Returns { close(), setErrors(list) }.
export function openCodeEditor(game, o) {
  const root = game.ctx.root;
  root.querySelector('.cb-editor')?.remove();
  const el = document.createElement('div');
  el.className = 'cb-editor';
  const names = nameTables();
  const refHTML = API_DOCS.map((g, gi) => `<div class="cb-group"><div class="cb-gtitle">${esc(g.group)}</div>${g.items.map(([sig, desc, snip], i) =>
    `<button class="cb-api ${snip ? '' : 'info'}" data-snip="${gi}:${i}" title="${snip ? 'Click to insert' : ''}"><code>${esc(sig)}</code><span>${esc(desc)}</span></button>`).join('')}</div>`).join('');
  const exHTML = EXAMPLES.map((e, i) => `<button class="cb-ex" data-ex="${i}">${esc(e.name)}</button>`).join('');
  el.innerHTML = `<div class="cb-card" role="dialog" aria-label="Command block editor">
    <div class="cb-head">
      <div class="cb-badge"><i></i></div>
      <div class="cb-titles">
        <input class="cb-name" maxlength="32" spellcheck="false" value="${esc(o.name)}" aria-label="Command block name">
        <span class="cb-pos">Command Block · x ${o.pos.x} · y ${o.pos.y} · z ${o.pos.z}</span>
      </div>
      <div class="cb-tabs">
        <button class="cb-tab on" data-tab="api">Help</button>
        <button class="cb-tab" data-tab="ex">Examples</button>
        <button class="cb-tab" data-tab="names">Names</button>
      </div>
      <button class="cb-x" data-cb="close" title="Save and close (Esc)">${ICON.close}</button>
    </div>
    <div class="cb-main">
      <div class="cb-code">
        <div class="cb-gutter" aria-hidden="true"></div>
        <div class="cb-area">
          <pre class="cb-hl" aria-hidden="true"></pre>
          <textarea class="cb-ta" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off" aria-label="Script"></textarea>
        </div>
      </div>
      <aside class="cb-side">
        <div class="cb-pane" data-pane="api">${refHTML}</div>
        <div class="cb-pane hidden" data-pane="ex"><p class="cb-note">Click one to put it in this command block (it replaces the code; Ctrl+Z undoes).</p>${exHTML}</div>
        <div class="cb-pane hidden" data-pane="names">
          <input class="cb-find" placeholder="Find a block, item or mob…" spellcheck="false">
          <div class="cb-names"></div>
        </div>
      </aside>
    </div>
    <div class="cb-out" aria-live="polite"></div>
    <div class="cb-foot">
      <span class="cb-hint"><kbd>Ctrl</kbd>+<kbd>S</kbd> save · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> run · <kbd>Tab</kbd> indents · <kbd>Esc</kbd> close</span>
      <button class="btn btn-wood cb-btn" data-cb="close">CLOSE</button>
      <button class="btn btn-blue cb-btn" data-cb="save">SAVE</button>
      <button class="btn btn-green cb-btn" data-cb="test" title="Save, then play the game right here (G stops)">SAVE &amp; RUN</button>
    </div>
  </div>`;
  root.appendChild(el);
  const ta = el.querySelector('.cb-ta'), hl = el.querySelector('.cb-hl'), gut = el.querySelector('.cb-gutter'), outEl = el.querySelector('.cb-out');
  const nameIn = el.querySelector('.cb-name');
  ta.value = o.code ?? '';
  let errors = o.errors ?? [];
  let syntax = null;
  let saved = ta.value;
  let saveFlash = 0;

  const renderOut = () => {
    const rows = [];
    if (syntax) rows.push(`<div class="cb-line err"><b>Syntax${syntax.line ? ` · line ${syntax.line}` : ''}</b> ${esc(syntax.msg)}</div>`);
    for (const e of errors.slice(-4)) rows.push(`<div class="cb-line err"><b>Last test${e.line ? ` · line ${e.line}` : ''}</b> ${esc(e.msg)}</div>`);
    if (!rows.length) rows.push(`<div class="cb-line ok">${saveFlash ? 'Saved.' : 'No problems found.'} ${ta.value === saved ? '' : '<i>Unsaved changes</i>'}</div>`);
    outEl.innerHTML = rows.join('');
  };
  const paint = () => {
    hl.innerHTML = highlight(ta.value);
    const n = ta.value.split('\n').length;
    const bad = new Set([syntax?.line, ...errors.map((e) => e.line)].filter(Boolean));
    let g = '';
    for (let i = 1; i <= n; i++) g += `<div class="${bad.has(i) ? 'bad' : ''}">${i}</div>`;
    gut.innerHTML = g;
    sync();
  };
  const sync = () => { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; gut.scrollTop = ta.scrollTop; };
  let checkT = 0;
  const check = () => { clearTimeout(checkT); checkT = setTimeout(() => { syntax = syntaxCheck(ta.value); paint(); renderOut(); }, 300); };

  const insert = (text) => {
    ta.focus();
    const s = ta.selectionStart, e = ta.selectionEnd;
    // Snippets that are whole statements start on their own line.
    const before = ta.value.slice(0, s);
    const pre = text.includes('\n') && before && !before.endsWith('\n') ? '\n' : '';
    const indent = (before.split('\n').pop().match(/^\s*/) ?? [''])[0];
    const body = (pre + text).replace(/\n(?=.)/g, `\n${indent}`);
    ta.setRangeText(body, s, e, 'end');
    ta.dispatchEvent(new Event('input'));
  };
  const save = () => {
    o.onSave?.({ name: nameIn.value.trim() || o.name, code: ta.value });
    saved = ta.value;
    saveFlash = 1;
    renderOut();
    setTimeout(() => { saveFlash = 0; renderOut(); }, 1500);
  };
  let closed = false;
  const close = (how) => {
    if (closed) return;
    closed = true;
    if (ta.value !== saved || nameIn.value.trim() !== o.name) o.onSave?.({ name: nameIn.value.trim() || o.name, code: ta.value });
    window.removeEventListener('keydown', onKey, true);
    clearTimeout(checkT);
    el.remove();
    o.onClose?.(how);
  };
  // Shortcuts work wherever the focus is; plain typing inside the panel stops
  // at the panel so it never reaches the game (WASD, E, T, numbers...).
  const onKey = (e) => {
    if (closed) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close('esc'); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopImmediatePropagation(); save(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); save(); close('test'); o.onTest?.(); }
  };
  window.addEventListener('keydown', onKey, true);
  el.addEventListener('keydown', (e) => e.stopPropagation());
  el.addEventListener('keyup', (e) => e.stopPropagation());

  ta.addEventListener('input', () => { paint(); renderOut(); check(); });
  ta.addEventListener('scroll', sync);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd;
      if (s !== en && ta.value.slice(s, en).includes('\n')) {
        // Indent or unindent every selected line.
        const start = ta.value.lastIndexOf('\n', s - 1) + 1;
        const block = ta.value.slice(start, en);
        const next = e.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^/gm, '  ');
        ta.setRangeText(next, start, en, 'select');
      } else if (e.shiftKey) {
        const start = ta.value.lastIndexOf('\n', s - 1) + 1;
        const lead = ta.value.slice(start, start + 2).match(/^ {1,2}/)?.[0].length ?? 0;
        if (lead) ta.setRangeText('', start, start + lead, 'end');
      } else ta.setRangeText('  ', s, en, 'end');
      ta.dispatchEvent(new Event('input'));
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      // Keep the indent, one more after an opening bracket.
      e.preventDefault();
      const s = ta.selectionStart;
      const line = ta.value.slice(ta.value.lastIndexOf('\n', s - 1) + 1, s);
      let ind = line.match(/^\s*/)[0];
      if (/[{([]\s*$/.test(line)) ind += '  ';
      ta.setRangeText(`\n${ind}`, s, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
    } else if (e.key === '}' && /^\s+$/.test(ta.value.slice(ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, ta.selectionStart))) {
      e.preventDefault();
      const s = ta.selectionStart, start = ta.value.lastIndexOf('\n', s - 1) + 1;
      const ind = ta.value.slice(start, s);
      ta.setRangeText(`${ind.slice(0, Math.max(0, ind.length - 2))}}`, start, s, 'end');
      ta.dispatchEvent(new Event('input'));
    }
  });

  const findIn = el.querySelector('.cb-find'), namesBox = el.querySelector('.cb-names');
  let mobList = [];
  import('./mobs.js').then((m) => { mobList = Object.keys(m.MOBS); renderNames(); }).catch(() => {});
  const renderNames = () => {
    const q = norm(findIn.value);
    const blocks = names.blockName.map((n, id) => (n && id && !n.includes(':') && BLOCKS[id]?.tiles ? n : null)).filter(Boolean);
    const pick = (list) => list.filter((n) => !q || norm(n).includes(q)).slice(0, 80);
    const chips = (list, cls) => list.map((n) => `<button class="cb-chip ${cls}" data-name="${esc(n)}">${esc(n)}</button>`).join('');
    namesBox.innerHTML = `<div class="cb-gtitle">Blocks</div>${chips(pick(blocks), 'b') || '<i class="cb-none">none</i>'}
      <div class="cb-gtitle">Items</div>${chips(pick(names.itemList), 'i') || '<i class="cb-none">none</i>'}
      <div class="cb-gtitle">Mobs</div>${chips(pick(mobList), 'm') || '<i class="cb-none">none</i>'}`;
  };
  findIn.addEventListener('input', renderNames);
  renderNames();

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cb]');
    if (b) { const k = b.dataset.cb; if (k === 'save') save(); else if (k === 'close') close('button'); else if (k === 'test') { save(); close('test'); o.onTest?.(); } return; }
    const t = e.target.closest('[data-tab]');
    if (t) {
      el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === t));
      el.querySelectorAll('[data-pane]').forEach((x) => x.classList.toggle('hidden', x.dataset.pane !== t.dataset.tab));
      if (t.dataset.tab === 'names') findIn.focus();
      return;
    }
    const s = e.target.closest('[data-snip]');
    if (s) { const [gi, i] = s.dataset.snip.split(':').map(Number); const snip = API_DOCS[gi].items[i][2]; if (snip) insert(snip); return; }
    const x = e.target.closest('[data-ex]');
    if (x) { ta.focus(); ta.select(); document.execCommand?.('insertText', false, EXAMPLES[Number(x.dataset.ex)].code) || (ta.value = EXAMPLES[Number(x.dataset.ex)].code); ta.dispatchEvent(new Event('input')); return; }
    const n = e.target.closest('[data-name]');
    if (n) insert(`'${n.dataset.name}'`);
  });
  el.addEventListener('mousedown', (e) => e.stopPropagation());

  syntax = syntaxCheck(ta.value);
  paint();
  renderOut();
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 30);
  return {
    close,
    setErrors(list) { errors = list ?? []; paint(); renderOut(); },
    get open() { return !closed; },
  };
}
