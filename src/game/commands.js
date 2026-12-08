// Chat commands (run on the host). Who may use what:
//  - everyone: /help /players /me /msg /kill (yourself) /spawn
//  - the room owner (host) of a private room, and everyone in creative/custom
//    worlds: all commands
import { EVENTS, currentEvent, setEventOverride } from '../events.js';
import { getItem, ITEMS } from '../engine/game/items.js';
import { B, BLOCKS } from '../engine/world/blocks.js';
import { MOBS } from './mobs.js';
import { esc } from './hud.js';

const OPEN = new Set(['help', 'players', 'me', 'msg', 'kill', 'spawn', 'ai']);
// Room controls: only the owner (or a player they /op), even in modes where
// everyone may use the other commands.
const OWNER = new Set(['kick', 'ban', 'unban', 'build', 'break', 'lock', 'unlock', 'allow', 'deny', 'pardon', 'op', 'deop', 'pvp', 'perms']);
const perms = (g) => (g.perms ??= { build: true, break: true, allow: new Set(), deny: new Set() });
const onOff = (v) => (/^(on|true|yes|1|allow)$/i.test(v ?? '') ? true : /^(off|false|no|0|deny)$/i.test(v ?? '') ? false : null);
function permSwitch(g, a, kind, v, label) {
  const on = onOff(v);
  if (on === null) return g.tell(a, `Use /${kind} on or /${kind} off (now ${perms(g)[kind] === false ? 'off' : 'on'})`);
  perms(g)[kind] = on;
  g.systemChat(`<b>${esc(a.name)}</b> turned ${label} <b>${on ? 'ON' : 'OFF'}</b> for everyone`);
}

function itemId(name) {
  if (!name) return null;
  const n = name.toLowerCase();
  if (ITEMS[n]) return n;
  if (n.startsWith('block:') && getItem(n)) return n;
  const key = Object.keys(B).find((k) => k.toLowerCase() === n || k.toLowerCase().replace(/_/g, '') === n.replace(/_/g, ''));
  if (key && BLOCKS[B[key]]?.tiles) return `block:${B[key]}`;
  const byName = Object.values(ITEMS).find((i) => i.name.toLowerCase().replace(/ /g, '_') === n);
  if (byName) return byName.id;
  const blk = BLOCKS.find((b) => b && b.name.toLowerCase().replace(/ /g, '_') === n);
  return blk ? `block:${blk.id}` : null;
}

function findPlayer(g, name, self) {
  if (!name || name === '@s') return self;
  const n = name.toLowerCase();
  return [...g.actors.values()].find((a) => a.name.toLowerCase() === n) ?? [...g.actors.values()].find((a) => a.name.toLowerCase().startsWith(n));
}

const coord = (v, base) => (v?.startsWith('~') ? base + (Number(v.slice(1)) || 0) : Number(v));

export const COMMANDS = {
  // Seasonal events (src/events.js): preview one on this computer.
  event: { args: '<id|off|auto>', desc: 'Preview a seasonal event', run(g, a, [id]) {
    if (a !== g.me) return g.tell(a, 'Event previews only change your own screen: use /event on your computer');
    const ids = EVENTS.map((e) => e.id);
    const v = (id ?? '').toLowerCase();
    if (!v) return g.tell(a, `Event: <b>${esc(currentEvent()?.name ?? 'none')}</b>. Use /event ${ids.join(' | ')} | newyear | off | auto`);
    if (v !== 'off' && v !== 'auto' && v !== 'newyear' && !ids.includes(v)) return g.tell(a, `No event ${esc(v)}. Try ${ids.join(', ')}`);
    setEventOverride(v === 'auto' ? '' : v === 'newyear' ? 'winter-newyear' : v);
    g.tell(a, `Event preview: <b>${esc(currentEvent()?.name ?? 'none')}</b>. The hub and the next game show it.`);
  } },
  help: { args: '', desc: 'List commands', run(g, a) {
    const ok = Object.entries(COMMANDS).filter(([k, c]) => !c.hidden && allowed(g, a, k));
    g.tell(a, ok.map(([k, c]) => `<b>/${k}</b> ${esc(c.args)} <i>${c.desc}</i>`).join('<br>'));
  } },
  players: { args: '', desc: 'Who is here', run(g, a) {
    g.tell(a, [...g.actors.values()].filter((x) => x.kind !== 'mob').map((x) => `${esc(x.name)}${x.kind === 'bot' ? ' (bot)' : ''}`).join(', '));
  } },
  me: { args: '<action>', desc: 'Emote', run(g, a, args) { g.systemChat(`* ${esc(a.name)} ${esc(args.join(' '))}`); } },
  msg: { args: '<player> <text>', desc: 'Private message', run(g, a, [who, ...rest]) {
    const t = findPlayer(g, who, a);
    if (!t) return g.tell(a, 'No such player');
    g.tell(t, `<i>${esc(a.name)} whispers:</i> ${esc(rest.join(' '))}`);
    g.tell(a, `<i>to ${esc(t.name)}:</i> ${esc(rest.join(' '))}`);
  } },
  trust: { args: '<player>', desc: 'Let a player build in your claimed areas', run(g, a, [who]) {
    const mine = (g.data?.claims ?? []).filter((c) => c.owner === a.name);
    if (!mine.length) return g.tell(a, 'You have no claimed areas (place a Claim Banner)');
    if (!who) return g.tell(a, 'Usage: /trust <player>');
    for (const c of mine) { c.trust ??= []; if (!c.trust.includes(who)) c.trust.push(who); }
    g.tell(a, `${esc(who)} can now build in your claims`);
  } },
  untrust: { args: '<player>', desc: 'Stop a player building in your claims', run(g, a, [who]) {
    for (const c of (g.data?.claims ?? []).filter((x) => x.owner === a.name)) c.trust = (c.trust ?? []).filter((n) => n !== who);
    g.tell(a, `${esc(who ?? '')} can no longer build in your claims`);
  } },
  kill: { args: '[player|mobs|all]', desc: 'Kill (yourself unless owner); mobs = every mob, all = every mob and bot', run(g, a, [who]) {
    if ((who === 'mobs' || who === 'all') && allowed(g, a, 'tp')) {
      let n = 0;
      for (const o of [...g.actors.values()]) if (o.alive && o !== a && (o.mob || (who === 'all' && o.kind === 'bot'))) { g.damage(o, 10000, 'command'); n++; }
      return g.tell(a, `Removed ${n} ${who === 'mobs' ? 'mobs' : 'mobs and bots'}`);
    }
    const t = who && allowed(g, a, 'tp') ? findPlayer(g, who, a) : a;
    if (t) { g.damage(t, 1000, 'command'); if (t !== a) g.tell(a, `Killed ${esc(t.name)}`); }
  } },
  spawn: { args: '', desc: 'Back to spawn', run(g, a) { const s = g.mode.spawnPoint?.(g, a) ?? g.lobbySpawn(); g.teleport(a, s.x, s.y, s.z); g.tell(a, 'Back at spawn'); } },
  tp: { args: '<player> | <x> <y> <z> | <player> <target>', desc: 'Teleport', run(g, a, args) {
    if (args.length >= 3) {
      const who = args.length === 4 ? findPlayer(g, args[0], a) : a;
      const [x, y, z] = args.slice(-3).map((v, i) => coord(v, [who.pos.x, who.pos.y, who.pos.z][i]));
      if ([x, y, z].some(Number.isNaN)) return g.tell(a, 'Bad coordinates');
      g.teleport(who, x, y, z);
      return g.tell(a, `Teleported ${who === a ? '' : esc(who.name) + ' '}to ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`);
    }
    const [p1, p2] = args;
    const src = p2 ? findPlayer(g, p1, a) : a, dst = findPlayer(g, p2 ?? p1, a);
    if (!src || !dst) return g.tell(a, 'No such player');
    g.teleport(src, dst.pos.x, dst.pos.y, dst.pos.z);
    g.tell(a, `Teleported ${src === a ? 'you' : esc(src.name)} to ${esc(dst.name)}`);
  } },
  give: { args: '<item> [count] [player]', desc: 'Admin: give items (to you, or a player)', run(g, a, [name, count, who]) {
    if (!isAdmin(g, a)) return g.tell(a, 'This command needs the admin code: type <b>/admin</b> followed by the code');
    const id = itemId(name);
    if (!id) return g.tell(a, `Unknown item "${esc(name ?? '')}"`);
    const t = findPlayer(g, who, a) ?? a;
    g.give(t, id, Math.max(1, Math.min(999, Number(count) || 1)));
    g.tell(a, `Gave ${Number(count) || 1} ${esc(getItem(id).name)} to ${esc(t.name)}`);
  } },
  clear: { args: '[player]', desc: 'Empty inventory', run(g, a, [who]) { const t = findPlayer(g, who, a) ?? a; g.clearInventory(t); g.tell(a, `Cleared ${t === a ? 'your' : esc(t.name) + "'s"} inventory`); } },
  heal: { args: '[player]', desc: 'Full health', run(g, a, [who]) { const t = findPlayer(g, who, a) ?? a; g.heal(t, 1000); t.food = 20; g.tell(a, `Healed ${t === a ? 'you' : esc(t.name)}`); } },
  admin: { args: '<code>', desc: 'Unlock admin commands (/gamemode, /give) with the admin code', run(g, a, args) {
    checkAdmin(args.join('')).then((ok) => {
      if (ok) { a.data.admin = true; if (a === g.me) adminOk = true; }
      g.tell(a, ok ? 'Admin code accepted · /gamemode and /give unlocked' : 'Wrong admin code');
    });
  } },
  gamemode: { args: '<survival|creative|spectator> [player]', desc: 'Admin: change game mode (yours, or a player\'s)', run(g, a, [m, who]) {
    if (!isAdmin(g, a)) return g.tell(a, 'This command needs the admin code: type <b>/admin</b> followed by the code');
    const mode = { s: 'survival', c: 'creative', sp: 'spectator', 0: 'survival', 1: 'creative', 3: 'spectator' }[m] ?? m;
    if (!['survival', 'creative', 'spectator'].includes(mode)) return g.tell(a, 'Use /gamemode survival, creative or spectator, then a player name if you like');
    const t = who ? findPlayer(g, who, null) : a;
    if (!t) return g.tell(a, `No player called "${esc(who)}"`);
    if (mode === 'spectator') { g.setSpectator(t, true); }
    else {
      if (t.spectator) g.respawn(t, { x: t.pos.x, y: t.pos.y, z: t.pos.z });
      const c = mode === 'creative';
      t.data.creative = c; t.data.infinite = c; t.data.godMode = c;   // creative: no damage, no hunger, every block
      if (c) { t.hp = t.maxHp; t.food = 20; import('../modes/creative.js').then((cm) => { g.creativePalette = cm.creativePalette; }).catch(() => {}); }
      // The full set, so it also works inside the Creative world (whose own rules
      // hide hearts and turn off fall damage) and inside Survival.
      g.setPlayerRules(t, c
        ? { fly: true, instantBreak: true, infiniteBlocks: true, fall: false, noHealth: true, hunger: false }
        : { fly: false, instantBreak: false, infiniteBlocks: false, fall: true, noHealth: false, hunger: true, regen: true });
      if (!c) { t.food = t.food || 20; t.saturation = t.saturation ?? 5; }
      g.syncMe?.(t);
    }
    g.tell(a, `Game mode: <b>${esc(mode)}</b>${t !== a ? ` for <b>${esc(t.name)}</b>` : ''}`);
    if (t !== a) g.tell(t, `Your game mode is now <b>${esc(mode)}</b>`);
  } },
  fly: { args: '', desc: 'Toggle flying', run(g, a) { const on = !a.data.fly; a.data.fly = on; g.setPlayerRules(a, { fly: on }); g.tell(a, on ? 'You can fly (double-tap Space)' : 'Flying off'); } },
  // Modes with a day clock (Survival, Dino) keep the time in data.tod and would undo setTime.
  time: { args: '<day|noon|night|0-1>', desc: 'Set time of day', run(g, a, [v]) { const t = { day: 0.3, noon: 0.5, sunset: 0.73, night: 0.9, midnight: 0 }[v] ?? Number(v); if (Number.isNaN(t)) return g.tell(a, 'Use /time day, noon, sunset, night or a number 0-1'); const f = ((t % 1) + 1) % 1; if (typeof g.data?.tod === 'number') g.data.tod = f; g.setTime(f); g.tell(a, `Time set to ${esc(v)}`); } },
  summon: { args: '<mob> [count]', desc: 'Spawn mobs', run(g, a, [kind, n]) {
    if (!MOBS[kind]) return g.tell(a, `Mobs: ${Object.keys(MOBS).join(', ')}`);
    const c = Math.min(20, Number(n) || 1);
    for (let i = 0; i < c; i++) g.spawnMob(kind, a.pos.x + (Math.random() - 0.5) * 4, a.pos.y + 1, a.pos.z - 3 + (Math.random() - 0.5) * 2);
    g.tell(a, `Summoned ${c} ${esc(MOBS[kind].name ?? kind)}`);
  } },
  setblock: { args: '<x> <y> <z> <block>', desc: 'Place a block', run(g, a, [x, y, z, b]) {
    const id = itemId(b);
    if (!id?.startsWith('block:')) return g.tell(a, 'Unknown block');
    g.world.set(coord(x, a.pos.x) | 0, coord(y, a.pos.y) | 0, coord(z, a.pos.z) | 0, Number(id.slice(6)), true);
    g.broadcastBlock?.(coord(x, a.pos.x) | 0, coord(y, a.pos.y) | 0, coord(z, a.pos.z) | 0);
    g.tell(a, `Placed ${esc(b)} at ${coord(x, a.pos.x) | 0} ${coord(y, a.pos.y) | 0} ${coord(z, a.pos.z) | 0}`);
  } },
  fill: { args: '<x1> <y1> <z1> <x2> <y2> <z2> <block>', desc: 'Fill a box (max 32k)', run(g, a, args) {
    const p = args.slice(0, 6).map((v, i) => coord(v, [a.pos.x, a.pos.y, a.pos.z][i % 3]) | 0);
    const id = itemId(args[6]);
    if (!id?.startsWith('block:') && args[6] !== 'air') return g.tell(a, 'Unknown block');
    const bid = args[6] === 'air' ? 0 : Number(id.slice(6));
    const [x0, x1] = [Math.min(p[0], p[3]), Math.max(p[0], p[3])], [y0, y1] = [Math.min(p[1], p[4]), Math.max(p[1], p[4])], [z0, z1] = [Math.min(p[2], p[5]), Math.max(p[2], p[5])];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 32768) return g.tell(a, 'Too big');
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { g.world.set(x, y, z, bid, true); g.broadcastBlock?.(x, y, z); }
    g.tell(a, `Filled ${(x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1)} blocks with ${esc(args[6])}`);
  } },
  replace: { args: '<x1> <y1> <z1> <x2> <y2> <z2> <from> <to>', desc: 'Swap one block for another in a box (max 32k)', run(g, a, args) {
    const p = args.slice(0, 6).map((v, i) => coord(v, [a.pos.x, a.pos.y, a.pos.z][i % 3]) | 0);
    const idOf = (n) => (n === 'air' ? 0 : itemId(n)?.startsWith('block:') ? Number(itemId(n).slice(6)) : null);
    const from = idOf(args[6]), to = idOf(args[7]);
    if (from == null || to == null) return g.tell(a, 'Use /replace x1 y1 z1 x2 y2 z2 <from block> <to block> (~ means where you are)');
    const [x0, x1] = [Math.min(p[0], p[3]), Math.max(p[0], p[3])], [y0, y1] = [Math.min(p[1], p[4]), Math.max(p[1], p[4])], [z0, z1] = [Math.min(p[2], p[5]), Math.max(p[2], p[5])];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 32768) return g.tell(a, 'Too big');
    let n = 0;
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (g.world.get(x, y, z) === from) { g.world.set(x, y, z, to, true); g.broadcastBlock?.(x, y, z); n++; }
    g.tell(a, `Replaced ${n} blocks`);
  } },
  day: { args: '', desc: 'Make it day', run(g, a) { COMMANDS.time.run(g, a, ['day']); } },
  night: { args: '', desc: 'Make it night', run(g, a) { COMMANDS.time.run(g, a, ['night']); } },
  weather: { args: '<clear|rain|snow|storm>', desc: 'Change the weather', run(g, a, [v]) {
    const w = (v ?? '').toLowerCase();
    if (!['clear', 'rain', 'snow', 'storm'].includes(w)) return g.tell(a, 'Use /weather clear, rain, snow or storm');
    if (g.fxAll) g.fxAll({ k: 'weather', w }); else setWeather(g, w);   // everyone sees it (runtime fx -> setWeather)
    g.systemChat?.(`Weather: <b>${w}</b>`) ?? g.tell(a, `Weather: ${w}`);
  } },
  effect: { args: '<speed|strength|regen|jump|fire_res|clear> [seconds] [level] [player]', desc: 'Give an effect', run(g, a, [e, sec, lv, who]) {
    const t = who ? findPlayer(g, who, null) : a;
    if (!t) return g.tell(a, 'No such player');
    if (e === 'clear') { t.effects = {}; return g.tell(a, `Cleared effects on ${esc(t.name)}`); }
    if (!['speed', 'strength', 'regen', 'jump', 'fire_res', 'slow', 'levitation'].includes(e)) return g.tell(a, 'Effects: speed, strength, regen, jump, fire_res, slow, levitation, clear');
    g.addEffect?.(t, e, Math.round((Number(sec) || 30) * 20), Math.max(1, Math.min(5, Number(lv) || 1)));
    g.tell(a, `Gave ${esc(t.name)} ${e} for ${Number(sec) || 30}s`);
  } },
  say: { args: '<message>', desc: 'Announce a message to everyone', run(g, a, args) { if (!args.length) return; g.systemChat?.(`<b>[${esc(a.name)}]</b> ${esc(args.join(' '))}`); } },
  pos: { args: '', desc: 'Show where you are', run(g, a) { g.tell(a, `You are at <b>${Math.floor(a.pos.x)} ${Math.floor(a.pos.y)} ${Math.floor(a.pos.z)}</b>`); } },
  speed: { args: '<0.5-3>', desc: 'Walk speed', run(g, a, [v]) { a.speedMul = Math.max(0.2, Math.min(3, Number(v) || 1)); g.syncMe?.(a); g.tell(a, `Walk speed x${a.speedMul}`); } },
  title: { args: '<text>', desc: 'Show a title to everyone', run(g, a, args) { g.title(null, args.join(' ')); } },
  kick: { args: '<player> [reason]', desc: 'Host: remove a player from the room', run(g, a, [who, ...why]) {
    const t = findPlayer(g, who, null); if (!t || t === a || t.kind === 'mob') return g.tell(a, 'No such player');
    g.kick(t, why.join(' '));
  } },
  ban: { args: '<player> [reason]', desc: 'Host: kick a player and keep them out', run(g, a, [who, ...why]) {
    const t = findPlayer(g, who, null); if (!t || t === a || t.kind === 'mob') return g.tell(a, 'No such player');
    g.kick(t, why.join(' '), true);
  } },
  unban: { args: '<player>', desc: 'Host: let a banned player join again', run(g, a, [who]) {
    const n = [...(g.bans ?? [])].find((x) => x.toLowerCase() === String(who).toLowerCase());
    if (!n) return g.tell(a, 'That player is not banned');
    g.bans.delete(n); g.tell(a, `${esc(n)} can join again`);
  } },
  build: { args: '<on|off>', desc: 'Host: can other players place blocks', run(g, a, [v]) { permSwitch(g, a, 'build', v, 'placing blocks'); } },
  break: { args: '<on|off>', desc: 'Host: can other players break blocks', run(g, a, [v]) { permSwitch(g, a, 'break', v, 'breaking blocks'); } },
  lock: { args: '', desc: 'Host: nobody else can place or break', run(g, a) { const P = perms(g); P.build = P.break = false; g.systemChat(`<b>${esc(a.name)}</b> locked the world: only the host and allowed players can build`); } },
  unlock: { args: '', desc: 'Host: everyone can place and break again', run(g, a) { const P = perms(g); P.build = P.break = true; g.systemChat(`<b>${esc(a.name)}</b> unlocked the world: everyone can build`); } },
  allow: { args: '<player>', desc: 'Host: let a player build even when locked', run(g, a, [who]) {
    const t = findPlayer(g, who, null); if (!t) return g.tell(a, 'No such player');
    const P = perms(g); P.deny.delete(t.name); P.allow.add(t.name); g.systemChat(`<b>${esc(t.name)}</b> can now build`);
  } },
  deny: { args: '<player>', desc: 'Host: stop a player placing or breaking anything', run(g, a, [who]) {
    const t = findPlayer(g, who, null); if (!t || t === a) return g.tell(a, 'No such player');
    const P = perms(g); P.allow.delete(t.name); P.deny.add(t.name); g.systemChat(`<b>${esc(t.name)}</b> can no longer build`);
  } },
  pardon: { args: '<player>', desc: 'Host: take a player off the allow/deny lists', run(g, a, [who]) {
    const P = perms(g); const t = findPlayer(g, who, null); const n = t?.name ?? who; P.allow.delete(n); P.deny.delete(n); g.tell(a, `${esc(n)} follows the normal rules again`);
  } },
  op: { args: '<player>', desc: 'Host: give a player all commands and building', run(g, a, [who]) { const t = findPlayer(g, who, null); if (!t) return g.tell(a, 'No such player'); t.data.op = true; g.systemChat(`<b>${esc(t.name)}</b> is now an operator`); } },
  deop: { args: '<player>', desc: 'Host: take operator away', run(g, a, [who]) { const t = findPlayer(g, who, null); if (!t) return g.tell(a, 'No such player'); t.data.op = false; g.systemChat(`<b>${esc(t.name)}</b> is no longer an operator`); } },
  pvp: { args: '<on|off>', desc: 'Host: players can hurt each other', run(g, a, [v]) { const on = onOff(v); if (on === null) return g.tell(a, `PvP is ${g.rules.pvp ? 'on' : 'off'}`); g.rules.pvp = on; g.systemChat(`PvP <b>${on ? 'ON' : 'OFF'}</b>`); } },
  perms: { args: '', desc: 'Host: show the build rules', run(g, a) {
    const P = perms(g);
    g.tell(a, `Placing <b>${P.build ? 'on' : 'off'}</b> · Breaking <b>${P.break ? 'on' : 'off'}</b> · PvP <b>${g.rules.pvp ? 'on' : 'off'}</b>${P.allow.size ? ` · Allowed: ${esc([...P.allow].join(', '))}` : ''}${P.deny.size ? ` · Denied: ${esc([...P.deny].join(', '))}` : ''}`);
  } },
  ai: { hidden: true, args: 'record [zombie|survivor|bots]|off · train [game] · bots on|off · status · clear · reset', desc: 'Learned bots: teach them by playing (every game has its own)', run(g, a, [what, arg, ...more]) {
    if (a !== g.me) return g.tell(a, 'Only works on your own computer');
    // Admin only: unlock with /ai code <code> (kept for this page visit only).
    if ((what ?? '').toLowerCase() === 'code') {
      checkAdmin([arg ?? '', ...more].join('')).then((ok) => { adminOk = adminOk || ok; g.tell(a, ok ? 'Admin code accepted · /ai commands unlocked' : 'Wrong admin code'); });
      return;
    }
    if (!adminOk) return g.tell(a, 'This command needs the admin code: type <b>/ai code</b> followed by the code');
    import('../ai/learned.js').then(async (L) => {
      const w = (what ?? 'status').toLowerCase();
      const game = g.mode.id, inf = game === 'infection';
      const nice = (r) => (r === 'zombie' ? 'Zombie' : r === 'survivor' ? 'Survivor' : esc(g.mode.name ?? r));
      const counts = async () => Object.entries(await L.countRecordings()).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${esc(r)}`).join(', ') || 'none yet';
      if (w === 'record') {
        const role = (arg ?? (inf ? 'zombie' : 'all')).toLowerCase();
        if (role === 'off' || role === 'stop') { L.setSavedRecording(null); g.aiRec = { ...(g.aiRec ?? {}), on: false }; await g.aiFlush?.(); return g.tell(a, `Recording stopped · saved moments: ${await counts()}. Type <b>/ai train</b> in the game you recorded`); }
        if (role === 'bots') { g.aiRec = { ...(g.aiRec ?? { count: 0 }), on: true, bots: true }; return g.tell(a, 'Also recording the bots in this game'); }
        if (inf && !['zombie', 'survivor', 'all'].includes(role)) return g.tell(a, 'In Infection use /ai record zombie or /ai record survivor');
        g.aiRec = { on: true, me: true, role, count: g.aiRec?.count ?? 0 };
        L.setSavedRecording(role);
        return g.tell(a, `Recording your play${inf ? ` as a <b>${role}</b>` : ''}. Every game saves into its own model (this one: <b>${nice(inf ? role : game)}</b>). It stays on until <b>/ai record off</b>, then <b>/ai train</b>`);
      }
      if (w === 'train') {
        const role = (arg ?? (inf ? 'zombie' : game)).toLowerCase();
        await g.aiFlush?.();
        g.tell(a, `Training the ${nice(role)} model...`);
        try {
          const r = await L.train(role, { onProgress: (e, n, loss) => g.hud?.showAction?.(`Training ${nice(role)} bots · ${e}/${n} · error ${loss.toFixed(3)}`, 2) });
          g.tell(a, `Done: learned from <b>${r.samples}</b> moments. ${nice(role)} bots now move like you.`);
        } catch (e) { g.tell(a, esc(e.message)); }
        return;
      }
      if (w === 'bots') { const on = !/^(off|false|0)$/i.test(arg ?? 'on'); L.setLearnedOn(on); return g.tell(a, `Learned bots <b>${on ? 'ON' : 'OFF'}</b>`); }
      if (w === 'clear') { await L.clearRecordings(); return g.tell(a, 'All recordings deleted'); }
      if (w === 'reset') { for (const r of [...L.ROLES, game]) L.resetModel(r); return g.tell(a, 'Back to the starter models'); }
      if (w === 'export') { const r = arg ?? (inf ? 'zombie' : game); const j = L.exportModel(r); if (!j) return g.tell(a, 'No model loaded yet'); const url = URL.createObjectURL(new Blob([j], { type: 'application/json' })); const el = document.createElement('a'); el.href = url; el.download = `${r}.json`; el.click(); return; }
      g.tell(a, `Learned bots <b>${L.learnedOn() ? 'ON' : 'OFF'}</b> · recorded: ${await counts()}${g.aiRec?.on ? ` · <b style="color:#ff5a5a">recording</b>` : ''}. Commands: /ai record · /ai record off · /ai train · /ai bots off`);
    }).catch((e) => g.tell(a, `AI error: ${esc(e.message)}`));
  } },
  seed: { args: '', desc: 'World seed', run(g, a) { g.tell(a, `Seed: ${g.seed}`); } },
};

// Admin code for /ai. Only a one-way fingerprint (PBKDF2-SHA256, 250k rounds)
// is stored here, so the code itself can't be read out of the page source.
const ADMIN = { salt: '441ddc0f166f9a2d92ee9f3e61a2f7e5', hash: '35443ce13c4d82594be5dc0366e560ace399efcbd9bb076bcc23aa4734490c74', rounds: 250000 };
let adminOk = false;
const isAdmin = (g, a) => !!a.data?.admin || (a === g.me && adminOk);
// Forgiving: ignore spaces, dots, missing or extra dashes, lower case.
function normCode(code) { const c = String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 12 ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` : c; }
async function checkAdmin(code) {
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(normCode(code)), 'PBKDF2', false, ['deriveBits']);
    const salt = Uint8Array.from(ADMIN.salt.match(/../g), (h) => parseInt(h, 16));
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ADMIN.rounds }, key, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('') === ADMIN.hash;
  } catch (e) { return false; }
}

// Weather: falling rain / snow around the camera (every machine; host relays).
export function setWeather(g, w) {
  g.weather = w;
  if (g.weatherHooked || !g.frameHooks) return;
  g.weatherHooked = true;
  let acc = 0;
  g.frameHooks.push((dt) => {
    const W = g.weather, ps = g.particles, cam = g.renderer?.camera;
    if (!W || W === 'clear' || !ps || !cam) return;
    const snow = W === 'snow';
    acc += dt * (W === 'storm' ? 260 : snow ? 70 : 150);
    for (; acc >= 1; acc--) {
      const ang = Math.random() * Math.PI * 2, d = 1.5 + Math.random() * 14;
      ps.burst(cam.position.x + Math.cos(ang) * d, cam.position.y + 6 + Math.random() * 4, cam.position.z + Math.sin(ang) * d, snow ? [245, 248, 255] : [150, 180, 230], 1,
        { spread: 0.1, dir: { x: W === 'storm' ? 0.3 : 0, y: -1, z: 0 }, cone: 0.05, speed: snow ? 1.5 : 14, gravity: snow ? 0.2 : 4, drag: snow ? 0.3 : 0, life: snow ? [4, 6] : [0.8, 1.2], size: snow ? 0.07 : 0.03, stretch: snow ? 0 : 0.05 });
    }
    if (W === 'storm' && Math.random() < dt * 0.12) { g.renderer?.flash?.(); try { g.play?.('thunder'); } catch (e) { /* no sound */ } }
  });
}

export function allowed(g, a, cmd) {
  if (OPEN.has(cmd)) return true;
  if (a.data.op) return true;
  if (g.mode.commandsForAll && !OWNER.has(cmd)) return true;
  if (a === g.me && g.role !== 'client' && (g.roomCode || g.role === 'offline' || g.mode.persist)) return true;   // room owner
  return false;
}

export function runCommand(g, a, text) {
  const [cmd, ...args] = text.slice(1).trim().split(/\s+/);
  const c = COMMANDS[cmd?.toLowerCase()];
  if (!c) return g.tell(a, `Unknown command /${esc(cmd ?? '')}. Try /help`);
  if (!allowed(g, a, cmd.toLowerCase())) return g.tell(a, 'Only the room owner can use that here');
  try { c.run(g, a, args); } catch (e) { g.tell(a, `Error: ${esc(e.message)}`); }
}
